/**
 * Spelling for the Swedish voice. Names that look English are read with an American accent
 * by the voice, even with the language set to Swedish (Robert's calls, 2027-01-01): "Christian"
 * and "Caterpillar". Spelled the Swedish way they sound right. Only what is spoken changes;
 * the transcript and everything saved keep the real spelling. Pure.
 */
const RESPELL: readonly [RegExp, string][] = [
  // Christian, Christer, Christoffer, Christina: "Kr" as Swedes say it.
  [/\bChr(?=[aeiouyåäö])/g, "Kr"],
  [/\bchr(?=[aeiouyåäö])/g, "kr"],
  [/\bCaterpillar/g, "Katerpillar"],
  [/\bcaterpillar/g, "katerpillar"],
];

export function forSpeech(text: string): string {
  return RESPELL.reduce((t, [pattern, swedish]) => t.replace(pattern, swedish), text);
}
