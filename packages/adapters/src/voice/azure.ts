/**
 * Azure Speech in Sweden Central (byggplan step 6.2b, spec 8): Swedish speech to text with the
 * firm's word list, and Swedish neural text to speech. The audio both ways is raw 16-bit mono
 * PCM, by default at 16 kHz, which is what the telephony side gives and takes.
 *
 * Speech to text streams through Azure's SDK (continuous recognition with partial results,
 * so that barge-in reacts at once); text to speech is one REST call per sentence, streamed
 * back as it is made, so the first audio comes before the whole sentence is ready.
 */
import type { SpeechToText, TextToSpeech, Transcript } from "@bojen/core";
import * as sdk from "microsoft-cognitiveservices-speech-sdk";

export interface AzureSpeechOptions {
  key: string;
  /** For example `swedencentral`. */
  region: string;
}

/** Words Azure should expect: makes, models and places it would otherwise mishear. */
export const DEFAULT_PHRASES = [
  "Volvo Penta",
  "Mercury",
  "Mercruiser",
  "Yamaha",
  "Suzuki",
  "Honda",
  "Evinrude",
  "Tohatsu",
  "Yanmar",
  "Nanni",
  "Princess",
  "Buster",
  "Nimbus",
  "Bavaria",
  "Hallberg-Rassy",
  "Albin",
  "Ryds",
  "Linder",
  "Flipper",
  "Windy",
  "drev",
  "inombordare",
  "utombordare",
  "bälgbyte",
  "impeller",
  "vinterförvaring",
  "sjösättning",
  "upptagning",
  "vårservice",
  "höstservice",
  "marina",
  "båtklubb",
  "Bullandö",
  "Saltsjöbaden",
  "Värmdö",
  "Ingarö",
  "Jungfrusund",
  "Stavsnäs",
  "Vaxholm",
  "Nacka",
  "Djurö",
  "Gustavsberg",
  "Ekerö",
  "Åkersberga",
  "lanterna",
  "lanternor",
  "toppljus",
  "navigationsljus",
  "länspump",
  "bogpropeller",
  "propeller",
  "axeltätning",
  "rak axel",
  "drevbälg",
  "kylvattenpump",
  "termostat",
  "startbatteri",
  "landström",
  "laddare",
  "septitank",
  "skrov",
  "bottenmålning",
  "anoder",
  "zinkanoder",
  "V8",
  "V12",
  "Caterpillar",
  "Cummins",
  "Chaparral",
  "Azimut",
  "Fairline",
  "Sunseeker",
  "Bayliner",
  "Karlslund",
  "Slagsta",
  "Movitz",
];

/** What the recogniser does, so that tests can give a fake one. */
export interface Recognizer {
  start(audio: AsyncIterable<Uint8Array>, emit: (t: Transcript) => void): Promise<void>;
  stop(): Promise<void>;
}

export interface AzureSpeechToTextOptions extends AzureSpeechOptions {
  phrases?: string[];
  sampleRate?: number;
  /** Builds the recogniser; Azure's SDK unless a test gives another. */
  recognizer?: () => Recognizer;
}

function sdkRecognizer(options: AzureSpeechToTextOptions): Recognizer {
  let recognizer: sdk.SpeechRecognizer | null = null;
  return {
    async start(audio, emit) {
      const config = sdk.SpeechConfig.fromSubscription(options.key, options.region);
      config.speechRecognitionLanguage = "sv-SE";
      // Shorter silence before a phrase counts as said, for a quicker answer (p90 < 1.2 s).
      config.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, "500");
      const format = sdk.AudioStreamFormat.getWaveFormatPCM(options.sampleRate ?? 16_000, 16, 1);
      const push = sdk.AudioInputStream.createPushStream(format);
      recognizer = new sdk.SpeechRecognizer(config, sdk.AudioConfig.fromStreamInput(push));
      const phrases = sdk.PhraseListGrammar.fromRecognizer(recognizer);
      for (const p of options.phrases ?? DEFAULT_PHRASES) phrases.addPhrase(p);
      recognizer.recognizing = (_, e) => {
        if (e.result.text) emit({ text: e.result.text, final: false });
      };
      recognizer.recognized = (_, e) => {
        if (e.result.reason === sdk.ResultReason.RecognizedSpeech && e.result.text) {
          emit({ text: e.result.text, final: true });
        }
      };
      const r = recognizer;
      await new Promise<void>((resolve, reject) => {
        r.startContinuousRecognitionAsync(resolve, (error) => {
          reject(new Error(`Azure speech to text did not start: ${error}`));
        });
      });
      for await (const chunk of audio) {
        push.write(new Uint8Array(chunk).buffer);
      }
      push.close();
    },
    async stop() {
      const r = recognizer;
      if (!r) return;
      await new Promise<void>((resolve) => {
        r.stopContinuousRecognitionAsync(resolve, () => {
          resolve();
        });
      });
      r.close();
    },
  };
}

