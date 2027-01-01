import { sql } from "drizzle-orm";
import { connect, type Database } from "../src/client";
import {
  accessInfo,
  appUser,
  approvalRule,
  attachment,
  area,
  auditLog,
  boat,
  boatOwnership,
  boatPlacement,
  call,
  campaign,
  campaignRecipient,
  consent,
  customer,
  domainEvent,
  drive,
  engine,
  engineHoursReading,
  idempotencyKey,
  job,
  jobLine,
  jobPart,
  kpiSnapshot,
  location,
  locationAccessRule,
  locationContact,
  mfaRecoveryCode,
  message,
  part,
  serviceType,
  supplier,
  survey,
  task,
  tenant,
  visit,
  waitlistEntry,
  scheduleBlock,
  travelCache,
  shortLink,
  smsOptOut,
  nameplateReading,
  boatSizeSample,
  workSession,
  yardArea,
  yardPlacement,
  yardRow,
  pushSubscription,
  fortnoxConnection,
  serviceReport,
  staffPasskey,
  verificationCode,
  workSchedule,
} from "../src/schema";
import { timeRange } from "../src/schema/_types";

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

class Rollback extends Error {}

const connection = connect();
export const db = connection.db;
export const closeDb = connection.close;

/** Runs `fn` in a transaction that is always rolled back, so tests leave no rows behind. */
export async function withRollback(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

/**
 * Switches the rest of the transaction to the `authenticated` role with a JWT
 * carrying `tenant_id`, exactly as Supabase does for a signed-in user.
 */
export async function asTenantUser(tx: Tx, tenantId: string): Promise<void> {
  const claims = JSON.stringify({
    sub: crypto.randomUUID(),
    role: "authenticated",
    tenant_id: tenantId,
  });
  await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
  await tx.execute(sql`set local role authenticated`);
}

/** Expects the statement to fail with a Postgres error. Uses a savepoint so the transaction survives. */
export async function expectDbError(tx: Tx, fn: (tx: Tx) => Promise<unknown>): Promise<Error> {
  try {
    await tx.transaction(async (savepoint) => {
      await fn(savepoint);
    });
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
  throw new Error("Expected the database to reject the statement");
}

/** Inserts one row in every table for a new tenant. Runs as the owner (bypasses RLS). */
export async function createTenantWithBoat(tx: Tx, name: string, phone: string) {
  const [t] = await tx.insert(tenant).values({ name }).returning();
  if (!t) throw new Error("tenant not created");
  const tenantId = t.id;

  const [mechanic] = await tx
    .insert(appUser)
    .values({ tenantId, name: `${name} mekaniker`, role: "mechanic" })
    .returning();
  if (!mechanic) throw new Error("app_user not created");
  const [c] = await tx
    .insert(customer)
    .values({ tenantId, name: `${name} kund`, phone })
    .returning();
  const [b] = await tx
    .insert(boat)
    .values({ tenantId, name: `${name} båt` })
    .returning();
  if (!c || !b) throw new Error("customer or boat not created");

  await tx.insert(boatOwnership).values({ tenantId, boatId: b.id, customerId: c.id });
  const [e] = await tx.insert(engine).values({ tenantId, boatId: b.id }).returning();
  if (!e) throw new Error("engine not created");
  await tx.insert(drive).values({ tenantId, engineId: e.id, type: "DPH" });
  await tx
    .insert(engineHoursReading)
    .values({ tenantId, engineId: e.id, hours: "412.5", readAt: new Date(), source: "mechanic" });

  const [a] = await tx
    .insert(area)
    .values({
      tenantId,
      name: `${name} område`,
      boundary: [
        [
          { lng: 18.6, lat: 59.2 },
          { lng: 19.0, lat: 59.2 },
          { lng: 19.0, lat: 59.4 },
          { lng: 18.6, lat: 59.4 },
          { lng: 18.6, lat: 59.2 },
        ],
      ],
    })
    .returning();
  if (!a) throw new Error("area not created");
  const [l] = await tx
    .insert(location)
    .values({
      tenantId,
      type: "marina",
      name: `${name} marina`,
      position: { lng: 18.69, lat: 59.29 },
      areaId: a.id,
    })
    .returning();
  if (!l) throw new Error("location not created");
  const [l2] = await tx
    .insert(location)
    .values({
      tenantId,
      type: "yard",
      name: `${name} varv`,
      position: { lng: 18.72, lat: 59.3 },
      accessMethod: "ferry",
      crossingMinutes: 20,
    })
    .returning();
  if (!l2) throw new Error("second location not created");
  await tx.insert(travelCache).values({
    tenantId,
    fromLocationId: l.id,
    toLocationId: l2.id,
    departureHour: new Date("2027-04-20T06:00:00Z"),
    driveSeconds: 600,
    distanceMeters: 4000,
    provider: "fake",
  });
  await tx.insert(locationAccessRule).values({ tenantId, locationId: l.id, parking: "Grusplanen" });
  await tx
    .insert(locationContact)
    .values({ tenantId, locationId: l.id, name: "Hamnkaptenen", role: "Hamnkapten", phone });
  await tx.insert(boatPlacement).values({
    tenantId,
    boatId: b.id,
    locationId: l.id,
    season: "summer",
    mode: "water",
    launchDate: "2026-05-01",
    haulOutDate: "2026-10-15",
  });
  await tx
    .insert(accessInfo)
    .values({ tenantId, boatId: b.id, codeEncrypted: Buffer.from("not-a-real-ciphertext") });

  const [st] = await tx
    .insert(serviceType)
    .values({ tenantId, name: "Vårservice", defaultDurationMinutes: 120 })
    .returning();
  const [sup] = await tx.insert(supplier).values({ tenantId, name: "Marinbutiken" }).returning();
  const [p] = await tx
    .insert(part)
    .values({ tenantId, articleNumber: "21951346", description: "Impeller" })
    .returning();
  if (!st || !sup || !p) throw new Error("service type, supplier or part not created");
  const [j] = await tx
    .insert(job)
    .values({ tenantId, customerId: c.id, boatId: b.id, serviceTypeId: st.id, channel: "phone" })
    .returning();
  if (!j) throw new Error("job not created");
  const [v] = await tx
    .insert(visit)
    .values({
      tenantId,
      jobId: j.id,
      mechanicId: mechanic.id,
      timeWindow: timeRange(new Date("2027-04-20T06:00:00Z"), new Date("2027-04-20T08:00:00Z")),
      plannedMinutes: 120,
      status: "booked",
    })
    .returning();
  if (!v) throw new Error("visit not created");
  await tx
    .insert(jobLine)
    .values({ tenantId, jobId: j.id, type: "labour", description: "Arbete", unitPriceOre: 95_000 });
  await tx.insert(jobPart).values({ tenantId, jobId: j.id, partId: p.id, supplierId: sup.id });
  await tx
    .insert(workSchedule)
    .values({ tenantId, userId: mechanic.id, weekday: 1, startTime: "07:00", endTime: "17:00" });
  await tx.insert(scheduleBlock).values({
    tenantId,
    userId: mechanic.id,
    during: timeRange(new Date("2027-07-05T00:00:00Z"), new Date("2027-07-26T00:00:00Z")),
    reason: "Semester",
  });

  const [cl] = await tx
    .insert(call)
    .values({ tenantId, callerNumber: phone, customerId: c.id, startedAt: new Date(), jobId: j.id })
    .returning();
  const [m] = await tx
    .insert(message)
    .values({
      tenantId,
      channel: "sms",
      direction: "outbound",
      template: "f2_booking_confirmation",
      customerId: c.id,
      boatId: b.id,
      visitId: v.id,
      toAddress: phone,
      body: "Bokningen är klar.",
      status: "sent",
    })
    .returning();
  if (!cl || !m) throw new Error("call or message not created");
  await tx.insert(task).values({
    tenantId,
    type: "call_back",
    title: "Ring kunden",
    assigneeId: mechanic.id,
    customerId: c.id,
    callId: cl.id,
    messageId: m.id,
  });
  await tx.insert(waitlistEntry).values({ tenantId, customerId: c.id, boatId: b.id, areaId: a.id });
  const [cp] = await tx.insert(campaign).values({ tenantId, name: "Vårkampanj" }).returning();
  if (!cp) throw new Error("campaign not created");
  await tx
    .insert(campaignRecipient)
    .values({ tenantId, campaignId: cp.id, customerId: c.id, boatId: b.id });
  await tx.insert(survey).values({ tenantId, visitId: v.id, score: 5 });
  await tx.insert(consent).values({
    tenantId,
    customerId: c.id,
    type: "marketing_sms",
    status: "granted",
    source: "call",
  });
  await tx.insert(auditLog).values({
    tenantId,
    userId: mechanic.id,
    action: "access_code_viewed",
    subjectType: "visit",
    subjectId: v.id,
  });
  await tx.insert(domainEvent).values({
    tenantId,
    aggregateType: "visit",
    aggregateId: v.id,
    type: "visit.created",
    actorType: "system",
  });
  await tx.insert(idempotencyKey).values({
    tenantId,
    key: `${name}-key`,
    requestHash: "0".repeat(64),
    responseStatus: 201,
    responseBody: { id: v.id },
  });
  await tx
    .insert(approvalRule)
    .values({ tenantId, serviceTypeId: st.id, customerKind: "new", mode: "manual" });
  await tx
    .insert(mfaRecoveryCode)
    .values({ tenantId, appUserId: mechanic.id, codeHash: "0".repeat(64) });
  await tx
    .insert(smsOptOut)
    .values({ tenantId, phoneHash: "hash-" + tenantId, source: "sms_stop" });
  await tx.insert(shortLink).values({
    tenantId,
    visitId: v.id,
    purpose: "manage",
    codeHash: "link-" + tenantId,
    expiresAt: new Date("2027-04-20T06:00:00Z"),
  });
  await tx.insert(staffPasskey).values({
    tenantId,
    appUserId: mechanic.id,
    credentialId: `cred-${tenantId}`,
    publicKey: Buffer.from("not-a-real-public-key"),
  });
  await tx.insert(serviceReport).values({ tenantId, visitId: v.id });
  await tx.insert(verificationCode).values({
    tenantId,
    phone,
    codeHash: "0".repeat(64),
    expiresAt: new Date("2027-01-01T00:10:00Z"),
  });
  const [picture] = await tx
    .insert(attachment)
    .values({
      tenantId,
      ownerType: "job",
      ownerId: j.id,
      storageKey: `${tenantId}/jobs/${j.id}/drev.jpg`,
      contentType: "image/jpeg",
      sizeBytes: 1234,
    })
    .returning();
  if (!picture) throw new Error("picture not created");
  await tx.insert(nameplateReading).values({
    tenantId,
    attachmentId: picture.id,
    boatId: b.id,
    make: "Volvo Penta",
    confidence: "0.90",
    readBy: "fake",
  });
  await tx.insert(pushSubscription).values({
    tenantId,
    userId: mechanic.id,
    endpoint: `https://push.example/${tenantId}`,
    p256dh: "not-a-real-key",
    auth: "not-a-real-auth",
  });
  await tx.insert(fortnoxConnection).values({
    tenantId,
    accessTokenEncrypted: Buffer.from("not-a-real-token"),
    refreshTokenEncrypted: Buffer.from("not-a-real-token"),
    accessExpiresAt: new Date("2027-01-01T01:00:00Z"),
    refreshExpiresAt: new Date("2027-02-15T00:00:00Z"),
    scope: "invoice",
    connectedAt: new Date("2027-01-01T00:00:00Z"),
  });
  await tx.insert(boatSizeSample).values({
    tenantId,
    make: "Fairline",
    model: "34",
    modelKey: "fairline 34",
    lengthM: "10.40",
    widthM: "3.60",
  });
  const [hall] = await tx
    .insert(yardArea)
    .values({ tenantId, type: "hall", name: "Hall 1" })
    .returning();
  if (!hall) throw new Error("yard_area not created");
  const [row] = await tx
    .insert(yardRow)
    .values({ tenantId, areaId: hall.id, season: "2026/27", name: "Rad A", spots: 4 })
    .returning();
  if (!row) throw new Error("yard_row not created");
  await tx.insert(yardPlacement).values({
    tenantId,
    boatId: b.id,
    season: "2026/27",
    rowId: row.id,
    position: 1,
    state: "stored",
    placedBy: mechanic.id,
  });
  await tx.insert(workSession).values({
    tenantId,
    jobId: j.id,
    staffId: mechanic.id,
    startedAt: new Date("2026-10-05T07:00:00Z"),
    endedAt: new Date("2026-10-05T09:00:00Z"),
    doneText: "Bytt impeller",
    materials: [{ articleNumber: "21951346", name: "Impeller", quantity: 1 }],
  });
  await tx.insert(kpiSnapshot).values({
    tenantId,
    snapshotDate: "2027-03-01",
    kpi: "kpi14_prebooking_spring",
    value: "0.62",
  });

  return {
    visitId: v.id,
    tenantId,
    mechanicId: mechanic.id,
    customerId: c.id,
    boatId: b.id,
    engineId: e.id,
    locationId: l.id,
    jobId: j.id,
  };
}
