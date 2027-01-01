/**
 * The yard module (varvsmodulen): the map of docks and halls, moving boats, and the work
 * sessions on a job that become its invoice basis. The rules are in `@bojen/core/yard`; this
 * reads and writes, always within one firm.
 */
import { bookingSettings, storageQuote } from "@bojen/core";
import { crm } from "@bojen/core/i18n/sv";
import {
  closeProblem,
  currentPlacements,
  proposedBasis,
  readyForPickup,
  rowOrder,
  rowsForSeason,
  rowsToCopy,
  sessionMinutes,
  spotTaken,
  yardSettings,
  type BasisLine,
  type CloseProblem,
  type Placement,
  type PlacementState,
  type SessionMaterial,
  type YardAreaType,
  type YardRow,
} from "@bojen/core/yard";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database } from "./client";
import {
  appUser,
  boat,
  boatOwnership,
  customer,
  job,
  jobLine,
  jobPart,
  part,
  serviceType,
  tenant,
  workSession,
  yardArea,
  yardPlacement,
  yardRow,
} from "./schema";

type Db = Pick<Database, "select" | "insert" | "update" | "transaction">;

export class YardError extends Error {
  constructor(
    readonly code:
      | "unknown_row"
      | "wrong_season"
      | "spot_taken"
      | "bad_position"
      | "unknown_boat"
      | "unknown_job"
      | "session_open"
      | "unknown_session"
      | "nothing_to_bill"
      | CloseProblem,
  ) {
    super(code);
  }
}

const isArea = (v: string): v is YardAreaType => ["dock", "hall", "yard"].includes(v);

// --- Settings ----------------------------------------------------------------------------

