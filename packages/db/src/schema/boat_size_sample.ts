import { foreignKey, index, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { baseColumns, tenantIsolationPolicy } from "./_shared";
import { tenant } from "./tenant";

/**
 * A boat model's length and beam as a caller gave them for a storage price. The firm's own
 * list of sizes grows with every call, so the receptionist can suggest a model's usual size
 * to the next caller. Make and model only: nothing that says whose boat it was.
 */
export const boatSizeSample = pgTable(
  "boat_size_sample",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    make: text("make").notNull(),
    model: text("model").notNull(),
    /** Make and model in lower case with single spaces (`modelKey`). */
    modelKey: text("model_key").notNull(),
    lengthM: numeric("length_m", { precision: 5, scale: 2 }).notNull(),
    widthM: numeric("width_m", { precision: 4, scale: 2 }).notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    index("boat_size_sample_model_idx").on(t.tenantId, t.modelKey),
    tenantIsolationPolicy(),
  ],
);