/** Swedish speech to text; partial transcripts first, then the final one per phrase. */
export function createAzureSpeechToText(options: AzureSpeechToTextOptions): SpeechToText {
  return {
    async *transcripts(audio) {
      const recognizer = (options.recognizer ?? (() => sdkRecognizer(options)))();
      const queue: Transcript[] = [];
      let wake: (() => void) | null = null;
      let done = false;
      let failed: unknown = null;
      const notify = () => {
        wake?.();
        wake = null;
      };
      // Azure gives the last phrase a moment after the audio ends.
      const finished = recognizer
        .start(audio, (t) => {
          queue.push(t);
          notify();
        })
        .then(() => new Promise((resolve) => setTimeout(resolve, 1500)))
        .catch((error: unknown) => {
          failed = error;
        })
        .finally(() => {
          done = true;
          notify();
        });
      try {
        while (true) {
          const next = queue.shift();
          if (next) {
            yield next;
            continue;
          }
          if (failed) throw failed;
          if (done) break;
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
      } finally {
        await finished;
        await recognizer.stop();
      }
    },
  };
}

export interface AzureTextToSpeechOptions extends AzureSpeechOptions {
  /** A Swedish voice; Harper (MAI-Voice Flash) unless another is given. */
  voice?: string;
  /** A speaking style the voice has, or null for none; `customer_call_center` by default. */
  style?: string | null;
  /** How fast it talks, as SSML prosody (`+30%`), or null for the voice's own pace. */
  rate?: string | null;
  /** Azure's output format; raw PCM so that it can be played without a header. */
  format?: string;
  fetch?: typeof globalThis.fetch;
}

const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

/**
 * The voice the agent speaks with, chosen by Robert from samples on 2026-12-06: Harper sounded
 * the most human and starts in about 0.4 s, against about 1 s for the older Sofie.
 */
export const DEFAULT_VOICE = "sv-SE-Harper:MAI-Voice-2.1-Flash";
export const DEFAULT_STYLE = "customer_call_center";
/** Robert found the voices too slow (2026-12-06); at +30 % Harper sounds like a person on the phone. */
export const DEFAULT_RATE = "+30%";

/** The SSML for one sentence. */
export function ssml(
  text: string,
  voice = DEFAULT_VOICE,
  style: string | null = null,
  rate: string | null = null,
): string {
  const paced = rate ? `<prosody rate="${rate}">${escapeXml(text)}</prosody>` : escapeXml(text);
  const said = style ? `<mstts:express-as style="${style}">${paced}</mstts:express-as>` : paced;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="sv-SE"><voice name="${voice}">${said}</voice></speak>`;
}

/** Swedish text to speech over Azure's REST API, streamed back as it arrives. */
export function createAzureTextToSpeech(options: AzureTextToSpeechOptions): TextToSpeech {
  const send = options.fetch ?? globalThis.fetch;
  const url = `https://${options.region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  return {
    async *synthesize(text, signal) {
      const response = await send(url, {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": options.key,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": options.format ?? "raw-16khz-16bit-mono-pcm",
          "User-Agent": "bojen",
        },
        body: ssml(
          text,
          options.voice ?? DEFAULT_VOICE,
          options.style === undefined ? (options.voice ? null : DEFAULT_STYLE) : options.style,
          options.rate === undefined ? DEFAULT_RATE : options.rate,
        ),
        ...(signal ? { signal } : {}),
      }).catch((error: unknown) => {
        if (signal?.aborted) return null;
        throw error;
      });
      if (!response) return;
      if (!response.ok || !response.body) {
        throw new Error(`Azure text to speech answered ${String(response.status)}`);
      }
      const reader = response.body.getReader();
      try {
        while (!signal?.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          yield value;
        }
      } catch (error) {
        if (!signal?.aborted) throw error;
      } finally {
        reader.releaseLock();
      }
    },
  };
}

/** Both from `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`; null when the key is missing. */
export function azureSpeechFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): { stt: SpeechToText; tts: TextToSpeech } | null {
  const key = env.AZURE_SPEECH_KEY;
  if (!key) return null;
  const region = env.AZURE_SPEECH_REGION ?? "swedencentral";
  return {
    stt: createAzureSpeechToText({ key, region }),
    tts: createAzureTextToSpeech({
      key,
      region,
      ...(env.AZURE_SPEECH_VOICE ? { voice: env.AZURE_SPEECH_VOICE } : {}),
      ...(env.AZURE_SPEECH_RATE ? { rate: env.AZURE_SPEECH_RATE } : {}),
    }),
  };
}
