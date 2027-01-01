/**
 * Swedish speech to text with ElevenLabs Scribe v3 Live (Robert's choice 2026-12-06, after Azure
 * heard "lanterna" as "bland tärna"). Audio streams over the realtime WebSocket as 16 kHz PCM.
 * Scribe predicts when the caller has finished their turn, so a pause mid-thought does not cut
 * them off; 0.5 s of silence after a likely end gives the final text. Measured from Sweden, the
 * final text came about 0.5 s after the last word.
 *
 * The API key only buys a single-use token over HTTPS; the socket gets the token, and neither is
 * ever logged.
 */
import type { SpeechToText, Transcript } from "@bojen/core";
import type { TtsConnect } from "./elevenlabs";

export const SCRIBE_MODEL = "scribe_v3_live";
const ENDPOINT = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
const TOKEN_URL = "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe";

/**
 * Words Scribe should expect: boat parts, makes and Stockholm archipelago marinas. Scribe takes
 * at most 100 terms and 1000 characters in all.
 */
export const SCRIBE_KEYTERMS = [
  // Boat parts and work
  "lanterna",
  "toppljus",
  "länspump",
  "impeller",
  "drevbälg",
  "bälgbyte",
  "drev",
  "bogpropeller",
  "propeller",
  "axeltätning",
  "kylvattenpump",
  "termostat",
  "landström",
  "septiktank",
  "anoder",
  "bottenmålning",
  "inombordare",
  "utombordare",
  "sjösättning",
  "upptagning",
  "vinterförvaring",
  "vårservice",
  "höstservice",
  // Makes
  "Volvo Penta",
  "Mercury",
  "Mercruiser",
  "Yamaha",
  "Suzuki",
  "Evinrude",
  "Tohatsu",
  "Yanmar",
  "Cummins",
  "Caterpillar",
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
  "Yamarin",
  "Finnmaster",
  "Aquador",
  "Grandezza",
  "Askeladden",
  "Marex",
  "Quicksilver",
  "Storebro",
  "Coronet",
  "Sealine",
  "Galeon",
  "Najad",
  "Arcona",
  "Hanse",
  "Dufour",
  "Torqeedo",
  // Marinas and places
  "Bullandö",
  "Karlslund",
  "Slagsta",
  "Botkyrka",
  "Saltsjöbaden",
  "Värmdö",
  "Ingarö",
  "Jungfrusund",
  "Stavsnäs",
  "Vaxholm",
  "Nacka",
  "Åkersberga",
  "Gustavsberg",
  "Djurö",
  "Dalarö",
  "Möja",
  "Sandhamn",
  "Ljusterö",
  "Grinda",
  "Utö",
  "Nynäshamn",
  "Lidingö",
  "Kummelnäs",
  "Ekudden",
  "Hemmesta",
  "Österskär",
  "Bosön",
  "Strömma",
];

export interface ElevenLabsSpeechToTextOptions {
  apiKey: string;
  model?: string;
  keyterms?: string[];
  /** Seconds of silence after a likely end of turn before the text is final. */
  silenceSeconds?: number;
  fetch?: typeof globalThis.fetch;
  /** Opens the WebSocket; Node's own unless a test gives another. */
  connect?: TtsConnect;
}

export function scribeUrl(
  token: string,
  options: Pick<ElevenLabsSpeechToTextOptions, "model" | "keyterms" | "silenceSeconds"> = {},
): string {
  const query = new URLSearchParams({
    model_id: options.model ?? SCRIBE_MODEL,
    language_code: "sv",
    audio_format: "pcm_16000",
    commit_strategy: "turn_prediction",
    vad_silence_threshold_secs: String(options.silenceSeconds ?? 0.5),
    token,
  });
  for (const term of options.keyterms ?? SCRIBE_KEYTERMS) query.append("keyterms", term);
  return `${ENDPOINT}?${query.toString()}`;
}

/** Node's own WebSocket client. */
const connectWebSocket: TtsConnect = (url, on) => {
  const socket = new WebSocket(url);
  socket.addEventListener("open", () => {
    on.open();
  });
  socket.addEventListener("message", (event) => {
    on.message(typeof event.data === "string" ? event.data : String(event.data));
  });
  socket.addEventListener("close", () => {
    on.close();
  });
  socket.addEventListener("error", (event) => {
    on.error(event);
  });
  return socket;
};

export function createElevenLabsSpeechToText(options: ElevenLabsSpeechToTextOptions): SpeechToText {
  const fetchFn = options.fetch ?? globalThis.fetch;
  const connect = options.connect ?? connectWebSocket;
  return {
    async *transcripts(audio) {
      const response = await fetchFn(TOKEN_URL, {
        method: "POST",
        headers: { "xi-api-key": options.apiKey },
      });
      if (!response.ok) {
        throw new Error(`ElevenLabs speech to text token failed: ${response.status}`);
      }
      const { token } = (await response.json()) as { token?: unknown };
      if (typeof token !== "string") throw new Error("ElevenLabs gave no speech to text token");

      const queue: Transcript[] = [];
      let done = false;
      let failed: Error | null = null;
      let wake: (() => void) | null = null;
      const notify = () => {
        const w = wake;
        wake = null;
        w?.();
      };
      let opened: () => void = () => undefined;
      const open = new Promise<void>((resolve) => {
        opened = resolve;
      });
      const socket = connect(scribeUrl(token, options), {
        open: () => {
          opened();
        },
        message(raw) {
          let message: { message_type?: unknown; text?: unknown; error?: unknown };
          try {
            message = JSON.parse(raw) as typeof message;
          } catch {
            return;
          }
          const text = typeof message.text === "string" ? message.text.trim() : "";
          if (message.message_type === "partial_transcript" && text) {
            queue.push({ text, final: false });
          } else if (message.message_type === "committed_transcript" && text) {
            queue.push({ text, final: true });
          } else if (typeof message.error === "string") {
            failed = new Error(`ElevenLabs speech to text: ${String(message.message_type)}`);
          }
          notify();
        },
        close() {
          done = true;
          opened();
          notify();
        },
        error() {
          failed ??= new Error("ElevenLabs speech to text connection failed");
          done = true;
          opened();
          notify();
        },
      });

      const sending = (async () => {
        await open;
        for await (const chunk of audio) {
          if (done) break;
          socket.send(
            JSON.stringify({
              message_type: "input_audio_chunk",
              audio_base_64: Buffer.from(chunk).toString("base64"),
              commit: false,
              sample_rate: 16_000,
            }),
          );
        }
        // The call is over: give Scribe a moment for the last words, then close.
        await new Promise((resolve) => setTimeout(resolve, 1000));
        socket.close();
        done = true;
        notify();
      })().catch((error: unknown) => {
        failed ??= error instanceof Error ? error : new Error(String(error));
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
        done = true;
        socket.close();
        void sending;
      }
    },
  };
}

/** From `ELEVENLABS_API_KEY`; null when the key is missing. */
export function elevenLabsSpeechFromEnv(env: NodeJS.ProcessEnv = process.env): SpeechToText | null {
  const apiKey = env.ELEVENLABS_API_KEY;
  return apiKey ? createElevenLabsSpeechToText({ apiKey }) : null;
}
