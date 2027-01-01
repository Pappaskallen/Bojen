import type { Metadata } from "next";
import { crm, sv } from "@bojen/core/i18n/sv";
import { previousSeason, storageSeason } from "@bojen/core/yard";
import { yardBoats, yardMap, yardSettingsOf } from "@bojen/db";
import { db, requireStaff } from "../../../lib/server";
import { AdminNav } from "../nav";
import { SignOutButton } from "../sign-out";
import { queryValue, YardNotice } from "./notice";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `${crm.yard.title} – ${sv.app.name}`,
  robots: "noindex",
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const SEASON = /^\d{4}\/\d{2}$/;
const nextSeason = (s: string) => {
  const start = Number(s.slice(0, 4)) + 1;
  return `${String(start)}/${String(start + 1).slice(2)}`;
};

/**
 * The yard's map for a season: every dock, hall and yard with its rows, and the boats in each
 * row from the exit. Works as plain forms, for a phone in a hall with a poor signal.
 */
export default async function YardPage({ searchParams }: Props) {
  const staff = await requireStaff("/varv");
  const query = await searchParams;
  const t = crm.yard;
  const tenantId = staff.context.tenantId;
  const canLayout = staff.role !== "mechanic";
  const settings = await yardSettingsOf(db(), tenantId);

  if (!settings.enabled) {
    return (
      <main className="booking crm">
        <AdminNav current="yard" />
        <h1>{t.title}</h1>
        <p>{t.off}</p>
        {canLayout ? (
          <form method="post" action="/api/varv/sla-pa">
            <button type="submit">{t.turnOn}</button>
          </form>
        ) : (
          <p className="help">{t.onlyOwners}</p>
        )}
      </main>
    );
  }

  const asked = queryValue(query.sasong);
  const season = asked && SEASON.test(asked) ? asked : storageSeason(new Date());
  const [map, boats] = await Promise.all([
    yardMap(db(), tenantId, season),
    yardBoats(db(), tenantId),
  ]);
  const rows = map.areas.flatMap((a) => a.rows.map((r) => ({ ...r, area: a.name })));
  const boatLabel = (b: { name: string | null; make: string | null; model: string | null }) =>
    [b.name, [b.make, b.model].filter(Boolean).join(" ")].filter(Boolean).join(", ") ||
    t.unnamedBoat;

  return (
    <main className="booking crm yard">
      <AdminNav current="yard" />
      <h1>{t.title}</h1>
      <p className="help">{t.intro}</p>
      <SignOutButton />
      <YardNotice query={query} />

      <nav className="yard-season" aria-label={t.season(season)}>
        <a href={`/varv?sasong=${encodeURIComponent(previousSeason(season))}`}>
          ← {t.previousSeason}
        </a>
        <strong>{t.season(season)}</strong>
        <a href={`/varv?sasong=${encodeURIComponent(nextSeason(season))}`}>{t.nextSeason} →</a>
      </nav>

      {map.areas.length === 0 ? <p>{t.noAreas}</p> : null}
      {map.areas.map((area) => (
        <section key={area.id} className="yard-area" aria-label={area.name}>
          <h2>
            {area.name} <span className="help">{t.areaTypes[area.type]}</span>
          </h2>
          {area.rows.length === 0 ? <p className="help">{t.noRows}</p> : null}
          {area.rows.map((row) => (
            <div key={row.id} className="yard-row">
              <h3>
                {row.name}{" "}
                <span className="help">
                  {t.spotsUsed(row.boats.length, row.spots)} ·{" "}
                  {row.fixed ? t.fixedRow : t.seasonRow}
                </span>
              </h3>
              {row.boats.length === 0 ? (
                <p className="help">{t.emptyRow}</p>
              ) : (
                <ol className="yard-boats">
                  {row.boats.map((b) => (
                    <li key={b.boatId}>
                      <span className="yard-spot">{t.spot(b.position)}</span>{" "}
                      <a href={`/batar/${b.boatId}`}>{boatLabel(b)}</a>
                      {b.owner ? <span className="help"> · {b.owner}</span> : null}
                      <span className="help"> · {t.blockedBy(b.blockedBy)}</span>
                      {b.ready ? <span className="badge"> {t.ready}</span> : null}
                      <form method="post" action="/api/varv/placera" className="yard-inline">
                        <input type="hidden" name="sasong" value={season} />
                        <input type="hidden" name="bat" value={b.boatId} />
                        <button type="submit" name="lage" value="moved_out">
                          {t.moveOut}
                        </button>
                        <button type="submit" name="lage" value="launched">
                          {t.launch}
                        </button>
                      </form>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </section>
      ))}

      {rows.length > 0 && boats.length > 0 ? (
        <section aria-label={t.placeBoat}>
          <h2>{t.placeBoat}</h2>
          <form method="post" action="/api/varv/placera" className="yard-form">
            <input type="hidden" name="sasong" value={season} />
            <input type="hidden" name="lage" value="stored" />
            <label>
              {t.boat}
              <select name="bat" required>
                {boats.map((b) => (
                  <option key={b.id} value={b.id}>
                    {boatLabel(b)}
                    {b.owner ? ` (${b.owner})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.row}
              <select name="rad" required>
                {rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.area}: {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t.position}
              <input name="plats" type="number" min={1} max={500} required inputMode="numeric" />
            </label>
            <button type="submit">{t.place}</button>
          </form>
        </section>
      ) : null}

      {canLayout ? (
        <>
          <section aria-label={t.addRow}>
            <h2>{t.addRow}</h2>
            {map.areas.length > 0 ? (
              <form method="post" action="/api/varv/rad" className="yard-form">
                <input type="hidden" name="sasong" value={season} />
                <label>
                  {t.rowArea}
                  <select name="yta" required>
                    {map.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.rowName}
                  <input name="namn" required maxLength={60} />
                </label>
                <label>
                  {t.rowSpots}
                  <input
                    name="platser"
                    type="number"
                    min={1}
                    max={500}
                    required
                    inputMode="numeric"
                  />
                </label>
                <button type="submit">{t.addRow}</button>
              </form>
            ) : null}
            <form method="post" action="/api/varv/kopiera">
              <input type="hidden" name="sasong" value={season} />
              <button type="submit">{t.copyLast}</button>
            </form>
          </section>

          <section aria-label={t.addArea}>
            <h2>{t.addArea}</h2>
            <form method="post" action="/api/varv/yta" className="yard-form">
              <input type="hidden" name="sasong" value={season} />
              <label>
                {t.areaType}
                <select name="typ">
                  {Object.entries(t.areaTypes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.areaName}
                <input name="namn" required maxLength={80} />
              </label>
              <button type="submit">{t.addArea}</button>
            </form>
          </section>
        </>
      ) : null}
    </main>
  );
}