export async function yardSettingsOf(db: Pick<Database, "select">, tenantId: string) {
  const [t] = await db
    .select({ settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  return yardSettings(t?.settings);
}

/** Turns the yard module on, keeping the firm's other settings as they are. */
export async function enableYard(db: Db, tenantId: string): Promise<void> {
  await db
    .update(tenant)
    .set({
      settings: sql`jsonb_set(coalesce(${tenant.settings}, '{}'::jsonb), '{yard}', coalesce(${tenant.settings} -> 'yard', '{}'::jsonb) || '{"enabled": true}'::jsonb)`,
    })
    .where(eq(tenant.id, tenantId));
}

// --- The map -------------------------------------------------------------------------------

export interface YardMapBoat {
  boatId: string;
  name: string | null;
  make: string | null;
  model: string | null;
  owner: string | null;
  position: number;
  /** Boats nearer the exit that must move first. */
  blockedBy: number;
  ready: boolean;
}

export interface YardMap {
  season: string;
  areas: {
    id: string;
    type: YardAreaType;
    name: string;
    rows: { id: string; name: string; spots: number; fixed: boolean; boats: YardMapBoat[] }[];
  }[];
}

async function rowsOf(db: Pick<Database, "select">, tenantId: string): Promise<YardRow[]> {
  const rows = await db
    .select({
      id: yardRow.id,
      areaId: yardRow.areaId,
      season: yardRow.season,
      name: yardRow.name,
      spots: yardRow.spots,
    })
    .from(yardRow)
    .where(and(eq(yardRow.tenantId, tenantId), isNull(yardRow.deletedAt)))
    .orderBy(asc(yardRow.name));
  return rows;
}

async function placementsOf(
  db: Pick<Database, "select">,
  tenantId: string,
  season: string,
): Promise<Placement[]> {
  const rows = await db
    .select({
      boatId: yardPlacement.boatId,
      season: yardPlacement.season,
      rowId: yardPlacement.rowId,
      position: yardPlacement.position,
      state: yardPlacement.state,
      at: yardPlacement.createdAt,
    })
    .from(yardPlacement)
    .where(
      and(
        eq(yardPlacement.tenantId, tenantId),
        eq(yardPlacement.season, season),
        isNull(yardPlacement.deletedAt),
      ),
    )
    .orderBy(asc(yardPlacement.createdAt), asc(yardPlacement.id));
  return rows.map((r) => ({ ...r, state: r.state as PlacementState }));
}

/** The map for a season: every area, its rows in use, and the boats in them, exit first. */
export async function yardMap(
  db: Pick<Database, "select">,
  tenantId: string,
  season: string,
): Promise<YardMap> {
  const areas = await db
    .select({ id: yardArea.id, type: yardArea.type, name: yardArea.name })
    .from(yardArea)
    .where(and(eq(yardArea.tenantId, tenantId), isNull(yardArea.deletedAt)))
    .orderBy(asc(yardArea.sortOrder), asc(yardArea.name));
  const rows = rowsForSeason(await rowsOf(db, tenantId), season);
  const current = currentPlacements(await placementsOf(db, tenantId, season), season);
  const boatIds = [...current.values()].filter((p) => p.state === "stored").map((p) => p.boatId);

  const boats =
    boatIds.length === 0
      ? []
      : await db
          .select({ id: boat.id, name: boat.name, make: boat.make, model: boat.model })
          .from(boat)
          .where(and(eq(boat.tenantId, tenantId), inArray(boat.id, boatIds)));
  const owners =
    boatIds.length === 0
      ? []
      : await db
          .select({ boatId: boatOwnership.boatId, name: customer.name })
          .from(boatOwnership)
          .innerJoin(
            customer,
            and(
              eq(customer.tenantId, boatOwnership.tenantId),
              eq(customer.id, boatOwnership.customerId),
            ),
          )
          .where(
            and(
              eq(boatOwnership.tenantId, tenantId),
              inArray(boatOwnership.boatId, boatIds),
              isNull(boatOwnership.deletedAt),
            ),
          );
  const jobs =
    boatIds.length === 0
      ? []
      : await db
          .select({ boatId: job.boatId, status: job.pipelineStatus })
          .from(job)
          .where(
            and(
              eq(job.tenantId, tenantId),
              inArray(job.boatId, boatIds),
              isNull(job.deletedAt),
              inArray(job.pipelineStatus, ["booked", "parts_ordered", "done"]),
            ),
          );
  const byBoat = new Map(boats.map((b) => [b.id, b]));
  const ownerOf = new Map(owners.map((o) => [o.boatId, o.name]));

  return {
    season,
    areas: areas
      .filter((a) => isArea(a.type))
      .map((a) => ({
        id: a.id,
        type: a.type as YardAreaType,
        name: a.name,
        rows: rows
          .filter((r) => r.areaId === a.id)
          .map((r) => ({
            id: r.id,
            name: r.name,
            spots: r.spots,
            fixed: r.season === null,
            boats: rowOrder(current, r.id).map((p, i) => {
              const b = byBoat.get(p.boatId);
              return {
                boatId: p.boatId,
                name: b?.name ?? null,
                make: b?.make ?? null,
                model: b?.model ?? null,
                owner: ownerOf.get(p.boatId) ?? null,
                position: p.position ?? 0,
                blockedBy: i,
                ready: readyForPickup(
                  jobs
                    .filter((j) => j.boatId === p.boatId)
                    .map((j) => ({ done: j.status === "done" })),
                ),
              };
            }),
          })),
      })),
  };
}

export async function createArea(
  db: Db,
  tenantId: string,
  input: { type: YardAreaType; name: string },
): Promise<string> {
  const [row] = await db
    .insert(yardArea)
    .values({ tenantId, type: input.type, name: input.name.trim().slice(0, 80) })
    .returning({ id: yardArea.id });
  if (!row) throw new Error("yard_area not created");
  return row.id;
}

/** A row: a dock's is fixed (no season), a hall's or the yard's belongs to the season. */
export async function createRow(
  db: Db,
  tenantId: string,
  input: { areaId: string; name: string; spots: number; season: string },
): Promise<string> {
  const [area] = await db
    .select({ type: yardArea.type })
    .from(yardArea)
    .where(and(eq(yardArea.tenantId, tenantId), eq(yardArea.id, input.areaId)));
  if (!area) throw new YardError("unknown_row");
  if (!Number.isInteger(input.spots) || input.spots < 1 || input.spots > 500)
    throw new YardError("bad_position");
  const [row] = await db
    .insert(yardRow)
    .values({
      tenantId,
      areaId: input.areaId,
      season: area.type === "dock" ? null : input.season,
      name: input.name.trim().slice(0, 60),
      spots: input.spots,
    })
    .returning({ id: yardRow.id });
  if (!row) throw new Error("yard_row not created");
  return row.id;
}

/** Last season's hall rows as this season's starting point. Returns how many were made. */
export async function copyLastSeason(
  db: Db,
  tenantId: string,
  fromSeason: string,
  toSeason: string,
): Promise<number> {
  const areas = await db
    .select({ id: yardArea.id, type: yardArea.type })
    .from(yardArea)
    .where(and(eq(yardArea.tenantId, tenantId), isNull(yardArea.deletedAt)));
  const types = new Map(
    areas.filter((a) => isArea(a.type)).map((a) => [a.id, a.type as YardAreaType]),
  );
  const copies = rowsToCopy(await rowsOf(db, tenantId), types, fromSeason, toSeason);
  if (copies.length > 0) await db.insert(yardRow).values(copies.map((c) => ({ tenantId, ...c })));
  return copies.length;
}

/**
 * Moves a boat: stored on a spot in a row, moved out, or launched. A new row every time,
 * never an update, so no move is lost when two people move the same boat.
 */
export async function placeBoat(
  db: Db,
  tenantId: string,
  input: {
    boatId: string;
    season: string;
    state: PlacementState;
    rowId?: string | null;
    position?: number | null;
    staffId?: string | null;
  },
): Promise<void> {
  const [b] = await db
    .select({ id: boat.id })
    .from(boat)
    .where(and(eq(boat.tenantId, tenantId), eq(boat.id, input.boatId), isNull(boat.deletedAt)));
  if (!b) throw new YardError("unknown_boat");
  let rowId: string | null = null;
  let position: number | null = null;
  if (input.state === "stored") {
    const [row] = await db
      .select({ id: yardRow.id, season: yardRow.season, spots: yardRow.spots })
      .from(yardRow)
      .where(
        and(
          eq(yardRow.tenantId, tenantId),
          eq(yardRow.id, input.rowId ?? ""),
          isNull(yardRow.deletedAt),
        ),
      );
    if (!row) throw new YardError("unknown_row");
    if (row.season !== null && row.season !== input.season) throw new YardError("wrong_season");
    const p = input.position ?? null;
    if (p === null || !Number.isInteger(p) || p < 1 || p > row.spots)
      throw new YardError("bad_position");
    const current = currentPlacements(await placementsOf(db, tenantId, input.season), input.season);
    if (spotTaken(current, row.id, p, input.boatId)) throw new YardError("spot_taken");
    rowId = row.id;
    position = p;
  }
  await db.insert(yardPlacement).values({
    tenantId,
    boatId: input.boatId,
    season: input.season,
    rowId,
    position,
    state: input.state,
    placedBy: input.staffId ?? null,
    // The clock at the insert itself, so two moves in one transaction keep their order.
    createdAt: sql`clock_timestamp()`,
  });
}

/** The boats the firm can place: active boats with their owner's name, for the picker. */
export async function yardBoats(db: Pick<Database, "select">, tenantId: string) {
  return db
    .select({
      id: boat.id,
      name: boat.name,
      make: boat.make,
      model: boat.model,
      owner: customer.name,
    })
    .from(boat)
    .leftJoin(
      boatOwnership,
      and(
        eq(boatOwnership.tenantId, boat.tenantId),
        eq(boatOwnership.boatId, boat.id),
        isNull(boatOwnership.deletedAt),
      ),
    )
    .leftJoin(
      customer,
      and(eq(customer.tenantId, boatOwnership.tenantId), eq(customer.id, boatOwnership.customerId)),
    )
    .where(and(eq(boat.tenantId, tenantId), isNull(boat.deletedAt), eq(boat.status, "active")))
    .orderBy(asc(customer.name), asc(boat.name))
    .limit(1000);
}

// --- Work sessions -------------------------------------------------------------------------

export interface SessionRow {
  id: string;
  jobId: string;
  staffId: string;
  staffName: string | null;
  startedAt: Date;
  endedAt: Date | null;
  doneText: string | null;
  materials: SessionMaterial[];
  billedAt: Date | null;
}

const materialsOf = (v: unknown): SessionMaterial[] =>
  Array.isArray(v)
    ? v.flatMap((m) =>
        typeof m === "object" &&
        m !== null &&
        typeof (m as SessionMaterial).articleNumber === "string" &&
        typeof (m as SessionMaterial).name === "string" &&
        typeof (m as SessionMaterial).quantity === "number"
          ? [m as SessionMaterial]
          : [],
      )
    : [];

const sessionColumns = {
  id: workSession.id,
  jobId: workSession.jobId,
  staffId: workSession.staffId,
  staffName: appUser.name,
  startedAt: workSession.startedAt,
  endedAt: workSession.endedAt,
  doneText: workSession.doneText,
  materials: workSession.materials,
  billedAt: workSession.billedAt,
};

/** Starts a session on a job. One at a time per person: the last must be closed first. */
export async function startSession(
  db: Db,
  tenantId: string,
  input: { jobId: string; staffId: string; now: Date },
): Promise<string> {
  const [j] = await db
    .select({ id: job.id })
    .from(job)
    .where(and(eq(job.tenantId, tenantId), eq(job.id, input.jobId), isNull(job.deletedAt)));
  if (!j) throw new YardError("unknown_job");
  const [open] = await db
    .select({ id: workSession.id })
    .from(workSession)
    .where(
      and(
        eq(workSession.tenantId, tenantId),
        eq(workSession.staffId, input.staffId),
        isNull(workSession.endedAt),
        isNull(workSession.deletedAt),
      ),
    );
  if (open) throw new YardError("session_open");
  const [row] = await db
    .insert(workSession)
    .values({ tenantId, jobId: input.jobId, staffId: input.staffId, startedAt: input.now })
    .returning({ id: workSession.id });
  if (!row) throw new Error("work_session not created");
  return row.id;
}

/** Closes one's own session, with the text on what was done and the parts used. */
export async function closeSession(
  db: Db,
  tenantId: string,
  input: {
    sessionId: string;
    staffId: string;
    doneText: string;
    materials: SessionMaterial[];
    now: Date;
  },
): Promise<void> {
  const [s] = await db
    .select({ startedAt: workSession.startedAt })
    .from(workSession)
    .where(
      and(
        eq(workSession.tenantId, tenantId),
        eq(workSession.id, input.sessionId),
        eq(workSession.staffId, input.staffId),
        isNull(workSession.endedAt),
        isNull(workSession.deletedAt),
      ),
    );
  if (!s) throw new YardError("unknown_session");
  const materials = input.materials.map((m) => ({
    articleNumber: m.articleNumber.trim().slice(0, 40),
    name: m.name.trim().slice(0, 120),
    quantity: m.quantity,
  }));
  const problem = closeProblem({
    startedAt: s.startedAt,
    endedAt: input.now,
    doneText: input.doneText,
    materials,
  });
  if (problem) throw new YardError(problem);
  await db
    .update(workSession)
    .set({
      endedAt: input.now,
      doneText: input.doneText.trim().slice(0, 2000),
      materials,
      updatedAt: input.now,
    })
    .where(and(eq(workSession.tenantId, tenantId), eq(workSession.id, input.sessionId)));
}

/** The person's running session, if any, with its job's boat and customer. */
export async function openSessionOf(
  db: Pick<Database, "select">,
  tenantId: string,
  staffId: string,
) {
  const [s] = await db
    .select({
      id: workSession.id,
      jobId: workSession.jobId,
      startedAt: workSession.startedAt,
      boat: boat.name,
      boatModel: boat.model,
      customer: customer.name,
    })
    .from(workSession)
    .innerJoin(job, and(eq(job.tenantId, workSession.tenantId), eq(job.id, workSession.jobId)))
    .innerJoin(customer, and(eq(customer.tenantId, job.tenantId), eq(customer.id, job.customerId)))
    .leftJoin(boat, and(eq(boat.tenantId, job.tenantId), eq(boat.id, job.boatId)))
    .where(
      and(
        eq(workSession.tenantId, tenantId),
        eq(workSession.staffId, staffId),
        isNull(workSession.endedAt),
        isNull(workSession.deletedAt),
      ),
    );
  return s ?? null;
}

/** The jobs a session can be started on: booked or in progress, with boat and customer. */
export async function workableJobs(db: Pick<Database, "select">, tenantId: string) {
  return db
    .select({
      id: job.id,
      description: job.description,
      status: job.pipelineStatus,
      customer: customer.name,
      boat: boat.name,
      boatMake: boat.make,
      boatModel: boat.model,
      service: serviceType.name,
    })
    .from(job)
    .innerJoin(customer, and(eq(customer.tenantId, job.tenantId), eq(customer.id, job.customerId)))
    .leftJoin(boat, and(eq(boat.tenantId, job.tenantId), eq(boat.id, job.boatId)))
    .leftJoin(
      serviceType,
      and(eq(serviceType.tenantId, job.tenantId), eq(serviceType.id, job.serviceTypeId)),
    )
    .where(
      and(
        eq(job.tenantId, tenantId),
        isNull(job.deletedAt),
        inArray(job.pipelineStatus, ["booked", "parts_ordered", "done"]),
      ),
    )
    .orderBy(asc(customer.name))
    .limit(500);
}

/** A job's sessions, newest first: the work order's stream. */
export async function jobSessions(
  db: Pick<Database, "select">,
  tenantId: string,
  jobId: string,
): Promise<SessionRow[]> {
  const rows = await db
    .select(sessionColumns)
    .from(workSession)
    .leftJoin(
      appUser,
      and(eq(appUser.tenantId, workSession.tenantId), eq(appUser.id, workSession.staffId)),
    )
    .where(
      and(
        eq(workSession.tenantId, tenantId),
        eq(workSession.jobId, jobId),
        isNull(workSession.deletedAt),
      ),
    )
    .orderBy(desc(workSession.startedAt));
  return rows.map((r) => ({ ...r, materials: materialsOf(r.materials) }));
}

/** Closed sessions without text do not exist; this lists the ones still running, for everyone. */
export async function unfinishedSessions(
  db: Pick<Database, "select">,
  tenantId: string,
  now: Date,
) {
  const rows = await db
    .select(sessionColumns)
    .from(workSession)
    .leftJoin(
      appUser,
      and(eq(appUser.tenantId, workSession.tenantId), eq(appUser.id, workSession.staffId)),
    )
    .where(
      and(
        eq(workSession.tenantId, tenantId),
        isNull(workSession.endedAt),
        isNull(workSession.deletedAt),
      ),
    )
    .orderBy(asc(workSession.startedAt));
  return rows.map((r) => ({
    ...r,
    materials: materialsOf(r.materials),
    minutes: sessionMinutes(r, now),
  }));
}

// --- The invoice basis ---------------------------------------------------------------------

/**
 * The lines the job's unbilled sessions propose, and storage by the boat's size when the job
 * is a storage service priced per m². Nothing is saved: a person approves them first.
 */
export async function jobBasis(
  db: Pick<Database, "select">,
  tenantId: string,
  jobId: string,
): Promise<BasisLine[]> {
  const [j] = await db
    .select({
      settings: tenant.settings,
      serviceName: serviceType.name,
      unit: serviceType.priceUnit,
      price: serviceType.priceOre,
      minPrice: serviceType.minPriceOre,
      lengthM: boat.lengthM,
      widthM: boat.widthM,
    })
    .from(job)
    .innerJoin(tenant, eq(tenant.id, job.tenantId))
    .leftJoin(
      serviceType,
      and(eq(serviceType.tenantId, job.tenantId), eq(serviceType.id, job.serviceTypeId)),
    )
    .leftJoin(boat, and(eq(boat.tenantId, job.tenantId), eq(boat.id, job.boatId)))
    .where(and(eq(job.tenantId, tenantId), eq(job.id, jobId), isNull(job.deletedAt)));
  if (!j) throw new YardError("unknown_job");
  const sessions = (await jobSessions(db, tenantId, jobId)).filter((s) => s.billedAt === null);
  const articles = [
    ...new Set(
      sessions.flatMap((s) => s.materials.map((m) => m.articleNumber.trim().toUpperCase())),
    ),
  ];
  const prices =
    articles.length === 0
      ? []
      : await db
          .select({ article: part.articleNumber, price: part.salePriceOre })
          .from(part)
          .where(
            and(
              eq(part.tenantId, tenantId),
              inArray(part.articleNumber, articles),
              isNotNull(part.salePriceOre),
            ),
          );
  // Storage goes on once: not while the job already has a storage line, however it got there.
  const storageOnJob = await db
    .select({ id: jobLine.id })
    .from(jobLine)
    .where(
      and(
        eq(jobLine.tenantId, tenantId),
        eq(jobLine.jobId, jobId),
        eq(jobLine.isStorage, true),
        isNull(jobLine.deletedAt),
      ),
    )
    .limit(1);
  const storage =
    j.unit === "per_m2" && j.price !== null && j.lengthM && j.widthM && storageOnJob.length === 0
      ? {
          serviceName: j.serviceName ?? "",
          quote: storageQuote(Number(j.lengthM), Number(j.widthM), {
            pricePerM2Ore: j.price,
            minPriceOre: j.minPrice,
          }),
        }
      : null;
  return proposedBasis({
    sessions,
    hourlyRateOre: bookingSettings(j.settings).hourlyRateOre,
    stepMinutes: yardSettings(j.settings).stepMinutes,
    partPrices: new Map(prices.map((p) => [p.article.toUpperCase(), p.price ?? 0])),
    storage,
    labourText: crm.yard.labourLine,
  });
}

/**
 * Puts the approved lines on the job's invoice basis in one go: time and storage as lines,
 * parts as the job's parts (a part the firm did not have is added to its register). The
 * sessions are marked billed so nothing is invoiced twice.
 */
export async function billSessions(
  db: Db,
  tenantId: string,
  input: { jobId: string; lines: BasisLine[]; now: Date },
): Promise<{ lines: number; parts: number }> {
  return db.transaction(async (tx) => {
    const unbilled = await tx
      .select({ id: workSession.id })
      .from(workSession)
      .where(
        and(
          eq(workSession.tenantId, tenantId),
          eq(workSession.jobId, input.jobId),
          isNotNull(workSession.endedAt),
          isNull(workSession.billedAt),
          isNull(workSession.deletedAt),
        ),
      );
    const hasStorage = input.lines.some((l) => l.kind === "storage");
    if (unbilled.length === 0 && !hasStorage) throw new YardError("nothing_to_bill");
    let lines = 0;
    let parts = 0;
    for (const l of input.lines) {
      if (l.kind === "material") {
        const article = (l.articleNumber ?? "").trim();
        if (!article) continue;
        let [p] = await tx
          .select({ id: part.id })
          .from(part)
          .where(
            and(
              eq(part.tenantId, tenantId),
              eq(part.articleNumber, article),
              isNull(part.deletedAt),
            ),
          );
        if (!p) {
          [p] = await tx
            .insert(part)
            .values({
              tenantId,
              articleNumber: article,
              description: l.description,
              salePriceOre: l.unitPriceOre,
            })
            .returning({ id: part.id });
        }
        if (!p) throw new Error("part not created");
        await tx.insert(jobPart).values({
          tenantId,
          jobId: input.jobId,
          partId: p.id,
          quantity: String(l.quantity),
          status: "installed",
          source: "van",
        });
        parts += 1;
      } else {
        if (l.unitPriceOre === null) continue;
        await tx.insert(jobLine).values({
          tenantId,
          jobId: input.jobId,
          type: "labour",
          description: l.description,
          hours: l.kind === "labour" ? String(l.quantity) : null,
          unitPriceOre: l.unitPriceOre,
          isStorage: l.kind === "storage",
        });
        lines += 1;
      }
    }
    if (unbilled.length > 0) {
      await tx
        .update(workSession)
        .set({ billedAt: input.now })
        .where(
          and(
            eq(workSession.tenantId, tenantId),
            inArray(
              workSession.id,
              unbilled.map((s) => s.id),
            ),
          ),
        );
    }
    return { lines, parts };
  });
}
