import type { Transcript } from "@bojen/core";
import { describe, expect, it } from "vitest";
import {
  azureSpeechFromEnv,
  createAzureSpeechToText,
  createAzureTextToSpeech,
  ssml,
  type Recognizer,
} from "./azure";

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
}

async function* chunks(...parts: number[][]) {
  for (const p of parts) {
    await Promise.resolve();
    yield new Uint8Array(p);
  }
}

describe("Azure text to speech", () => {
  it("posts the sentence as SSML with the key and streams the audio back", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const tts = createAzureTextToSpeech({
      key: "k",
      region: "swedencentral",
      fetch: (url, init) => {
        calls.push({ url: String(url), init: init ?? {} });
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new Uint8Array([1, 2]));
            c.enqueue(new Uint8Array([3]));
            c.close();
          },
        });
        return Promise.resolve(new Response(body, { status: 200 }));
      },
    });
    const audio = await collect(tts.synthesize("Hej & välkommen <3"));
    expect(audio.map((a) => [...a])).toEqual([[1, 2], [3]]);
    expect(calls[0]?.url).toBe(
      "https://swedencentral.tts.speech.microsoft.com/cognitiveservices/v1",
    );
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers["Ocp-Apim-Subscription-Key"]).toBe("k");
    expect(headers["X-Microsoft-OutputFormat"]).toBe("raw-16khz-16bit-mono-pcm");
    expect(calls[0]?.init.body).toContain(
      '<voice name="sv-SE-Harper:MAI-Voice-2.1-Flash"><mstts:express-as style="customer_call_center"><prosody rate="+30%">Hej &amp; välkommen &lt;3</prosody></mstts:express-as></voice>',
    );
  });

  it("says nothing more once barge-in aborts it, and reports a refused key", async () => {
    const stopped = new AbortController();
    stopped.abort();
    const silent = createAzureTextToSpeech({
      key: "k",
      region: "r",
      fetch: () => Promise.reject(new DOMException("aborted", "AbortError")),
    });
    expect(await collect(silent.synthesize("Hej", stopped.signal))).toEqual([]);

    const refused = createAzureTextToSpeech({
      key: "wrong",
      region: "r",
      fetch: () => Promise.resolve(new Response("no", { status: 401 })),
    });
    await expect(collect(refused.synthesize("Hej"))).rejects.toThrow(/401/);
  });

  it("talks at another pace, or the voice's own", () => {
    expect(ssml("Hej", "v", null, "+10%")).toContain(
      '<voice name="v"><prosody rate="+10%">Hej</prosody></voice>',
    );
    expect(ssml("Hej", "v")).toContain('<voice name="v">Hej</voice>');
  });

  it("speaks another voice without a style unless one is given", () => {
    expect(ssml("Hej", "sv-SE-MattiasNeural")).toContain(
      '<voice name="sv-SE-MattiasNeural">Hej</voice>',
    );
    expect(ssml("Hej", "sv-SE-Harper:MAI-Voice-2.1", "agent")).toContain(
      '<mstts:express-as style="agent">Hej</mstts:express-as>',
    );
  });

  it("escapes every XML character and takes another voice", () => {
    expect(ssml(`"a" 'b'`, "sv-SE-MattiasNeural")).toContain(
      '<voice name="sv-SE-MattiasNeural">&quot;a&quot; &apos;b&apos;</voice>',
    );
  });
});

describe("Azure speech to text", () => {
  it("gives partial and final transcripts in order and stops the recogniser", async () => {
    let stopped = false;
    let bytes = 0;
    const recognizer = (): Recognizer => ({
      async start(audio, emit) {
        for await (const chunk of audio) bytes += chunk.length;
        emit({ text: "jag vill", final: false });
        emit({ text: "Jag vill boka vårservice.", final: true });
      },
      stop() {
        stopped = true;
        return Promise.resolve();
      },
    });
    const stt = createAzureSpeechToText({ key: "k", region: "r", recognizer });
    const heard: Transcript[] = await collect(stt.transcripts(chunks([1, 2], [3])));
    expect(heard).toEqual([
      { text: "jag vill", final: false },
      { text: "Jag vill boka vårservice.", final: true },
    ]);
    expect(bytes).toBe(3);
    expect(stopped).toBe(true);
  });

  it("passes on a recogniser that fails", async () => {
    const stt = createAzureSpeechToText({
      key: "k",
      region: "r",
      recognizer: () => ({
        start: () => Promise.reject(new Error("Azure speech to text did not start: 401")),
        stop: () => Promise.resolve(),
      }),
    });
    await expect(collect(stt.transcripts(chunks()))).rejects.toThrow(/401/);
  });

  it("is built from the environment only with a key", () => {
    expect(azureSpeechFromEnv({})).toBeNull();
    expect(azureSpeechFromEnv({ AZURE_SPEECH_KEY: "k" })).not.toBeNull();
  });
});
