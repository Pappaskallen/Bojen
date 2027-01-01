import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { boat, job, jobLine, jobPart, part, serviceType, tenant, workSession } from "../src/schema";
import {
  billSessions,
  closeSession,
  copyLastSeason,
  createArea,
  createRow,
  enableYard,
  jobBasis,
  jobSessions,
  openSessionOf,
  placeBoat,
  startSession,
  unfinishedSessions,
  yardMap,
  yardSettingsOf,
  YardError,
} from "../src/yard";
import { closeDb, createTenantWithBoat, withRollback, type Tx } from "./helpers";

afterAll(closeDb);

/**
 * The yard module against the database: halls and docks with rows, boats moved without any
 * move being lost, and work sessions that become the job's invoice basis exactly once.
 */
const SEASON = "2026/27";

async function setUp(tx: Tx, name: string, phone: string) {
  const f = await createTenantWithBoat(tx, name, phone);
  const [second] = await tx
    .insert(boat)
    .values({ tenantId: f.tenantId, name: `${name} andra båt` })
    .returning({ id: boat.id });
  const [third] = await tx
    .insert(boat)
    .values({ tenantId: f.tenantId, name: `${name} tredje båt` })
    .returning({ id: boat.id });
  // A job of its own: the isolation helper already puts a session on the first one.
  const [own] = await tx
    .insert(job)
    .values({
      tenantId: f.tenantId,
      customerId: f.customerId,
      boatId: f.boatId,
      pipelineStatus: "booked",
    })
    .returning({ id: job.id });
  return { ...f, jobId: own!.id, second: second!.id, third: third!.id };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof YardError) return e.code;
    throw e;
  }
};

describe("the yard's map", () => {
  it("is off until the firm turns it on, and keeps the firm's other settings", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Varvet Av", "+46701110001");
      await tx
        .update(tenant)
        .set({ settings: { booking: { hourlyRateOre: 95_000 } } })
        .where(eq(tenant.id, f.tenantId));
      expect((await yardSettingsOf(tx, f.tenantId)).enabled).toBe(false);
      await enableYard(tx, f.tenantId);
      expect((await yardSettingsOf(tx, f.tenantId)).enabled).toBe(true);
      const [t] = await tx
        .select({ s: tenant.settings })
        .from(tenant)
        .where(eq(tenant.id, f.tenantId));
      expect(t?.s).toMatchObject({ booking: { hourlyRateOre: 95_000 }, yard: { enabled: true } });
    });
  });

  it("stores boats in rows from the exit, and says what stands in the way", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Varvet Karta", "+46701110002");
      const hall = await createArea(tx, f.tenantId, { type: "hall", name: "Hall 1" });
      const dock = await createArea(tx, f.tenantId, { type: "dock", name: "Brygga A" });
      const rowA = await createRow(tx, f.tenantId, {
        areaId: hall,
        name: "Rad A",
        spots: 3,
        season: SEASON,
      });
      await createRow(tx, f.tenantId, {
        areaId: dock,
        name: "Brygga A",
        spots: 12,
        season: SEASON,
      });

      await placeBoat(tx, f.tenantId, {
        boatId: f.boatId,
        season: SEASON,
        state: "stored",
        rowId: rowA,
        position: 3,
      });
      await placeBoat(tx, f.tenantId, {
        boatId: f.second,
        season: SEASON,
        state: "stored",
        rowId: rowA,
        position: 1,
      });
      expect(
        await code(
          placeBoat(tx, f.tenantId, {
            boatId: f.third,
            season: SEASON,
            state: "stored",
            rowId: rowA,
            position: 1,
          }),
        ),
      ).toBe("spot_taken");
      expect(
        await code(
          placeBoat(tx, f.tenantId, {
            boatId: f.third,
            season: SEASON,
            state: "stored",
            rowId: rowA,
            position: 4,
          }),
        ),
      ).toBe("bad_position");
      expect(
        await code(
          placeBoat(tx, f.tenantId, {
            boatId: f.third,
            season: "2027/28",
            state: "stored",
            rowId: rowA,
            position: 2,
          }),
        ),
      ).toBe("wrong_season");

      const map = await yardMap(tx, f.tenantId, SEASON);
      const hallRows = map.areas.find((a) => a.id === hall)?.rows;
      expect(hallRows?.[0]?.boats.map((b) => [b.boatId, b.position, b.blockedBy])).toEqual([
        [f.second, 1, 0],
        [f.boatId, 3, 1],
      ]);
      // The dock's row is fixed: it has no season and shows every season.
      expect(map.areas.find((a) => a.id === dock)?.rows[0]?.fixed).toBe(true);
      expect(
        (await yardMap(tx, f.tenantId, "2027/28")).areas.find((a) => a.id === dock)?.rows,
      ).toHaveLength(1);

      // The boat in the way is launched: every move is kept, the latest counts.
      await placeBoat(tx, f.tenantId, { boatId: f.second, season: SEASON, state: "launched" });
      const after = await yardMap(tx, f.tenantId, SEASON);
      expect(
        after.areas.find((a) => a.id === hall)?.rows[0]?.boats.map((b) => b.blockedBy),
      ).toEqual([0]);
    });
  });

  it("copies last season's hall rows, not the docks'", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Varvet Kopia", "+46701110003");
      const hall = await createArea(tx, f.tenantId, { type: "hall", name: "Hall 1" });
      const dock = await createArea(tx, f.tenantId, { type: "dock", name: "Brygga A" });
      await createRow(tx, f.tenantId, { areaId: hall, name: "Rad A", spots: 3, season: "2025/26" });
      await createRow(tx, f.tenantId, { areaId: hall, name: "Rad B", spots: 4, season: "2025/26" });
      await createRow(tx, f.tenantId, {
        areaId: dock,
        name: "Brygga A",
        spots: 12,
        season: "2025/26",
      });
      expect(await copyLastSeason(tx, f.tenantId, "2025/26", SEASON)).toBe(2);
      expect(await copyLastSeason(tx, f.tenantId, "2025/26", SEASON)).toBe(0);
    });
  });
});

