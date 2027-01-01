/**
 * Storage priced by area: the boat's length times its beam, times the firm's price per m² for
 * a season, never below the firm's lowest price. The receptionist says it as an approximate
 * price that the mechanic confirms. Pure.
 */

export interface StorageRate {
  /** Öre per m² and season, excluding VAT. */
  pricePerM2Ore: number;
  /** The least a boat costs, in öre. */
  minPriceOre: number | null;
}

export interface StorageQuote {
  lengthM: number;
  widthM: number;
  /** Rounded up to a tenth of a m². */
  areaM2: number;
  /** Rounded up to whole tens of kronor, in öre. */
  priceOre: number;
  /** The lowest price applied instead of the area price. */
  minimumApplied: boolean;
}

/** Sizes a caller can mean: a dinghy to a large motor cruiser. */
export const BOAT_SIZE_LIMITS = { length: [2, 30], width: [1, 8] } as const;

export type SizeProblem = "length" | "width" | "widerThanLong";

/** What is wrong with the sizes, or null when they are a boat's. */
export function sizeProblem(lengthM: number, widthM: number): SizeProblem | null {
  const [minL, maxL] = BOAT_SIZE_LIMITS.length;
  const [minW, maxW] = BOAT_SIZE_LIMITS.width;
  if (!Number.isFinite(lengthM) || lengthM < minL || lengthM > maxL) return "length";
  if (!Number.isFinite(widthM) || widthM < minW || widthM > maxW) return "width";
  if (widthM >= lengthM) return "widerThanLong";
  return null;
}

export function storageQuote(lengthM: number, widthM: number, rate: StorageRate): StorageQuote {
  const areaM2 = Math.ceil(Math.round(lengthM * widthM * 1000) / 100) / 10;
  const byArea = Math.ceil((areaM2 * rate.pricePerM2Ore) / 1000) * 1000;
  const minimum = rate.minPriceOre ?? 0;
  return {
    lengthM,
    widthM,
    areaM2,
    priceOre: Math.max(byArea, minimum),
    minimumApplied: minimum > byArea,
  };
}

export interface BoatSize {
  lengthM: number;
  widthM: number;
}

/**
 * The usual size of a model from the sizes the firm has seen for it: the median of each, so
 * one wrong answer does not move it. Null when none is known.
 */
export function typicalSize(sizes: readonly BoatSize[]): (BoatSize & { samples: number }) | null {
  const valid = sizes.filter((s) => sizeProblem(s.lengthM, s.widthM) === null);
  if (valid.length === 0) return null;
  const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const value =
      sorted.length % 2 === 1
        ? (sorted[mid] ?? 0)
        : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
    return Math.round(value * 100) / 100;
  };
  return {
    lengthM: median(valid.map((s) => s.lengthM)),
    widthM: median(valid.map((s) => s.widthM)),
    samples: valid.length,
  };
}

/** A make and model as one key, so "FAIRLINE  34" and "Fairline 34" are the same boat. */
export const modelKey = (make: string, model: string) =>
  `${make} ${model}`.toLowerCase().replace(/\s+/g, " ").trim();
