import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { baseColumns, tenantIsolationPolicy } from "./_shared";
import { engineType, placementMode } from "./enums";
import { tenant } from "./tenant";

/** A service in the firm's price list, for example "Vårservice inombordare". */
export const serviceType = pgTable(
  "service_type",
  {
    ...baseColumns,
    tenantId: uuid("tenant_id").notNull(),
    name: text("name").notNull(),
    defaultDurationMinutes: integer("default_duration_minutes").notNull(),
    /** The boat must be in this mode, for example on land for bottom work. Empty means any. */
    requiredMode: placementMode("required_mode"),
    engineType: engineType("engine_type"),
    /** Template of standard parts: `[{ partId, quantity }]`. */
    defaultParts: jsonb("default_parts").notNull().default([]),
    /** Price in öre excluding VAT: per job, or per m² and season when `priceUnit` is per_m2. */
    priceOre: integer("price_ore"),
    /** `fixed` for a job, `per_m2` for storage priced by the boat's length times beam. */
    priceUnit: text("price_unit").notNull().default("fixed"),
    /** Storage only: the least a boat costs, in öre. */
    minPriceOre: integer("min_price_ore"),
    /** What the customer should do before the visit, shown in confirmations. */
    preparationText: text("preparation_text"),
  },
  (t) => [
    foreignKey({ columns: [t.tenantId], foreignColumns: [tenant.id] }),
    unique("service_type_tenant_id_id_key").on(t.tenantId, t.id),
    check("service_type_price_unit", sql`${t.priceUnit} in ('fixed', 'per_m2')`),
    tenantIsolationPolicy(),
  ],
);
