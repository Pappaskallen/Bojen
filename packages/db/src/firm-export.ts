/**
 * The export of a whole firm when the contract ends (personuppgiftsbiträdesavtalet § 11): the
 * firm's customers, boats, jobs and reports in a machine-readable format. Each customer is the
 * same as the customer export of step 7.4, so codes and access information are never in it,
 * only that there is some. Bojen runs it on the firm's request with `pnpm db:export-firm`.
 */
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "./client";
import { exportCustomer, type CustomerExport } from "./privacy";
import { auditLog, customer, location, serviceType, tenant } from "./schema";

export interface FirmExport {
  format: "bojen-firma-export/1";
  exportedAt: string;
  firm: { id: string; name: string; slug: string | null };
  places: {
    id: string;
    type: string;
    name: string;
    address: string | null;
    accessMethod: string;
    crossingMinutes: number | null;
  }[];
  services: {
    id: string;
    name: string;
    minutes: number;
    requiredMode: string | null;
    priceOre: number | null;
  }[];
  customers: (CustomerExport & { id: string })[];
}

/** The firm's data, or null when there is no such firm. The export is written to the audit log. */
export async function exportFirm(
  db: Pick<Database, "select" | "insert">,
  tenantId: string,
  now: Date,
): Promise<FirmExport | null> {
  const [firm] = await db
    .select({ id: tenant.id, name: tenant.name, slug: tenant.slug })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  if (!firm) return null;

  const places = await db
    .select({
      id: location.id,
      type: location.type,
      name: location.name,
      address: location.address,
      accessMethod: location.accessMethod,
      crossingMinutes: location.crossingMinutes,
    })
    .from(location)
    .where(and(eq(location.tenantId, tenantId), isNull(location.deletedAt)))
    .orderBy(asc(location.name));
  const services = await db
    .select({
      id: serviceType.id,
      name: serviceType.name,
      minutes: serviceType.defaultDurationMinutes,
      requiredMode: serviceType.requiredMode,
      priceOre: serviceType.priceOre,
    })
    .from(serviceType)
    .where(and(eq(serviceType.tenantId, tenantId), isNull(serviceType.deletedAt)))
    .orderBy(asc(serviceType.name));
  const ids = await db
    .select({ id: customer.id })
    .from(customer)
    .where(and(eq(customer.tenantId, tenantId), isNull(customer.deletedAt)))
    .orderBy(asc(customer.createdAt), asc(customer.id));

  const customers: FirmExport["customers"] = [];
  for (const { id } of ids) {
    const one = await exportCustomer(db, tenantId, id, now);
    if (one) customers.push({ id, ...one });
  }

  await db.insert(auditLog).values({
    tenantId,
    userId: null,
    action: "tenant.exported",
    subjectType: "tenant",
    subjectId: tenantId,
    details: { customers: customers.length },
    occurredAt: now,
  });
  return {
    format: "bojen-firma-export/1",
    exportedAt: now.toISOString(),
    firm,
    places,
    services,
    customers,
  };
}
