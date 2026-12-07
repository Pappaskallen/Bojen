/**
 * What the agent's text sounds like when it is read aloud: text to speech says figures badly
 * (Robert heard "2950" as "tjo tusen" in the first test call, 2026-12-06), so figures are
 * written out in Swedish words before they are spoken. Phone numbers are read digit by digit
 * in their groups, ranges get "till", a day before a month is an ordinal, and an amount is a
 * number. The transcript keeps the figures; only the sound changes.
 */

const ONES = [
  "noll",
  "ett",
  "två",
  "tre",
  "fyra",
  "fem",
  "sex",
  "sju",
  "åtta",
  "nio",
  "tio",
  "elva",
  "tolv",
  "tretton",
  "fjorton",
  "femton",
  "sexton",
  "sjutton",
  "arton",
  "nitton",
];
const TENS = [
  "",
  "",
  "tjugo",
  "trettio",
  "fyrtio",
  "femtio",
  "sextio",
  "sjuttio",
  "åttio",
  "nittio",
];
const ORDINALS = [
  "",
  "första",
  "andra",
  "tredje",
  "fjärde",
  "femte",
  "sjätte",
  "sjunde",
  "åttonde",
  "nionde",
  "tionde",
  "elfte",
  "tolfte",
  "trettonde",
  "fjortonde",
  "femtonde",
  "sextonde",
  "sjuttonde",
  "artonde",
  "nittonde",
];
const MONTHS =
  "januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december";

/** 0 to 999 999 999 in words, as one says it: 2950 is "tvåtusen niohundrafemtio". */
export function numberWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 1e9) return String(n);
  if (n < 20) return ONES[n] ?? "";
  if (n < 100) {
    const rest = n % 10;
    return (TENS[Math.floor(n / 10)] ?? "") + (rest ? (ONES[rest] ?? "") : "");
  }
  if (n < 1000) {
    const rest = n % 100;
    const hundreds = Math.floor(n / 100);
    return `${hundreds === 1 ? "" : numberWords(hundreds)}hundra${rest ? numberWords(rest) : ""}`;
  }
  if (n < 1_000_000) {
    const rest = n % 1000;
    const thousands = Math.floor(n / 1000);
    const head = `${thousands === 1 ? "" : numberWords(thousands)}tusen`;
    return rest ? `${head} ${numberWords(rest)}` : head;
  }
  const rest = n % 1_000_000;
  const millions = Math.floor(n / 1_000_000);
  const head = millions === 1 ? "en miljon" : `${numberWords(millions)} miljoner`;
  return rest ? `${head} ${numberWords(rest)}` : head;
}

/** 1 to 31 as an ordinal, for dates: 21 is "tjugoförsta". */
export function ordinalWords(n: number): string {
  if (n < 20) return ORDINALS[n] ?? String(n);
  const rest = n % 10;
  const tens = TENS[Math.floor(n / 10)] ?? "";
  return rest ? tens + (ORDINALS[rest] ?? "") : `${tens}nde`;
}

const digitWords = (digits: string) => [...digits].map((d) => ONES[Number(d)] ?? d).join(" ");

/**
 * Boat makes whose models are numbers. Engine makes are not here: a "Mercury 150" is
 * "hundrafemtio", but a "Flipper 840" is "åtta fyrtio" (Robert, 2026-12-07).
 */
const BOAT_MAKES = [
  "Flipper",
  "Princess",
  "Buster",
  "Nimbus",
  "Bavaria",
  "Hallberg-Rassy",
  "Albin",
  "Ryds",
  "Linder",
  "Windy",
  "Fairline",
  "Sunseeker",
  "Bayliner",
  "Chaparral",
  "Azimut",
  "Jeanneau",
  "Beneteau",
  "Sea Ray",
  "Uttern",
  "Anytec",
  "Axopar",
  "XO",
  "Marex",
  "Nord Star",
  "Sargo",
  "Targa",
  "Aquador",
  "Finnmaster",
  "Yamarin",
  "Askeladden",
  "Quicksilver",
  "Cobra",
  "Grandezza",
  "Galeon",
  "Sealine",
  "Delta",
  "Storebro",
  "Coronet",
  "Maxi",
  "Saga",
];

