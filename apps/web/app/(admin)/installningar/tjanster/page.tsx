import type { Metadata } from "next";
import { crm, sv } from "@bojen/core/i18n/sv";
import { serviceType } from "@bojen/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, requireStaff } from "../../../../lib/server";
import { AdminNav } from "../../nav";
import { SignOutButton } from "../../sign-out";
import { ServiceImportForm } from "./import-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${crm.serviceImport.page.title} – ${sv.app.name}`,
  robots: "noindex",
};

const kronor = (ore: number | null) => (ore === null ? null : ore / 100);

/** The firm's services and prices, and the Excel import that changes many at once. */
export default async function ServicesPage() {
  const staff = await requireStaff("/installningar/tjanster");
  const t = crm.serviceImport.page;
  const services = await db()
    .select({
      id: serviceType.id,
      name: serviceType.name,
      price: serviceType.priceOre,
      unit: serviceType.priceUnit,
      minPrice: serviceType.minPriceOre,
      minutes: serviceType.defaultDurationMinutes,
    })
    .from(serviceType)
    .where(and(eq(serviceType.tenantId, staff.context.tenantId), isNull(serviceType.deletedAt)))
    .orderBy(asc(serviceType.name));
  const canChange = staff.role !== "mechanic";

  return (
    <main className="booking crm">
      <AdminNav current="services" />
      <h1>{t.title}</h1>
      <p className="help">{t.intro}</p>
      <SignOutButton />

      {services.length === 0 ? (
        <p>{t.empty}</p>
      ) : (
        <table>
          <thead>
            <tr>
              {t.headers.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{t.price(kronor(s.price), s.unit === "per_m2", kronor(s.minPrice))}</td>
                <td>{t.minutes(s.unit === "per_m2" ? 0 : s.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canChange ? (
        <section aria-label={t.title}>
          <p>
            <a className="button" href="/api/installningar/tjanster/mall" download>
              {t.template}
            </a>
          </p>
          <ServiceImportForm />
        </section>
      ) : (
        <p className="help">{t.onlyOwners}</p>
      )}
    </main>
  );
}
