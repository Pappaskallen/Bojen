/**
 * The yard's map (varvsmodulen): docks, halls and the open yard, in rows. Pure.
 *
 * Two kinds of surface that must not be built as one:
 * - A dock's rows and numbered spots stay year after year (`season` is null).
 * - A hall is packed anew every season, so its rows belong to a season; last season's
 *   packing can be copied as a starting point.
 *
 * Every move is its own placement, never overwritten, so two people moving the same boat
 * without coverage both keep their move and the boat's history comes for free. The boat's
 * place now is its latest placement. Position 1 stands nearest the exit: every boat with a
 * lower position in the same row is in the way.
 */

export type YardAreaType = "dock" | "hall" | "yard";
export type PlacementState = "stored" | "moved_out" | "launched";

export interface YardRow {
  id: string;
  areaId: string;
  /** Null for a dock's fixed rows; a season like "2026/27" for a hall or the yard. */
  season: string | null;
  name: string;
  /** Numbered spots in a dock row; how many fit, roughly, in a hall row. */
  spots: number;
}

export interface Placement {
  boatId: string;
  season: string;
  rowId: string | null;
  position: number | null;
  state: PlacementState;
  /** When it happened; the later one wins, and on a tie the one saved last. */
  at: Date;
}

/** The storage season a date belongs to: from July, "2026/27"; before, "2025/26". */
export function storageSeason(date: Date): string {
  const year = Number(
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric" }).format(
      date,
    ),
  );
  const month = Number(
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", month: "numeric" }).format(
      date,
    ),
  );
  const start = month >= 7 ? year : year - 1;
  return `${String(start)}/${String(start + 1).slice(2)}`;
}

/** The season before, for copying a hall's packing: "2026/27" gives "2025/26". */
export function previousSeason(season: string): string {
  const start = Number(season.slice(0, 4)) - 1;
  return `${String(start)}/${String(start + 1).slice(2)}`;
}

/** The rows in use a season: the docks' fixed rows and the season's own. */
export function rowsForSeason(rows: readonly YardRow[], season: string): YardRow[] {
  return rows.filter((r) => r.season === null || r.season === season);
}

/** Each boat's place now this season: its latest placement. */
export function currentPlacements(
  placements: readonly Placement[],
  season: string,
): Map<string, Placement> {
  const now = new Map<string, Placement>();
  for (const p of placements) {
    if (p.season !== season) continue;
    const before = now.get(p.boatId);
    if (!before || p.at.getTime() >= before.at.getTime()) now.set(p.boatId, p);
  }
  return now;
}

const stored = (p: Placement, rowId: string) =>
  p.state === "stored" && p.rowId === rowId && p.position !== null;

/** The boats stored in a row, nearest the exit first: also the order they come out in spring. */
export function rowOrder(current: ReadonlyMap<string, Placement>, rowId: string): Placement[] {
  return [...current.values()]
    .filter((p) => stored(p, rowId))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

/** What must be moved to get the boat out: every boat nearer the exit in its row. */
export function blockers(current: ReadonlyMap<string, Placement>, boatId: string): Placement[] {
  const place = current.get(boatId);
  if (!place || place.state !== "stored" || place.rowId === null || place.position === null)
    return [];
  const position = place.position;
  return rowOrder(current, place.rowId).filter((p) => (p.position ?? 0) < position);
}

/** The first free spot in a row, or null when it is full. */
export function firstFreeSpot(
  current: ReadonlyMap<string, Placement>,
  row: YardRow,
): number | null {
  const taken = new Set(rowOrder(current, row.id).map((p) => p.position));
  for (let spot = 1; spot <= row.spots; spot++) if (!taken.has(spot)) return spot;
  return null;
}

/** Someone else already stands on that spot in the row. */
export function spotTaken(
  current: ReadonlyMap<string, Placement>,
  rowId: string,
  position: number,
  boatId: string,
): boolean {
  return rowOrder(current, rowId).some((p) => p.position === position && p.boatId !== boatId);
}

/**
 * A hall's rows for a new season, from last season's packing: same names and sizes, so the
 * packing starts from last winter instead of a blank sheet. Docks are never copied.
 */
export function rowsToCopy(
  rows: readonly YardRow[],
  areaTypes: ReadonlyMap<string, YardAreaType>,
  fromSeason: string,
  toSeason: string,
): Omit<YardRow, "id">[] {
  const existing = new Set(
    rows.filter((r) => r.season === toSeason).map((r) => `${r.areaId}:${r.name}`),
  );
  return rows
    .filter((r) => r.season === fromSeason && areaTypes.get(r.areaId) !== "dock")
    .filter((r) => !existing.has(`${r.areaId}:${r.name}`))
    .map((r) => ({ areaId: r.areaId, season: toSeason, name: r.name, spots: r.spots }));
}

/**
 * Ready for pick-up is not a place: a boat can stand in the hall and be ready. It follows
 * from the work: the boat has work this season, and all of it is done.
 */
export function readyForPickup(jobs: readonly { done: boolean }[]): boolean {
  return jobs.length > 0 && jobs.every((j) => j.done);
}
