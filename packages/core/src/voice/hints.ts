/**
 * What a misheard word most likely was. Speech recognition on a phone line knows few boat
 * words, and its word list holds at most a hundred, so the catalog of makes is matched against
 * what it wrote instead: a name the catalog knows it is misheard as ("katapult" for
 * Caterpillar), or a word that sounds like a make ("Katerpillar", "Jamaha"). The receptionist
 * gets the guess as a system note and asks the caller if it is right. Pure.
 */
import { MARINE_MAKES, type MarineMake } from "../catalog/marine";
import { MARINE_PLACES } from "../catalog/places";

export interface MakeHint {
  /** The words as the speech recognition wrote them. */
  heard: string;
  make: string;
  kind: MarineMake["kind"] | "place";
}

interface Known {
  name: string;
  kind: MakeHint["kind"];
  heard?: readonly string[] | undefined;
}

const KNOWN: readonly Known[] = [
  ...MARINE_MAKES,
  ...MARINE_PLACES.map((p) => ({ name: p.name, kind: "place" as const, heard: p.heard })),
];

const fold = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-zåäöéüæø0-9]+/g, " ")
    .trim();

/** A rough sound key: spellings that sound alike on the phone become the same. */
export function soundKey(word: string): string {
  return fold(word)
    .replace(/\s+/g, "")
    .replace(/sch|sh|ch|tj|sj/g, "S")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/qu/g, "kv")
    .replace(/ck|c|q/g, "k")
    .replace(/w/g, "v")
    .replace(/z/g, "s")
    .replace(/x/g, "ks")
    .replace(/^y/, "j")
    .replace(/y|ü/g, "i")
    .replace(/é/g, "e")
    .replace(/(.)\1+/g, "$1");
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j] ?? 0;
      row[j] = Math.min(
        above + 1,
        (row[j - 1] ?? 0) + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return row[b.length] ?? 0;
}

/** Makes that are also everyday words; only their known mishearings count, never a near miss. */
const EVERYDAY = new Set([
  "Bella",
  "Cobra",
  "Delta",
  "Honda",
  "IF",
  "Laurin",
  "MAN",
  "Minor",
  "Parker",
  "Pioner",
  "Regal",
  "Saga",
  "Selva",
  "Silver",
  "Targa",
  "Fjord",
  "Draco",
  "Marino",
  "Maxi",
]);
/** Words near a make's sound that are only Swedish. */
const SWEDISH = new Set(["parkera", "prices", "silvret", "sagan", "deltar", "bastu", "linjer"]);

const KEYS = KNOWN.map((m) => ({
  make: m,
  key: soundKey(m.name.replace(/ (marina|båtklubb)$/i, "")),
}));

/**
 * The makes the caller's words most likely meant, where the speech recognition did not write
 * the make itself. At most three; a make already said right gives no hint.
 */
export function makeHints(text: string): MakeHint[] {
  const said = ` ${fold(text)} `;
  const words = said.trim().split(" ").filter(Boolean);
  const hints: MakeHint[] = [];
  const add = (heard: string, make: Known) => {
    if (hints.some((h) => h.make === make.name)) return;
    // Said right, perhaps with an ending ("Bustern", "Nimbusen").
    const root = fold(make.name).replace(/ .*/, "");
    if (words.some((w) => w.startsWith(root) || (w.length >= 5 && root.startsWith(w)))) return;
    hints.push({ heard, make: make.name, kind: make.kind });
  };

  for (const make of KNOWN) {
    for (const heard of make.heard ?? []) {
      if (said.includes(` ${heard} `)) add(heard, make);
    }
  }

  // One word, or two run together ("katter pillar"), that sounds like a make.
  const pieces = [
    ...words,
    ...words.slice(1).flatMap((w, i) => {
      const before = words[i] ?? "";
      return before.length >= 3 && w.length >= 3 ? [`${before} ${w}`] : [];
    }),
  ].filter((p) => p.replace(" ", "").length >= 5 && !SWEDISH.has(p));
  for (const piece of pieces) {
    const key = soundKey(piece);
    for (const { make, key: makeKey } of KEYS) {
      if (EVERYDAY.has(make.name) || makeKey.length < 5) continue;
      const near =
        key === makeKey ||
        (makeKey.length >= 6 && key[0] === makeKey[0] && distance(key, makeKey) <= 1);
      if (near && fold(piece) !== fold(make.name)) add(piece, make);
    }
  }
  return hints.slice(0, 3);
}

/** The note the receptionist reads with the caller's words, or null when nothing was misheard. */
export function hintNote(hints: readonly MakeHint[]): string | null {
  if (hints.length === 0) return null;
  const guesses = hints
    .map(
      (h) =>
        `"${h.heard}" är troligen ${h.kind === "place" ? "" : h.kind === "engine" ? "motormärket " : "båtmärket "}${h.make}`,
    )
    .join(", ");
  return `(Systemnotis: taligenkänningen kan ha hört fel. ${guesses}. Fråga kort om det stämmer.)`;
}