/** A boat model of three figures as one says it: 840 is "åtta fyrtio", 805 "åtta noll fem". */
export function boatModelWords(digits: string): string {
  const head = ONES[Number(digits[0])] ?? "";
  const tail = Number(digits.slice(1));
  if (tail === 0) return numberWords(Number(digits));
  return tail < 10 ? `${head} noll ${ONES[tail] ?? ""}` : `${head} ${numberWords(tail)}`;
}

/** "Flipper 840", "Jeanneau Merry Fisher 795": a make, at most two model words, three figures. */
const BOAT_MODEL = new RegExp(
  `\\b((?:${BOAT_MAKES.join("|")})(?:\\s+[A-Za-zÅÄÖåäö-]+){0,2}?\\s+)(\\d{3})(?![\\d,.:]\\d|\\d|[A-Za-zÅÄÖåäö])`,
  "gi",
);

/** The text with its figures as words, ready for text to speech. */
export function spokenText(text: string): string {
  return (
    text
      // Phone numbers, digit by digit in their groups: "0700 222 005", "+46 70-174 06 10".
      .replace(/(?<!\d)(?:\+46 ?|0)\d[\d -]{5,}\d(?!\d|[,.]\d)/g, (number) => {
        const plus = number.startsWith("+46");
        const groups = (plus ? number.slice(3) : number).trim().split(/[ -]+/);
        return (plus ? ["plus fyrtiosex", ...groups.map(digitWords)] : groups.map(digitWords)).join(
          ", ",
        );
      })
      // Boat models: "Flipper 840" is "Flipper åtta fyrtio".
      .replace(BOAT_MODEL, (_, make: string, digits: string) => make + boatModelWords(digits))
      // Thousands written with a space: "2 950 kronor".
      .replace(/(?<!\d)(\d{1,3})(?: (\d{3}))+(?!\d)/g, (m) => m.replace(/ /g, ""))
      // Times: "08:30" and "kl. 8.30".
      .replace(/(?<![\d,.:])(\d{1,2})[:.](\d{2})(?!\d|[,.:]\d)/g, (_, h: string, m: string) =>
        Number(m) === 0
          ? numberWords(Number(h))
          : `${numberWords(Number(h))} och ${numberWords(Number(m))}`,
      )
      // A day before a month: "21 april" is "tjugoförsta april".
      .replace(new RegExp(`(?<!\\d)(\\d{1,2})(?=\\s+(?:${MONTHS})\\b)`, "gi"), (d: string) =>
        Number(d) >= 1 && Number(d) <= 31 ? ordinalWords(Number(d)) : d,
      )
      // Ranges: "08–12" is "åtta till tolv".
      .replace(/(?<![A-Za-zÅÄÖåäö\d])(\d+)\s*[–-]\s*(\d+)/g, "$1 till $2")
      // An engine model of letters and figures: "F150" is "F hundrafemtio"; "D4" stays.
      .replace(
        /\b([A-ZÅÄÖ]{1,2})(\d{2,3})\b/g,
        (_, l: string, d: string) => `${l} ${numberWords(Number(d))}`,
      )
      // Decimals: "2,5" is "två komma fem".
      .replace(/(\d+),(\d+)/g, (_, a: string, b: string) => `${a} komma ${digitWords(b)}`)
      // An engine size: "Mercruiser 5.0" is "fem komma noll" (times were taken above).
      .replace(
        /(?<![\d.])(\d)\.(\d)(?![\d.])/g,
        (_, a: string, b: string) => `${a} komma ${digitWords(b)}`,
      )
      // What is left is a number, unless it is part of a model name like "D4" or "F150".
      .replace(/(?<![A-Za-zÅÄÖåäö\d])\d+(?![A-Za-zÅÄÖåäö\d])/g, (d) => numberWords(Number(d)))
  );
}
