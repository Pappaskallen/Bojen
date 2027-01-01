import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { baseColumns, tenantIsolationPolicy } from "./_shared";
import { boat } from "./boat";
import { job } from "./job";
import { tenant } from "./tenant";
import { appUser } from "./user";

/**
 * The yard module (varvsmodulen): the firm's own docks, halls and open yard, the rows in
 * them, every move of a boat, and the work sessions on a job. See `@bojen/core/yard`.
 */

/** A dock, a hall or the open yard. */
export const yardArea = pgTable(
  "yard_area",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    type: text("type").notNull(),
    name: text("name").notNull(),
    sortOrder: smallint("sort_order").notNull().default(0),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    unique("yard_area_tenant_id_id_key").on(t.tenantId, t.id),
    check("yard_area_type", sql`${t.type} in ('dock', 'hall', 'yard')`),
    tenantIsolationPolicy(),
  ],
);

/** A row: fixed year after year on a dock (no season), packed anew each season in a hall. */
export const yardRow = pgTable(
  "yard_row",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    areaId: uuid("area_id").notNull(),
    /** "2026/27"; empty for a dock's fixed rows. */
    season: text("season"),
    name: text("name").notNull(),
    spots: smallint("spots").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    unique("yard_row_tenant_id_id_key").on(t.tenantId, t.id),
    foreignKey({
      name: "yard_row_area_fk",
      columns: [t.tenantId, t.areaId],
      foreignColumns: [yardArea.tenantId, yardArea.id],
    }),
    check("yard_row_spots", sql`${t.spots} between 1 and 500`),
    check("yard_row_season", sql`${t.season} is null or ${t.season} ~ '^\\d{4}/\\d{2}$'`),
    index("yard_row_area_idx").on(t.tenantId, t.areaId, t.season),
    tenantIsolationPolicy(),
  ],
);

/**
 * One move of a boat, never overwritten: the boat's place now is its latest row this season.
 * The time is the server's (`created_at`), so two phones with different clocks agree.
 */
export const yardPlacement = pgTable(
  "yard_placement",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    boatId: uuid("boat_id").notNull(),
    season: text("season").notNull(),
    rowId: uuid("row_id"),
    /** 1 stands nearest the exit. */
    position: smallint("position"),
    state: text("state").notNull(),
    placedBy: uuid("placed_by"),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    foreignKey({
      name: "yard_placement_boat_fk",
      columns: [t.tenantId, t.boatId],
      foreignColumns: [boat.tenantId, boat.id],
    }),
    foreignKey({
      name: "yard_placement_row_fk",
      columns: [t.tenantId, t.rowId],
      foreignColumns: [yardRow.tenantId, yardRow.id],
    }),
    foreignKey({
      name: "yard_placement_placed_by_fk",
      columns: [t.tenantId, t.placedBy],
      foreignColumns: [appUser.tenantId, appUser.id],
    }),
    check("yard_placement_state", sql`${t.state} in ('stored', 'moved_out', 'launched')`),
    check(
      "yard_placement_stored_has_spot",
      sql`${t.state} <> 'stored' or (${t.rowId} is not null and ${t.position} >= 1)`,
    ),
    index("yard_placement_boat_idx").on(t.tenantId, t.season, t.boatId),
    tenantIsolationPolicy(),
  ],
);

/**
 * A work session on a job: the time to invoice, the text on what was done and the parts,
 * in one. It cannot be closed without the text.
 */
export const workSession = pgTable(
  "work_session",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    jobId: uuid("job_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    doneText: text("done_text"),
    /** `[{ articleNumber, name, quantity }]`. */
    materials: jsonb("materials").notNull().default([]),
    /** When its time and parts went onto the job's invoice basis; never twice. */
    billedAt: timestamp("billed_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    foreignKey({
      name: "work_session_job_fk",
      columns: [t.tenantId, t.jobId],
      foreignColumns: [job.tenantId, job.id],
    }),
    foreignKey({
      name: "work_session_staff_fk",
      columns: [t.tenantId, t.staffId],
      foreignColumns: [appUser.tenantId, appUser.id],
    }),
    check(
      "work_session_closed_has_text",
      sql`${t.endedAt} is null or (length(trim(coalesce(${t.doneText}, ''))) >= 3 and ${t.endedAt} > ${t.startedAt})`,
    ),
    index("work_session_job_idx").on(t.tenantId, t.jobId),
    index("work_session_open_idx").on(t.tenantId, t.staffId, t.endedAt),
    tenantIsolationPolicy(),
  ],
);
