/**
 * The work session (arbetspass), the heart of the yard module: one and the same thing seen
 * three ways, the time to invoice, the text on what was done and the line on the invoice
 * basis. It cannot be closed without the text, or the text is written on Friday, for the
 * whole week, from memory. Parts are added in the same step, standing at the boat. Pure.
 */
import type { StorageQuote } from "../pricing/storage";

export interface SessionMaterial {
  /** The part's number, for example Volvo Penta's. */
  articleNumber: string;
  name: string;
  quantity: number;
}

export interface WorkSession {
  startedAt: Date;
  endedAt: Date | null;
  doneText: string | null;
  materials: readonly SessionMaterial[];
}

export type CloseProblem = "noText" | "endBeforeStart" | "material";

/** The least text that says what was done. */
export const MIN_DONE_TEXT = 3;

/** Why the session cannot be closed like this, or null when it can. */
export function closeProblem(input: {
  startedAt: Date;
  endedAt: Date;
  doneText: string;
  materials: readonly SessionMaterial[];
}): CloseProblem | null {
  if (input.doneText.trim().length < MIN_DONE_TEXT) return "noText";
  if (input.endedAt.getTime() <= input.startedAt.getTime()) return "endBeforeStart";
  const badMaterial = input.materials.some(
    (m) =>
      !m.articleNumber.trim() ||
      !m.name.trim() ||
      !Number.isFinite(m.quantity) ||
      m.quantity <= 0 ||
      m.quantity > 10_000,
  );
  return badMaterial ? "material" : null;
}

/** Minutes worked, up to now for a session still running. */
export function sessionMinutes(session: Pick<WorkSession, "startedAt" | "endedAt">, now: Date) {
  const end = session.endedAt ?? now;
  return Math.max(0, Math.round((end.getTime() - session.startedAt.getTime()) / 60_000));
}

/** Hours to invoice: the minutes rounded up to the firm's step, 15 minutes unless it says. */
export function billableHours(minutes: number, stepMinutes = 15): number {
  if (minutes <= 0) return 0;
  const step = stepMinutes > 0 ? stepMinutes : 1;
  return (Math.ceil(minutes / step) * step) / 60;
}

/** "2 h 15 min", "45 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${String(m)} min`;
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}

export interface BasisLine {
  kind: "labour" | "material" | "storage";
  description: string;
  /** Hours for labour, a count for material, 1 for storage. */
  quantity: number;
  /** Öre excluding VAT, null when no price is known and a person sets it. */
  unitPriceOre: number | null;
  /** For material: the part's number. */
  articleNumber?: string;
}

/**
 * The invoice basis a work order's sessions propose: the time at the hourly rate, each part
 * once with its count summed, and storage by the boat's area. Nothing here is an invoice:
 * every line is approved by a person first.
 */
export function proposedBasis(input: {
  sessions: readonly WorkSession[];
  hourlyRateOre: number | null;
  stepMinutes?: number;
  /** Known sale prices by part number. */
  partPrices?: ReadonlyMap<string, number>;
  storage?: { serviceName: string; quote: StorageQuote } | null;
  labourText: string;
}): BasisLine[] {
  const lines: BasisLine[] = [];
  const closed = input.sessions.filter((s) => s.endedAt !== null);
  const minutes = closed.reduce((sum, s) => sum + sessionMinutes(s, s.endedAt ?? s.startedAt), 0);
  if (minutes > 0) {
    lines.push({
      kind: "labour",
      description: input.labourText,
      quantity: billableHours(minutes, input.stepMinutes),
      unitPriceOre: input.hourlyRateOre,
    });
  }
  const parts = new Map<string, BasisLine>();
  for (const s of closed) {
    for (const m of s.materials) {
      const key = m.articleNumber.trim().toUpperCase();
      const line = parts.get(key);
      if (line) line.quantity += m.quantity;
      else
        parts.set(key, {
          kind: "material",
          description: m.name.trim(),
          quantity: m.quantity,
          unitPriceOre: input.partPrices?.get(key) ?? null,
          articleNumber: m.articleNumber.trim(),
        });
    }
  }
  lines.push(...parts.values());
  if (input.storage) {
    const q = input.storage.quote;
    lines.push({
      kind: "storage",
      description: `${input.storage.serviceName}, ${String(q.lengthM).replace(".", ",")} × ${String(q.widthM).replace(".", ",")} m = ${String(q.areaM2).replace(".", ",")} m²`,
      quantity: 1,
      unitPriceOre: q.priceOre,
    });
  }
  return lines;
}

/**
 * Parts as typed on the phone, one per line: "21951346; Impeller; 1". A tab or a comma may
 * stand for the semicolon; the count may have a decimal comma and defaults to 1. Null when a
 * line cannot be read, so nothing is half saved.
 */
export function parseMaterials(text: string): SessionMaterial[] | null {
  const materials: SessionMaterial[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts =
      line.split(/\s*[;\t]\s*/).length >= 2 ? line.split(/\s*[;\t]\s*/) : line.split(/\s*,\s*/);
    const [articleNumber = "", name = "", count = "1"] = parts;
    const quantity = Number(count.replace(",", "."));
    if (!articleNumber || !name || parts.length > 3 || !Number.isFinite(quantity) || quantity <= 0)
      return null;
    materials.push({ articleNumber, name, quantity });
  }
  return materials;
}
