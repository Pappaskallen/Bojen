/**
 * Swedish text to speech with ElevenLabs (decided with Robert 2026-12-06, after test calls with
 * Azure sounded too much like a computer): the voice "Olivia" on Eleven v4 Turbo, streamed over
 * the Text to Dialogue WebSocket. Measured from Sweden, the first audio came after about 175 ms
 * with a new connection per sentence. Each sentence gets its own connection, so barge-in just
 * closes it. The audio is raw 16-bit mono PCM at 16 kHz, as the telephony side takes it.
 *
 * The key goes in the first message, never in the URL, and is never logged.
 */
import { forSpeech, type TextToSpeech } from "@bojen/core";

/**
 * "Olivia – Bright, Youthful and Engaging", Stockholm accent. Robert first chose Lisa from
 * samples, found her a little bothered-sounding in a call and found Olivia "betydligt bättre".
 */
export const ELEVENLABS_VOICE = "cLAH1kXlkAivJHxCW601";
export const ELEVENLABS_MODEL = "eleven_v4_turbo";
/**
 * How Olivia should sound, as a v4 audio tag before each sentence; the tag is not read aloud.
 * A mood tag made her sound like an advert; Robert chose no mood and a slightly faster pace
 * from samples (2026-12-09). The tag shortens speech by about 7 %.
 */
export const ELEVENLABS_TONE = "[speaking slightly faster]";
const ENDPOINT = "wss://api.elevenlabs.io/v1/text-to-dialogue/stream-input";

/** The little of a WebSocket the adapter needs, so that tests can give a fake one. */
export interface TtsSocket {
  send(text: string): void;
  close(): void;
}

export type TtsConnect = (
  url: string,
  on: {
    open(): void;
    message(text: string): void;
    close(): void;
    error(error: unknown): void;
  },
) => TtsSocket;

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

export interface ElevenLabsTextToSpeechOptions {
  apiKey: string;
  voiceId?: string;
  model?: string;
  /** An audio tag before each sentence, or "" for none; `ELEVENLABS_TONE` by default. */
  tone?: string;
  /** Opens the WebSocket; Node's own unless a test gives another. */
  connect?: TtsConnect;
}

export function elevenLabsUrl(model = ELEVENLABS_MODEL): string {
  const query = new URLSearchParams({
    model_id: model,
    output_format: "pcm_16000",
    language_code: "sv",
  });
  return `${ENDPOINT}?${query.toString()}`;
}

export function createElevenLabsTextToSpeech(options: ElevenLabsTextToSpeechOptions): TextToSpeech {
  const connect = options.connect ?? connectWebSocket;
  const voice = options.voiceId ?? ELEVENLABS_VOICE;
  const tone = options.tone ?? ELEVENLABS_TONE;
  return {
    async *synthesize(text, signal) {
      if (signal?.aborted || !text.trim()) return;
      const chunks: Uint8Array[] = [];
      let done = false;
      let failed: Error | null = null;
      let wake: (() => void) | null = null;
      const notify = () => {
        const w = wake;
        wake = null;
        w?.();
      };
      const finish = () => {
        done = true;
        notify();
      };
      const socket = connect(elevenLabsUrl(options.model), {
        open() {
          socket.send(JSON.stringify({ voices: [voice], xi_api_key: options.apiKey }));
          socket.send(
            JSON.stringify({
              inputs: [
                {
                  text: tone ? `${tone} ${forSpeech(text)}` : forSpeech(text),
                  voice_id: voice,
                  new_turn: true,
                },
              ],
              close_socket: true,
            }),
          );
        },
        message(raw) {
          let message: { audio?: unknown; is_final?: unknown; message?: unknown; error?: unknown };
          try {
            message = JSON.parse(raw) as typeof message;
          } catch {
            return;
          }
          if (typeof message.audio === "string" && message.audio) {
            chunks.push(new Uint8Array(Buffer.from(message.audio, "base64")));
            notify();
          }
          if (typeof message.error === "string") {
            failed = new Error(
              `ElevenLabs text to speech failed: ${message.error}${typeof message.message === "string" ? ` (${message.message})` : ""}`,
            );
            finish();
          }
          if (message.is_final === true) finish();
        },
        close: finish,
        error(error) {
          failed ??= new Error(`ElevenLabs text to speech did not connect: ${String(error)}`);
          finish();
        },
      });
      const stop = () => {
        socket.close();
        finish();
      };
      signal?.addEventListener("abort", stop, { once: true });
      try {
        while (true) {
          const next = chunks.shift();
          if (next) {
            if (signal?.aborted) return;
            yield next;
            continue;
          }
          if (done) break;
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
        if (failed && !signal?.aborted) throw failed;
      } finally {
        signal?.removeEventListener("abort", stop);
        socket.close();
      }
    },
  };
}

/** From `ELEVENLABS_API_KEY` (and optionally `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL`). */
export function elevenLabsFromEnv(env: NodeJS.ProcessEnv = process.env): TextToSpeech | null {
  const apiKey = env.ELEVENLABS_API_KEY;
  if (!apiKey) return null;
  return createElevenLabsTextToSpeech({
    apiKey,
    ...(env.ELEVENLABS_VOICE_ID ? { voiceId: env.ELEVENLABS_VOICE_ID } : {}),
    ...(env.ELEVENLABS_MODEL ? { model: env.ELEVENLABS_MODEL } : {}),
    ...(env.ELEVENLABS_TONE ? { tone: env.ELEVENLABS_TONE } : {}),
  });
}
