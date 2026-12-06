/**
 * Tries Azure Speech for real (byggplan step 6.2b): says a Swedish sentence with text to
 * speech, feeds that audio to speech to text in real time and prints what was heard and how
 * long each part took. Free on Azure's F0 tier.
 *
 *   AZURE_SPEECH_KEY=… pnpm --filter @bojen/voice speech-check ["Mening att säga"]
 */
import { azureSpeechFromEnv } from "@bojen/adapters";

const SENTENCE =
  "Hej, jag har en Volvo Penta i Bullandö och vill boka vårservice och bälgbyte nästa vecka.";

/** 16 kHz, 16 bit, mono: 32 000 bytes a second, sent in 20 ms frames as a phone call would. */
let lastSent = 0;

async function* realTime(audio: Uint8Array) {
  const frame = 640;
  // Two seconds of silence first, as when the call has just been answered: Azure connects then.
  for (let i = 0; i < 100; i++) {
    yield new Uint8Array(frame);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  for (let i = 0; i < audio.length; i += frame) {
    yield audio.subarray(i, i + frame);
    lastSent = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function main() {
  const speech = azureSpeechFromEnv();
  if (!speech) throw new Error("AZURE_SPEECH_KEY must be set");
  const sentence = process.argv[2] ?? SENTENCE;

  // A call keeps its connections open; the first request only warms them up.
  for await (const _ of speech.tts.synthesize("Hej.")) void _;
  const t0 = performance.now();
  let firstAudio = 0;
  const parts: Uint8Array[] = [];
  for await (const chunk of speech.tts.synthesize(sentence)) {
    if (!firstAudio) firstAudio = performance.now() - t0;
    parts.push(chunk);
  }
  const audio = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    audio.set(p, at);
    at += p.length;
  }
  console.info(
    `[tal] Text till tal: första ljudet efter ${String(Math.round(firstAudio))} ms, ${(audio.length / 32_000).toFixed(1)} s ljud.`,
  );

  let final = "";
  for await (const t of speech.stt.transcripts(realTime(audio))) {
    if (t.final) {
      final += (final ? " " : "") + t.text;
      const after = performance.now() - lastSent;
      console.info(
        `[tal] Hört: "${t.text}" (${String(Math.max(0, Math.round(after)))} ms efter talet)`,
      );
    }
  }
  console.info(`[tal] Sagt:  "${sentence}"`);
  console.info(`[tal] Hört:  "${final}"`);
}

main().catch((error: unknown) => {
  console.error("[tal]", (error as Error).message);
  process.exitCode = 1;
});
