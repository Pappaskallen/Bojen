import type { Metadata } from "next";
import { formatKronor } from "@bojen/core";
import { crm, sv } from "@bojen/core/i18n/sv";
import { formatMinutes, sessionMinutes } from "@bojen/core/yard";
import { customer, boat, job, jobBasis, jobSessions, yardSettingsOf } from "@bojen/db";
import { and, eq, isNull } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db, requireStaff } from "../../../../../lib/server";
import { AdminNav } from "../../../nav";
import { YardNotice } from "../../notice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${crm.yard.order.title} – ${sv.app.name}`,
  robots: "noindex",
};

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const when = (d: Date) =>
  d.toLocaleString("sv-SE", {
    timeZone: "Europe/Stockholm",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * A work order: its sessions as one stream, newest first, and the invoice basis they
 * propose, which the owner or an administrator approves before it goes on the job.
 */
export default async function WorkOrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  const staff = await requireStaff(`/varv/order/${id}`);
  const query = await searchParams;
  const t = crm.yard.order;
  const tenantId = staff.context.tenantId;
  if (!(await yardSettingsOf(db(), tenantId)).enabled) redirect("/varv");
  if (!UUID.test(id)) notFound();
  const [j] = await db()
    .select({
      id: job.id,
      description: job.description,
      customer: customer.name,
      customerId: customer.id,
      boat: boat.name,
      boatId: boat.id,
      model: boat.model,
    })
    .from(job)
    .innerJoin(customer, and(eq(customer.tenantId, job.tenantId), eq(customer.id, job.customerId)))
    .leftJoin(boat, and(eq(boat.tenantId, job.tenantId), eq(boat.id, job.boatId)))
    .where(and(eq(job.tenantId, tenantId), eq(job.id, id), isNull(job.deletedAt)));
  if (!j) notFound();
  const canApprove = staff.role !== "mechanic";
  const now = new Date();
  const [sessions, basis] = await Promise.all([
    jobSessions(db(), tenantId, id),
    canApprove ? jobBasis(db(), tenantId, id) : Promise.resolve([]),
  ]);

  return (
    <main className="booking crm yard">
      <AdminNav current="sessions" />
      <h1>
        {t.title}: <a href={`/kunder/${j.customerId}`}>{j.customer}</a>
        {j.boatId ? (
          <>
            {", "}
            <a href={`/batar/${j.boatId}`}>{j.boat ?? j.model ?? ""}</a>
          </>
        ) : null}
      </h1>
      {j.description ? <p>{j.description}</p> : null}
      <YardNotice query={query} />

      <section aria-label={t.stream}>
        <h2>{t.stream}</h2>
        {sessions.length === 0 ? <p className="help">{t.noSessions}</p> : null}
        <ol className="yard-stream" reversed>
          {sessions.map((s) => (
            <li key={s.id}>
              <p>
                <strong>{s.staffName}</strong> · {when(s.startedAt)} ·{" "}
                {formatMinutes(sessionMinutes(s, now))}
                {s.endedAt === null ? <span className="badge"> {t.running}</span> : null}
                {s.billedAt ? <span className="help"> · {t.billed}</span> : null}
              </p>
              {s.doneText ? <p>{s.doneText}</p> : null}
              {s.materials.length > 0 ? (
                <ul>
                  {s.materials.map((m, i) => (
                    <li key={`${m.articleNumber}-${String(i)}`}>
                      {m.articleNumber} {m.name} × {String(m.quantity).replace(".", ",")}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      {canApprove ? (
        <section aria-label={t.basisTitle}>
          <h2>{t.basisTitle}</h2>
          <p className="help">{t.basisHelp}</p>
          {basis.length === 0 ? (
            <p>{t.noBasis}</p>
          ) : (
            <>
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
                  {basis.map((l, i) => (
                    <tr key={`${l.kind}-${String(i)}`}>
                      <td>
                        {l.articleNumber ? `${l.articleNumber} ` : ""}
                        {l.description}
                      </td>
                      <td>
                        {l.kind === "labour"
                          ? t.hours(l.quantity)
                          : String(l.quantity).replace(".", ",")}
                      </td>
                      <td>{l.unitPriceOre === null ? t.noPrice : formatKronor(l.unitPriceOre)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <form method="post" action="/api/varv/underlag">
                <input type="hidden" name="jobb" value={j.id} />
                <button type="submit">{t.approve}</button>
              </form>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}
