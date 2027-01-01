/**
 * Whether what the caller said sounds unfinished, so the agent waits for the rest instead of
 * answering "Eh, jag eh..." (Robert's calls 2027-01-01, where the agent spoke three times into
 * a caller who was still finding the words). Pure.
 */
const FILLERS = new Set([
  "eh",
  "ehm",
  "öh",
  "öhm",
  "äh",
  "ähm",
  "hm",
  "hmm",
  "mm",
  "alltså",
  "liksom",
  "typ",
  "asså",
]);

/** Words that cannot end a sentence: the caller has more to say. */
const OPEN_ENDS = new Set([
  "en",
  "ett",
  "den",
  "det",
  "jag",
  "vi",
  "och",
  "att",
  "som",
  "med",
  "på",
  "i",
  "till",
  "för",
  "är",
  "har",
  "skulle",
  "vill",
  "min",
  "mitt",
  "mina",
]);

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

export function soundsUnfinished(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  // Scribe writes a trailing "..." when the voice trails off.
  if (/(\.\.\.|…)$/.test(t)) return true;
  const w = words(t);
  if (w.length === 0) return false;
  // Only hesitation, as in "Eh." or "Ehm, öh".
  if (w.every((x) => FILLERS.has(x))) return !(w.length === 1 && (w[0] === "mm" || w[0] === "hm"));
  const last = w[w.length - 1] ?? "";
  // A sentence that ends on "eh" or on a word that needs a next one, with no full stop.
  if (FILLERS.has(last) && last !== "mm") return true;
  return OPEN_ENDS.has(last) && !/[.?!]$/.test(t);
}
