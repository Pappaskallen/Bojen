import { describe, expect, it } from "vitest";
import {
  ELEVENLABS_TONE,
  ELEVENLABS_VOICE,
  createElevenLabsTextToSpeech,
  elevenLabsFromEnv,
  elevenLabsUrl,
  type TtsConnect,
} from "./elevenlabs";

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");

/** A fake ElevenLabs that answers with the given messages once the text has come. */
function fakeServer(replies: Record<string, unknown>[]) {
  const sent: Record<string, unknown>[] = [];
  const urls: string[] = [];
  let closed = 0;
  const connect: TtsConnect = (url, on) => {
    urls.push(url);
    let open = true;
    setTimeout(() => {
      on.open();
    }, 1);
    return {
      send(text) {
        const message = JSON.parse(text) as Record<string, unknown>;
        sent.push(message);
        if (message.inputs) {
          for (const [i, reply] of replies.entries()) {
            setTimeout(() => {
              if (open) on.message(JSON.stringify(reply));
            }, 2 + i);
          }
        }
      },
      close() {
        if (!open) return;
        open = false;
        closed++;
        on.close();
      },
    };
  };
  return {
    connect,
    sent,
    urls,
    get closed() {
      return closed;
    },
  };
}

async function collect(audio: AsyncIterable<Uint8Array>) {
  const out: number[][] = [];
  for await (const chunk of audio) out.push([...chunk]);
  return out;
}

describe("ElevenLabs text to speech", () => {
  it("says Christian and Caterpillar the Swedish way", async () => {
    const server = fakeServer([{ is_final: true }]);
    const tts = createElevenLabsTextToSpeech({ apiKey: "k", connect: server.connect, tone: "" });
    await collect(tts.synthesize("Christian kan Caterpillar."));
    expect(server.sent[1]).toMatchObject({ inputs: [{ text: "Kristian kan Katerpillar." }] });
  });
  it("sends the key and voice first, then the sentence, and gives the audio", async () => {
    const server = fakeServer([{ audio: b64([1, 2]) }, { audio: b64([3]) }, { is_final: true }]);
    const tts = createElevenLabsTextToSpeech({ apiKey: "k", connect: server.connect });
    expect(await collect(tts.synthesize("Hej Pelle."))).toEqual([[1, 2], [3]]);
    expect(server.sent).toEqual([
      { voices: [ELEVENLABS_VOICE], xi_api_key: "k" },
      {
        inputs: [
          {
            text: `${ELEVENLABS_TONE} Hej Pelle.`,
            voice_id: ELEVENLABS_VOICE,
            new_turn: true,
          },
        ],
        close_socket: true,
      },
    ]);
    // The key is never in the address.
    expect(server.urls[0]).toBe(elevenLabsUrl());
    expect(server.urls[0]).not.toContain("k&");
    expect(server.urls[0]).toContain("model_id=eleven_v4_turbo");
    expect(server.urls[0]).toContain("output_format=pcm_16000");
    expect(server.closed).toBe(1);
  });

  it("stops at once when the caller talks over it", async () => {
    const server = fakeServer([{ audio: b64([1]) }, { audio: b64([2]) }, { is_final: true }]);
    const tts = createElevenLabsTextToSpeech({ apiKey: "k", connect: server.connect });
    const turn = new AbortController();
    const heard: number[][] = [];
    for await (const chunk of tts.synthesize("Hej.", turn.signal)) {
      heard.push([...chunk]);
      turn.abort();
    }
    expect(heard).toEqual([[1]]);
    expect(server.closed).toBe(1);
  });

  it("reports an error from ElevenLabs", async () => {
    const server = fakeServer([{ error: "quota_exceeded", message: "No credits", code: 1008 }]);
    const tts = createElevenLabsTextToSpeech({ apiKey: "k", connect: server.connect });
    await expect(collect(tts.synthesize("Hej."))).rejects.toThrow(/quota_exceeded/);
  });

  it("says nothing for empty text or an aborted turn", async () => {
    const server = fakeServer([]);
    const tts = createElevenLabsTextToSpeech({ apiKey: "k", connect: server.connect });
    expect(await collect(tts.synthesize("  "))).toEqual([]);
    expect(await collect(tts.synthesize("Hej.", AbortSignal.abort()))).toEqual([]);
    expect(server.urls).toEqual([]);
  });

  it("is built from the environment only with a key", () => {
    expect(elevenLabsFromEnv({})).toBeNull();
    expect(elevenLabsFromEnv({ ELEVENLABS_API_KEY: "k" })).not.toBeNull();
  });
});
