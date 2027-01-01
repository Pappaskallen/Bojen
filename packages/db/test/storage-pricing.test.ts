import { createFakeGeocoder, createFakeMaps, createFakeStorage } from "@bojen/adapters";
import { parseServiceSheet, serviceTemplate } from "@bojen/core/services";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { publicCatalog } from "../src/public-booking";
import { saveServiceImport } from "../src/service-import";
import { boat, boatSizeSample, serviceType, tenant } from "../src/schema";
import {
  callContext,
  foreslaTider,
  forvaringspris,
  openCall,
  receptionistFacts,
  startCall,
  typiskaMatt,
  type VoiceDeps,
} from "../src/voice";
import { closeDb, createTenantWithBoat, withRollback, type Tx } from "./helpers";

afterAll(closeDb);

/**
 * Storage priced by the boat's size, and the firm's services from Excel: the receptionist
 * gets a model's usual size from what the firm has seen, the price from the price per m², and
 * every size a caller gives makes the firm's list of sizes longer.
 */
const NOW = new Date("2027-04-01T08:00:00Z");
const FIRM = "+46766860021";

async function setUp(tx: Tx, name: string, phone: string) {
  const f = await createTenantWithBoat(tx, name, phone);
  await tx
    .update(tenant)
    .set({ settings: { sms: { from: FIRM } } })
    .where(eq(tenant.id, f.tenantId));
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
  const deps: VoiceDeps = {
    db: tx,
    now: () => NOW,
    optOutKey: "storage-test-opt-out-key-long-enough-1",
    maps: createFakeMaps(),
    geocoder: createFakeGeocoder(),
    storage: createFakeStorage(),
    linkKey: "storage-test-short-link-key-long-enough",
    secret: "storage-test-secret-long-enough-0123456789",
    appBase: "bojen.site",
  };
  const call = async (from: string | null) => {
    const started = await startCall(tx, { to: FIRM, from, now: NOW });
    if (!started) throw new Error("No call");
    const c = await openCall(tx, f.tenantId, started.callId);
    if (!c) throw new Error("The call has ended");
    return c;
  };
  return { ...f, deps, call, storageId: storage!.id };
}

