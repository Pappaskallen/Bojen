import type { Metadata } from "next";
import { crm, sv } from "@bojen/core/i18n/sv";
import { formatMinutes } from "@bojen/core/yard";
import { openSessionOf, unfinishedSessions, workableJobs, yardSettingsOf } from "@bojen/db";
import { redirect } from "next/navigation";
import { db, requireStaff } from "../../../../lib/server";
import { AdminNav } from "../../nav";
import { YardNotice } from "../notice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${crm.yard.sessions.title} – ${sv.app.name}`,
  robots: "noindex",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const clock = (d: Date) =>
  d.toLocaleTimeString("sv-SE", {
    timeZone: "Europe/Stockholm",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Work sessions: one tap to start on a job, and closing it asks what was done and which parts
 * went in, standing at the boat. Everyone sees the sessions still running.
 */
export default async function SessionsPage({ searchParams }: Props) {
  const staff = await requireStaff("/varv/pass");
  const query = await searchParams;
  const t = crm.yard.sessions;
  const tenantId = staff.context.tenantId;
  if (!(await yardSettingsOf(db(), tenantId)).enabled) redirect("/varv");
  const now = new Date();
  const [mine, running, jobs] = await Promise.all([
    openSessionOf(db(), tenantId, staff.context.actor.id),
    unfinishedSessions(db(), tenantId, now),
    workableJobs(db(), tenantId),
  ]);
  const jobLabel = (j: { customer: string; boat: string | null; boatModel: string | null }) =>
    [j.customer, j.boat ?? j.boatModel].filter(Boolean).join(", ");

  return (
    <main className="booking crm yard">
      <AdminNav current="sessions" />
      <h1>{t.title}</h1>
      <p className="help">{t.intro}</p>
      <YardNotice query={query} />

      {mine ? (
        <section aria-label={t.running} className="yard-session">
          <h2>{t.running}</h2>
          <p>
            {t.runningOn(jobLabel(mine), clock(mine.startedAt))}{" "}
            <a href={`/varv/order/${mine.jobId}`}>{t.open}</a>
          </p>
          <form method="post" action="/api/varv/pass/avsluta" className="yard-form">
            <input type="hidden" name="pass" value={mine.id} />
            <label>
              {t.doneText}
              <textarea name="utfort" required minLength={3} maxLength={2000} rows={4} />
              <span className="help">{t.doneHelp}</span>
            </label>
            <label>
              {t.materials}
              <textarea name="delar" rows={3} maxLength={4000} />
              <span className="help">{t.materialsHelp}</span>
            </label>
            <button type="submit">{t.close}</button>
          </form>
        </section>
      ) : (
        <section aria-label={t.start}>
          <h2>{t.start}</h2>
          {jobs.length === 0 ? (
            <p>{t.noJobs}</p>
          ) : (
            <form method="post" action="/api/varv/pass/starta" className="yard-form">
              <label>
                {t.job}
                <select name="jobb" required>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {jobLabel(j)}
                      {j.service ? ` – ${j.service}` : j.description ? ` – ${j.description}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit">{t.start}</button>
            </form>
          )}
        </section>
      )}

      <section aria-label={t.othersTitle}>
        <h2>{t.othersTitle}</h2>
        {running.length === 0 ? (
          <p className="help">{t.nobody}</p>
        ) : (
          <ul>
            {running.map((s) => (
              <li key={s.id}>
                <a href={`/varv/order/${s.jobId}`}>
                  {t.minutes(s.staffName ?? "", clock(s.startedAt), formatMinutes(s.minutes))}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
