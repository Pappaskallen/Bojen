/**
 * Reading the firm's services and prices from Excel: jobs priced per job, and storage priced
 * per m² and season with a lowest price. Everything is checked before anything is saved, and
 * every problem names its row, as in the customer import. Pure: cells in, a plan out.
 */
import { crm } from "../i18n/sv";
import type { Cell } from "./customerImport";

const texts = crm.serviceImport;

export const SERVICE_COLUMNS = [
  "name",
  "unit",
  "price",
  "minPrice",
  "minutes",
  "mode",
  "preparation",
] as const satisfies readonly (keyof typeof texts.columns)[];

export type ServiceColumn = (typeof SERVICE_COLUMNS)[number];
export type PriceUnit = keyof typeof texts.units;
type Mode = "water" | "land" | "indoor";

const UNIT_WORDS: Record<PriceUnit, readonly string[]> = {
  fixed: ["per jobb", "jobb", "st", "styck", "fast", "fast pris"],
  per_m2: ["per m²", "per m2", "m²", "m2", "kvm", "per kvm", "kvadratmeter", "per kvadratmeter"],
};

const MODE_WORDS: Record<Mode, readonly string[]> = {
  land: ["stå på land", "på land", "land"],
  water: ["ligga i sjön", "i sjön", "i vattnet", "vatten", "sjön"],
  indoor: ["stå inomhus", "inomhus", "inne", "hall"],
};

export interface ImportService {
  row: number;
  name: string;
  unit: PriceUnit;
  /** Öre excluding VAT: per job, or per m² and season. Null is priced by quote. */
  priceOre: number | null;
  minPriceOre: number | null;
  /** 0 for storage, which is no visit. */
  minutes: number;
  requiredMode: Mode | null;
  preparation: string | null;
}

export interface ServiceProblem {
  row: number;
  message: string;
}

export interface ServicePlan {
  services: ImportService[];
  problems: ServiceProblem[];
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? `{${key}}`));

const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

function cellText(cell: Cell): string | null {
  if (cell === null || cell === undefined || cell instanceof Date) return null;
  const text = String(cell).trim().replace(/\s+/g, " ");
  return text.length > 0 ? text : null;
}

/** A number as people write it: "2 950", "2950 kr", "12,50". */
function cellNumber(cell: Cell): number | null | "invalid" {
  if (typeof cell === "number") return cell;
  const text = cellText(cell);
  if (text === null) return null;
  const cleaned = text
    .toLowerCase()
    .replace(/kr|sek|:-|min/g, "")
    .replace(/[\s\u00a0]/g, "")
    .replace(",", ".");
  const value = Number(cleaned);
  return cleaned !== "" && Number.isFinite(value) && value >= 0 ? value : "invalid";
}

const choose = <T extends string>(words: Record<T, readonly string[]>, value: string) =>
  (Object.keys(words) as T[]).find((key) => words[key].includes(normalize(value))) ?? null;

