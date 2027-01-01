/**
 * A boat's length from the number in its model name, when no caller has given the size yet
 * (Robert, 2027-01-01). The number means different things for different makes:
 *
 * - Yachts from Britain, Italy and America, and most sailing boats, count in feet:
 *   Azimut 52 is 52 ft, Princess 440 and Nimbus 305 are 44 and 30.5 ft.
 * - Nordic day boats count in decimetres or centimetres: Yamarin 63 is 6.3 m, Flipper 640 and
 *   Bella 700 are 6.4 and 7 m.
 *
 * Applied blindly, a Flipper 640 would become 64 ft, so only makes on the lists are read, and
 * the result is only ever a suggestion the caller confirms. The name says nothing about the
 * beam. The real length is often a little longer than the name. Pure.
 */
import { BOAT_SIZE_LIMITS } from "./storage";

/** Makes whose model number is in feet; three digits are tenths of a foot (440 = 44 ft). */
const FEET = [
  "azimut",
  "princess",
  "fairline",
  "sunseeker",
  "sealine",
  "ferretti",
  "riva",
  "pershing",
  "cranchi",
  "windy",
  "marex",
  "bayliner",
  "sea ray",
  "searay",
  "chaparral",
  "four winns",
  "regal",
  "hallberg-rassy",
  "hallberg rassy",
  "najad",
  "malö",
  "arcona",
  "bavaria",
  "dehler",
  "hanse",
  "grand soleil",
  "swan",
  "nautor swan",
];

/** Makes whose model number is in decimetres (63 = 6.3 m) or centimetres (640 = 6.4 m). */
const METRIC = [
  "flipper",
  "yamarin",
  "bella",
  "ryds",
  "uttern",
  "quicksilver",
  "finnmaster",
  "terhi",
  "linder",
  "askeladden",
  "silver",
  "buster",
];

/** Makes on the feet list only for three-digit models: Nimbus 305 is feet, Nimbus T11 metres. */
const FEET_THREE_DIGITS = ["nimbus"];

export interface LengthFromName {
  /** Rounded to a tenth of a metre. */
  lengthM: number;
  unit: "feet" | "metric";
}

const FOOT_M = 0.3048;
const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** The first stand-alone number of two or three digits in the model, as in "Targa 34" or "D55". */
function modelNumber(model: string): string | null {
  const m = /(?:^|[^\d])(\d{2,3})(?:[.,]\d)?(?!\d)/.exec(model);
  return m?.[1] ?? null;
}

export function lengthFromModelName(make: string, model: string): LengthFromName | null {
  const brand = normal(make);
  const digits = modelNumber(model);
  if (!digits) return null;
  const unit =
    FEET.includes(brand) || (FEET_THREE_DIGITS.includes(brand) && digits.length === 3)
      ? "feet"
      : METRIC.includes(brand)
        ? "metric"
        : null;
  if (!unit) return null;
  const n = Number(digits);
  const metres =
    unit === "feet"
      ? (digits.length === 3 ? n / 10 : n) * FOOT_M
      : digits.length === 3
        ? n / 100
        : n / 10;
  const lengthM = Math.round(metres * 10) / 10;
  const [min, max] = BOAT_SIZE_LIMITS.length;
  return lengthM >= min && lengthM <= max ? { lengthM, unit } : null;
}