describe("storage priced by area", () => {
  it("gives the price for a boat's length and beam, and learns the model's size", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Förvaringsfirman", "+46701119701");
      const c = await f.call("+46709990001");
      // Nobody has given the size yet: the name gives the length, 30.5 ft, as a guess.
      expect(await typiskaMatt(f.deps, c, { marke: "Nimbus", modell: "305 Coupé" })).toEqual({
        kand: false,
        ungefarlig_langd_m: 9.3,
        fran_modellnamnet: true,
      });
      // A make whose numbers follow no known rule gives nothing.
      expect(await typiskaMatt(f.deps, c, { marke: "Storebro", modell: "34" })).toEqual({
        kand: false,
      });
      expect(
        await forvaringspris(f.deps, c, {
          tjanst_id: f.storageId,
          langd_m: "9,6",
          bredd_m: 3.2,
          bat_marke: "Nimbus",
          bat_modell: "305 Coupé",
        }),
      ).toEqual({ yta_m2: 30.8, pris_kr: 3700, lagsta_pris: false, ungefarligt: true });
      // The next caller with the same model gets the size suggested.
      const next = await f.call("+46709990002");
      expect(await typiskaMatt(f.deps, next, { marke: "NIMBUS", modell: "305  coupé" })).toEqual({
        kand: true,
        langd_m: 9.6,
        bredd_m: 3.2,
        antal: 1,
      });
      // The helper's firm has seen a Fairline 34 before.
      expect(await typiskaMatt(f.deps, next, { marke: "Fairline", modell: "34" })).toEqual({
        kand: true,
        langd_m: 10.4,
        bredd_m: 3.6,
        antal: 1,
      });
    });
  });

  it("applies the lowest price and refuses sizes that are no boat's", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Minprisfirman", "+46701119702");
      const c = await f.call("+46709990003");
      expect(
        await forvaringspris(f.deps, c, { tjanst_id: f.storageId, langd_m: 4.5, bredd_m: 1.8 }),
      ).toMatchObject({
        pris_kr: 2500,
        lagsta_pris: true,
      });
      expect(
        await forvaringspris(f.deps, c, { tjanst_id: f.storageId, langd_m: 96, bredd_m: 3.2 }),
      ).toEqual({ fel: "orimlig_langd" });
      expect(
        await forvaringspris(f.deps, c, { tjanst_id: f.storageId, langd_m: 3, bredd_m: 3 }),
      ).toEqual({ fel: "bredare_an_lang" });
      const [job] = await tx
        .select({ id: serviceType.id })
        .from(serviceType)
        .where(and(eq(serviceType.tenantId, f.tenantId), eq(serviceType.priceUnit, "fixed")));
      if (job) {
        expect(
          await forvaringspris(f.deps, c, { tjanst_id: job.id, langd_m: 9, bredd_m: 3 }),
        ).toEqual({ fel: "inte_forvaring" });
      }
      // Storage has no visit to book.
      expect(await foreslaTider(f.deps, c, { tjanst_id: f.storageId, lage: "land" })).toEqual({
        fel: "forvaring_anvand_forvaringspris",
      });
      // Nothing was learnt from sizes without a model.
      const samples = await tx
        .select()
        .from(boatSizeSample)
        .where(eq(boatSizeSample.tenantId, f.tenantId));
      expect(samples).toHaveLength(1);
    });
  });

  it("keeps the sizes on the caller's own boat, and gives them back next time", async () => {
    await withRollback(async (tx) => {
      const phone = "+46701119703";
      const f = await setUp(tx, "Egenbåtfirman", phone);
      const c = await f.call(phone);
      await forvaringspris(f.deps, c, {
        tjanst_id: f.storageId,
        langd_m: 8.2,
        bredd_m: 2.9,
        bat_id: f.boatId,
      });
      const [saved] = await tx
        .select({ lengthM: boat.lengthM, widthM: boat.widthM })
        .from(boat)
        .where(eq(boat.id, f.boatId));
      expect(saved).toEqual({ lengthM: "8.20", widthM: "2.90" });
      const context = await callContext(f.deps, await f.call(phone));
      expect(context.batar?.[0]).toMatchObject({ langd_m: 8.2, bredd_m: 2.9 });

      // Another caller cannot change that boat.
      const stranger = await f.call("+46709990004");
      await forvaringspris(f.deps, stranger, {
        tjanst_id: f.storageId,
        langd_m: 12,
        bredd_m: 4,
        bat_id: f.boatId,
      });
      const [still] = await tx
        .select({ lengthM: boat.lengthM })
        .from(boat)
        .where(eq(boat.id, f.boatId));
      expect(still?.lengthM).toBe("8.20");
    });
  });

  it("shows storage to the receptionist but not on the booking page", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Listfirman", "+46701119704");
      const facts = await receptionistFacts(tx, f.tenantId);
      expect(facts?.tjanster.find((s) => s.id === f.storageId)).toMatchObject({
        namn: "Vinterförvaring utomhus",
        pris: 120,
        prisenhet: "per_m2",
        minpris: 2500,
      });
      const { services } = await publicCatalog(tx, f.tenantId);
      expect(services.some((s) => s.id === f.storageId)).toBe(false);
    });
  });
});

describe("the service import", () => {
  it("updates services with the same name, adds new ones and removes nothing", async () => {
    await withRollback(async (tx) => {
      const f = await setUp(tx, "Importfirman", "+46701119705");
      const before = await tx
        .select({ name: serviceType.name })
        .from(serviceType)
        .where(eq(serviceType.tenantId, f.tenantId));
      const plan = parseServiceSheet([
        ...serviceTemplate().data,
        ["VINTERFÖRVARING UTOMHUS", "per m²", 135, 2800, null, null, null],
      ]);
      // The template's own outdoor storage row and the one in capitals are the same service.
      expect(plan.problems).toEqual([{ row: 7, message: "Samma tjänst som rad 5." }]);
      const fixed = parseServiceSheet(serviceTemplate().data);
      const result = await saveServiceImport(tx, f.tenantId, fixed);
      expect(result).toEqual({ created: 4, updated: 1 });
      const after = await tx
        .select({
          name: serviceType.name,
          price: serviceType.priceOre,
          unit: serviceType.priceUnit,
          min: serviceType.minPriceOre,
        })
        .from(serviceType)
        .where(eq(serviceType.tenantId, f.tenantId));
      expect(after).toHaveLength(before.length + 4);
      expect(after.find((s) => s.name === "Vinterförvaring utomhus")).toEqual({
        name: "Vinterförvaring utomhus",
        price: 12_000,
        unit: "per_m2",
        min: 250_000,
      });
      await expect(saveServiceImport(tx, f.tenantId, plan)).rejects.toThrow();
    });
  });
});