describe("work sessions", () => {
  it("cannot close without text, and become the invoice basis exactly once", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Varvet Pass", "+46701110004");
      await tx
        .update(tenant)
        .set({
          settings: {
            booking: { hourlyRateOre: 95_000 },
            yard: { enabled: true, stepMinutes: 15 },
          },
        })
        .where(eq(tenant.id, f.tenantId));
      const [storage] = await tx
        .insert(serviceType)
        .values({
          tenantId: f.tenantId,
          name: "Vinterförvaring inomhus",
          defaultDurationMinutes: 0,
          priceUnit: "per_m2",
          priceOre: 26_000,
        })
        .returning({ id: serviceType.id });
      await tx.update(boat).set({ lengthM: "10.40", widthM: "3.60" }).where(eq(boat.id, f.boatId));
      await tx
        .update(job)
        .set({ serviceTypeId: storage!.id, pipelineStatus: "booked", boatId: f.boatId })
        .where(eq(job.id, f.jobId));
      await tx.insert(part).values({
        tenantId: f.tenantId,
        articleNumber: "21951346",
        description: "Impeller",
        salePriceOre: 48_900,
      });

      const start = new Date("2026-10-05T07:00:00Z");
      const id = await startSession(tx, f.tenantId, {
        jobId: f.jobId,
        staffId: f.mechanicId,
        now: start,
      });
      expect(
        await code(
          startSession(tx, f.tenantId, { jobId: f.jobId, staffId: f.mechanicId, now: start }),
        ),
      ).toBe("session_open");
      expect((await openSessionOf(tx, f.tenantId, f.mechanicId))?.id).toBe(id);
      expect(
        await unfinishedSessions(tx, f.tenantId, new Date("2026-10-05T07:30:00Z")),
      ).toMatchObject([{ id, minutes: 30 }]);

      const end = new Date("2026-10-05T09:10:00Z");
      expect(
        await code(
          closeSession(tx, f.tenantId, {
            sessionId: id,
            staffId: f.mechanicId,
            doneText: "",
            materials: [],
            now: end,
          }),
        ),
      ).toBe("noText");
      // The database refuses it too, whatever the code says.
      await expect(
        tx.transaction((t) =>
          t.update(workSession).set({ endedAt: end }).where(eq(workSession.id, id)),
        ),
      ).rejects.toThrow();

      await closeSession(tx, f.tenantId, {
        sessionId: id,
        staffId: f.mechanicId,
        doneText: "Bytt impeller och konserverat motorn",
        materials: [
          { articleNumber: "21951346", name: "Impeller", quantity: 1 },
          { articleNumber: "3862228", name: "Packning", quantity: 2 },
        ],
        now: end,
      });
      expect(await openSessionOf(tx, f.tenantId, f.mechanicId)).toBeNull();
      expect((await jobSessions(tx, f.tenantId, f.jobId))[0]?.doneText).toBe(
        "Bytt impeller och konserverat motorn",
      );

      const basis = await jobBasis(tx, f.tenantId, f.jobId);
      expect(basis).toEqual([
        {
          kind: "labour",
          description: "Arbete enligt arbetspass",
          quantity: 2.25,
          unitPriceOre: 95_000,
        },
        {
          kind: "material",
          description: "Impeller",
          quantity: 1,
          unitPriceOre: 48_900,
          articleNumber: "21951346",
        },
        {
          kind: "material",
          description: "Packning",
          quantity: 2,
          unitPriceOre: null,
          articleNumber: "3862228",
        },
        {
          kind: "storage",
          description: "Vinterförvaring inomhus, 10,4 × 3,6 m = 37,5 m²",
          quantity: 1,
          unitPriceOre: 975_000,
        },
      ]);

      expect(
        await billSessions(tx, f.tenantId, { jobId: f.jobId, lines: basis, now: end }),
      ).toEqual({
        lines: 2,
        parts: 2,
      });
      const lines = await tx.select().from(jobLine).where(eq(jobLine.jobId, f.jobId));
      expect(lines.map((l) => [l.description, l.hours, l.unitPriceOre])).toEqual(
        expect.arrayContaining([
          ["Arbete enligt arbetspass", "2.25", 95_000],
          ["Vinterförvaring inomhus, 10,4 × 3,6 m = 37,5 m²", null, 975_000],
        ]),
      );
      expect(await tx.select().from(jobPart).where(eq(jobPart.jobId, f.jobId))).toHaveLength(2);
      // The part the firm did not have is now in its register.
      expect(
        await tx
          .select()
          .from(part)
          .where(and(eq(part.tenantId, f.tenantId), eq(part.articleNumber, "3862228"))),
      ).toHaveLength(1);

      // Nothing is billed twice, and storage goes on once.
      expect(await jobBasis(tx, f.tenantId, f.jobId)).toEqual([]);
      expect(
        await code(billSessions(tx, f.tenantId, { jobId: f.jobId, lines: [], now: end })),
      ).toBe("nothing_to_bill");
    });
  });

  it("bills storage once, also on a job without any session", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Varvet Förvaring", "+46701110007");
      const [storage] = await tx
        .insert(serviceType)
        .values({
          tenantId: f.tenantId,
          name: "Vinterförvaring utomhus",
          defaultDurationMinutes: 0,
          priceUnit: "per_m2",
          priceOre: 12_000,
          minPriceOre: 250_000,
        })
        .returning({ id: serviceType.id });
      await tx.update(boat).set({ lengthM: "6.00", widthM: "2.40" }).where(eq(boat.id, f.boatId));
      await tx.update(job).set({ serviceTypeId: storage!.id }).where(eq(job.id, f.jobId));
      const basis = await jobBasis(tx, f.tenantId, f.jobId);
      // 14,4 m² at 120 kr is 1 728 kr, under the lowest price of 2 500 kr.
      expect(basis).toEqual([
        {
          kind: "storage",
          description: "Vinterförvaring utomhus, 6 × 2,4 m = 14,4 m²",
          quantity: 1,
          unitPriceOre: 250_000,
        },
      ]);
      await billSessions(tx, f.tenantId, { jobId: f.jobId, lines: basis, now: new Date() });
      expect(await jobBasis(tx, f.tenantId, f.jobId)).toEqual([]);
    });
  });
  it("does not reach another firm's job or session", async () => {
    await withRollback(async (tx) => {
      const a = await setUp(tx, "Varvet A", "+46701110005");
      const b = await setUp(tx, "Varvet B", "+46701110006");
      expect(
        await code(
          startSession(tx, a.tenantId, { jobId: b.jobId, staffId: a.mechanicId, now: new Date() }),
        ),
      ).toBe("unknown_job");
      const id = await startSession(tx, b.tenantId, {
        jobId: b.jobId,
        staffId: b.mechanicId,
        now: new Date("2026-10-05T07:00:00Z"),
      });
      expect(
        await code(
          closeSession(tx, a.tenantId, {
            sessionId: id,
            staffId: b.mechanicId,
            doneText: "Försöker stänga",
            materials: [],
            now: new Date("2026-10-05T08:00:00Z"),
          }),
        ),
      ).toBe("unknown_session");
      expect(
        await code(
          placeBoat(tx, a.tenantId, { boatId: b.boatId, season: SEASON, state: "launched" }),
        ),
      ).toBe("unknown_boat");
    });
  });
});
