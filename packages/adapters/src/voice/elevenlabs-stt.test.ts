import { describe, expect, it } from "vitest";
import type { TtsConnect } from "./elevenlabs";
import {
  SCRIBE_KEYTERMS,
  createElevenLabsSpeechToText,
  elevenLabsSpeechFromEnv,
  scribeUrl,
} from "./elevenlabs-stt";

const tokenFetch = (status = 200) => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetch = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify({ token: "one-time" }), { status }));
  }) as typeof globalThis.fetch;
  return { fetch, calls };
};

/** A fake Scribe that answers each audio chunk with the next of the given messages. */
function fakeScribe(replies: Record<string, unknown>[]) {
  const sent: Record<string, unknown>[] = [];
  const urls: string[] = [];
  let closed = 0;
  const connect: TtsConnect = (url, on) => {
    urls.push(url);
    let open = true;
    let next = 0;
    setTimeout(() => {
      on.open();
    }, 1);
    return {
      send(text) {
        sent.push(JSON.parse(text) as Record<string, unknown>);
        const reply = replies[next++];
        if (reply && open) on.message(JSON.stringify(reply));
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

async function* chunks(...parts: number[][]) {
  for (const part of parts) {
    await new Promise((resolve) => setTimeout(resolve, 2));
    yield new Uint8Array(part);
  }
}

describe("ElevenLabs speech to text (Scribe)", () => {
  it("buys a token with the key, streams the audio and gives partial and final text", async () => {
    const token = tokenFetch();
    const scribe = fakeScribe([
      { message_type: "session_started", session_id: "s" },
      { message_type: "partial_transcript", text: "Hej, jag har en lanterna" },
      { message_type: "committed_transcript", text: "Hej, jag har en lanterna som är trasig." },
    ]);
    const stt = createElevenLabsSpeechToText({
      apiKey: "key",
      fetch: token.fetch,
      connect: scribe.connect,
    });
    const out = [];
    for await (const t of stt.transcripts(chunks([1, 2], [3, 4], [5, 6]))) out.push(t);
    expect(out).toEqual([
      { text: "Hej, jag har en lanterna", final: false },
      { text: "Hej, jag har en lanterna som är trasig.", final: true },
    ]);
    expect(token.calls[0]?.url).toBe(
      "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe",
    );
    expect(token.calls[0]?.init?.headers).toEqual({ "xi-api-key": "key" });
    // The key never reaches the socket; the one-time token does.
    expect(scribe.urls[0]).not.toContain("key=key");
    expect(scribe.urls[0]).toContain("token=one-time");
    expect(scribe.sent[0]).toEqual({
      message_type: "input_audio_chunk",
      audio_base_64: Buffer.from([1, 2]).toString("base64"),
      commit: false,
      sample_rate: 16_000,
    });
    expect(scribe.closed).toBe(1);
  });

  it("asks for Swedish, turn prediction and the boat words", () => {
    const url = new URL(scribeUrl("t"));
    expect(url.searchParams.get("model_id")).toBe("scribe_v3_live");
    expect(url.searchParams.get("language_code")).toBe("sv");
    expect(url.searchParams.get("audio_format")).toBe("pcm_16000");
    expect(url.searchParams.get("commit_strategy")).toBe("turn_prediction");
    expect(url.searchParams.getAll("keyterms")).toEqual(SCRIBE_KEYTERMS);
  });

  it("keeps the word list within Scribe's limits", () => {
    expect(SCRIBE_KEYTERMS.length).toBeLessThanOrEqual(100);
    expect(SCRIBE_KEYTERMS.join("").length).toBeLessThanOrEqual(1000);
    expect(new Set(SCRIBE_KEYTERMS).size).toBe(SCRIBE_KEYTERMS.length);
    expect(SCRIBE_KEYTERMS).toEqual(
      expect.arrayContaining(["lanterna", "Karlslund", "Volvo Penta"]),
    );
  });

  it("fails on an error from Scribe or a refused token", async () => {
    const scribe = fakeScribe([{ message_type: "auth_error", error: "bad" }]);
    const stt = createElevenLabsSpeechToText({
      apiKey: "key",
      fetch: tokenFetch().fetch,
      connect: scribe.connect,
    });
    await expect(async () => {
      for await (const _ of stt.transcripts(chunks([1], [2]))) void _;
    }).rejects.toThrow("auth_error");
    const refused = createElevenLabsSpeechToText({ apiKey: "key", fetch: tokenFetch(401).fetch });
    await expect(async () => {
      for await (const _ of refused.transcripts(chunks([1]))) void _;
    }).rejects.toThrow("401");
  });

  it("is made from ELEVENLABS_API_KEY", () => {
    expect(elevenLabsSpeechFromEnv({})).toBeNull();
    expect(elevenLabsSpeechFromEnv({ ELEVENLABS_API_KEY: "k" })).not.toBeNull();
  });
});