export function parseServiceSheet(rows: readonly (readonly Cell[])[]): ServicePlan {
  const titles = Object.fromEntries(
    SERVICE_COLUMNS.map((c) => [c, normalize(texts.columns[c])]),
  ) as Record<ServiceColumn, string>;
  const headerIndex = rows
    .slice(0, 10)
    .findIndex((r) => r.some((c) => normalize(cellText(c) ?? "") === titles.name));
  if (headerIndex < 0) {
    return {
      services: [],
      problems: [{ row: 1, message: fill(texts.errors.noHeader, { column: texts.columns.name }) }],
    };
  }
  const header = (rows[headerIndex] ?? []).map((c) => normalize(cellText(c) ?? ""));
  const at = Object.fromEntries(
    SERVICE_COLUMNS.map((c) => [c, header.indexOf(titles[c])]),
  ) as Record<ServiceColumn, number>;
  const get = (r: readonly Cell[], column: ServiceColumn) =>
    at[column] >= 0 ? r[at[column]] : undefined;

  const services: ImportService[] = [];
  const problems: ServiceProblem[] = [];
  const seen = new Map<string, number>();

  rows.slice(headerIndex + 1).forEach((r, i) => {
    const row = headerIndex + i + 2;
    if (!r.some((c) => cellText(c) !== null || typeof c === "number")) return;
    const fail = (message: string) => problems.push({ row, message });
    const before = problems.length;

    const name = cellText(get(r, "name"));
    if (!name) fail(texts.errors.noName);

    const unitText = cellText(get(r, "unit"));
    const unit: PriceUnit | null = unitText ? choose(UNIT_WORDS, unitText) : "fixed";
    if (!unit) fail(fill(texts.errors.unit, { value: unitText ?? "" }));

    const money = (column: "price" | "minPrice") => {
      const value = cellNumber(get(r, column));
      if (value === "invalid") {
        fail(
          fill(texts.errors.number, {
            column: texts.columns[column],
            value: cellText(get(r, column)) ?? "",
          }),
        );
        return null;
      }
      return value === null ? null : Math.round(value * 100);
    };
    const priceOre = money("price");
    const minPriceOre = money("minPrice");

    const minutesValue = cellNumber(get(r, "minutes"));
    let minutes = 0;
    if (minutesValue === "invalid") {
      fail(
        fill(texts.errors.number, {
          column: texts.columns.minutes,
          value: cellText(get(r, "minutes")) ?? "",
        }),
      );
    } else if (unit === "fixed") {
      if (minutesValue === null || minutesValue <= 0) fail(texts.errors.minutes);
      else minutes = Math.round(minutesValue);
    }
    if (unit === "per_m2" && priceOre === null) fail(texts.errors.storagePrice);

    const modeText = cellText(get(r, "mode"));
    const requiredMode = modeText ? choose(MODE_WORDS, modeText) : null;
    if (modeText && !requiredMode) {
      fail(
        fill(texts.errors.mode, {
          column: texts.columns.mode,
          value: modeText,
          allowed: "stå på land, ligga i sjön, stå inomhus",
        }),
      );
    }

    if (name) {
      const key = normalize(name);
      const first = seen.get(key);
      if (first !== undefined) fail(fill(texts.errors.duplicate, { row: first }));
      else seen.set(key, row);
    }

    if (problems.length === before && name && unit) {
      services.push({
        row,
        name,
        unit,
        priceOre,
        minPriceOre: unit === "per_m2" ? minPriceOre : null,
        minutes,
        requiredMode,
        preparation: cellText(get(r, "preparation")),
      });
    }
  });
  return { services, problems };
}

/** The template: a header and example rows, and the help sheet. */
export function serviceTemplate(): { data: (string | number | null)[][]; help: string[][] } {
  const header = SERVICE_COLUMNS.map((c) => texts.columns[c]);
  const data: (string | number | null)[][] = [
    header,
    ["Vårservice inombordare", texts.units.fixed, 2950, null, 120, null, null],
    ["Bälgbyte", texts.units.fixed, 6900, null, 240, "stå på land", null],
    ["Felsökning", texts.units.fixed, null, null, 90, null, null],
    ["Vinterförvaring utomhus", texts.units.per_m2, 120, 2500, null, null, null],
    ["Vinterförvaring inomhus", texts.units.per_m2, 260, 5000, null, null, null],
  ];
  const help: string[][] = [
    [texts.help.intro],
    [],
    [...texts.help.headers],
    ...SERVICE_COLUMNS.map((c) => [
      texts.columns[c],
      c === "name" ? texts.help.required : texts.help.optional,
      texts.help[c],
      c === "unit"
        ? `${texts.units.fixed}, ${texts.units.per_m2}`
        : c === "mode"
          ? "stå på land, ligga i sjön, stå inomhus"
          : "",
    ]),
  ];
  return { data, help };
}
