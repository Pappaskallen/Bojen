import { describe, expect, it } from "vitest";
import {
  ELKS_REALTIME_ADDRESSES,
  createElksRealtimeCall,
  realtimeCallerAddress,
  type RealtimeSocket,
} from "./realtime";

function fakeSocket() {
  const sent: Record<string, unknown>[] = [];
  let message: (text: string) => void = () => undefined;
  let close: () => void = () => undefined;
  let closed = false;
  const socket: RealtimeSocket = {
    send: (text) => sent.push(JSON.parse(text) as Record<string, unknown>),
    close: () => {
      if (closed) return;
      closed = true;
      close();
    },
    onMessage: (listener) => {
      message = listener;
    },
    onClose: (listener) => {
      close = listener;
    },
  };
  return {
    socket,
    sent,
    get closed() {
      return closed;
    },
    receive: (value: Record<string, unknown>) => message(JSON.stringify(value)),
  };
}

async function* chunks(...parts: Uint8Array[]) {
  for (const part of parts) yield part;
}

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");

describe("a call over 46elks Realtime Voice", () => {
  it("answers hello with the audio formats and gives the numbers", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: "+46701234567", to: "+46766851101" });
    await expect(call.hello).resolves.toEqual({
      callid: "c1",
      from: "+46701234567",
      to: "+46766851101",
    });
    expect(s.sent).toEqual([
      { t: "listening", format: "pcm_16000" },
      { t: "sending", format: "pcm_16000" },
    ]);
  });

  it("gives a hidden number as null", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: "", to: "+46766851101" });
    expect((await call.hello).from).toBeNull();
  });

  it("hands on the caller's audio and ends with the call", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: "+46701234567", to: "+46766851101" });
    s.receive({ t: "audio", data: b64([1, 2]) });
    s.receive({ t: "sync" });
    s.receive({ t: "audio", data: b64([3]) });
    setTimeout(() => s.receive({ t: "bye", reason: "hangup" }), 5);
    const heard: number[][] = [];
    for await (const frame of call.incoming) heard.push([...frame]);
    expect(heard).toEqual([[1, 2], [3]]);
    expect(call.ended).toBe("hangup");
    expect(s.closed).toBe(true);
  });

  it("ends the caller's audio when the socket closes", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    setTimeout(() => s.socket.close(), 5);
    const heard: Uint8Array[] = [];
    for await (const frame of call.incoming) heard.push(frame);
    expect(heard).toEqual([]);
    expect(call.ended).toBe("closed");
    await expect(call.hello).rejects.toThrow();
  });

  it("sends speech in 100 ms pieces, the rest last", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: null, to: "+46766851101" });
    await call.play(chunks(new Uint8Array(3000), new Uint8Array(3500)));
    const audio = s.sent.filter((m) => m.t === "audio");
    expect(audio.map((m) => Buffer.from(m.data as string, "base64").length)).toEqual([
      3200, 3200, 100,
    ]);
  });

  it("drops what 46elks has buffered when the caller talks over it", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: null, to: "+46766851101" });
    const turn = new AbortController();
    await call.play(chunks(new Uint8Array(3200)), turn.signal);
    turn.abort();
    await call.play(chunks(new Uint8Array(3200)));
    expect(s.sent.map((m) => m.t)).toEqual([
      "listening",
      "sending",
      "audio",
      "interrupt",
      "sending",
      "audio",
    ]);
  });

  it("stops sending a sentence once the turn is aborted", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: null, to: "+46766851101" });
    const turn = new AbortController();
    async function* speech() {
      yield new Uint8Array(3200);
      turn.abort();
      yield new Uint8Array(3200);
    }
    await call.play(speech(), turn.signal);
    expect(s.sent.filter((m) => m.t === "audio")).toHaveLength(1);
  });

  it("hangs up with bye and waits for 46elks' bye", async () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    s.receive({ t: "hello", callid: "c1", from: null, to: "+46766851101" });
    const hangingUp = call.hangUp();
    expect(s.sent.at(-1)).toEqual({ t: "bye" });
    s.receive({ t: "bye", reason: "done" });
    await hangingUp;
    expect(call.ended).toBe("done");
    expect(s.closed).toBe(true);
    // Nothing more is sent after the call has ended.
    await call.play(chunks(new Uint8Array(3200)));
    expect(s.sent.at(-1)).toEqual({ t: "bye" });
  });

  it("ignores messages it does not know", () => {
    const s = fakeSocket();
    const call = createElksRealtimeCall(s.socket);
    expect(() => s.receive({ t: "unknown" })).not.toThrow();
    expect(call.ended).toBeNull();
    expect(s.sent).toEqual([]);
  });
});

describe("who may connect", () => {
  it("reads the address behind the tunnel", () => {
    expect(realtimeCallerAddress({ "cf-connecting-ip": "176.10.154.199" }, "::1")).toBe(
      "176.10.154.199",
    );
    expect(realtimeCallerAddress({}, "::ffff:85.24.146.132")).toBe("85.24.146.132");
    expect(ELKS_REALTIME_ADDRESSES).not.toContain(realtimeCallerAddress({}, "::1"));
  });
});
