/**
 * A call's audio over 46elks Realtime Voice (decided with Robert 2026-12-06, in place of
 * LiveKit for the test calls): 46elks opens a WebSocket to the voice app for each call to the
 * firm's WebSocket number and sends JSON messages. The caller's audio comes as base64 in
 * `{"t":"audio"}`; the agent's speech goes back the same way. Both ways are 16-bit mono PCM
 * at 16 kHz (`pcm_16000`), which is what Azure Speech takes and gives.
 *
 * Barge-in sends `{"t":"interrupt"}`, which empties what 46elks has not played yet. Hanging
 * up sends `{"t":"bye"}`: 46elks plays what is left, hangs up and answers with its own bye.
 */
import type { CallAudio } from "@bojen/core";

export const REALTIME_FORMAT = "pcm_16000";

/**
 * Where 46elks connects from: the addresses in their Realtime Voice guide, and 85.24.146.136,
 * which the first real test call came from (2026-12-06). No one else may.
 */
export const ELKS_REALTIME_ADDRESSES: readonly string[] = [
  "176.10.154.199",
  "85.24.146.132",
  "85.24.146.136",
  "185.39.146.243",
  "2001:9b0:2:902::199",
];

/** Who connected: the tunnel's header when it came through Cloudflare, else the socket. */
export function realtimeCallerAddress(
  headers: Record<string, string | string[] | undefined>,
  remote = "",
): string {
  const forwarded = headers["cf-connecting-ip"];
  const address = (Array.isArray(forwarded) ? forwarded[0] : forwarded) ?? remote;
  return address.replace(/^::ffff:/, "");
}

/** The little of a WebSocket the adapter needs, so that tests can give a fake one. */
export interface RealtimeSocket {
  send(text: string): void;
  close(): void;
  onMessage(listener: (text: string) => void): void;
  onClose(listener: () => void): void;
}

/** The first message of a call. */
export interface RealtimeHello {
  callid: string;
  from: string | null;
  to: string;
}

export interface ElksRealtimeCall extends CallAudio {
  /** Resolves with the call's numbers when 46elks has said hello. */
  hello: Promise<RealtimeHello>;
  /** Why the call ended, when it has: 46elks' `bye` reason, or "closed". */
  readonly ended: string | null;
}

/** The agent's speech is sent in pieces of 100 ms (16 kHz, 16 bit: 3 200 bytes). */
const FRAME_BYTES = 640 * 5;

export function createElksRealtimeCall(socket: RealtimeSocket): ElksRealtimeCall {
  const frames: Uint8Array[] = [];
  let wake: (() => void) | null = null;
  let ended: string | null = null;
  let sending = false;
  let saidBye: (() => void) | null = null;

  const notify = () => {
    wake?.();
    wake = null;
  };
  const send = (message: Record<string, unknown>) => {
    if (ended === null) socket.send(JSON.stringify(message));
  };
  const startSending = () => {
    if (sending) return;
    sending = true;
    send({ t: "sending", format: REALTIME_FORMAT });
  };
  const finish = (reason: string) => {
    if (ended !== null) return;
    ended = reason;
    notify();
    saidBye?.();
  };

  let greet: (hello: RealtimeHello) => void = () => undefined;
  let refuse: (error: Error) => void = () => undefined;
  const hello = new Promise<RealtimeHello>((resolve, reject) => {
    greet = resolve;
    refuse = reject;
  });
  // A call that never says hello is not left hanging.
  hello.catch(() => undefined);

  socket.onMessage((text) => {
    let message: {
      t?: unknown;
      data?: unknown;
      callid?: unknown;
      from?: unknown;
      to?: unknown;
      reason?: unknown;
    };
    try {
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    switch (message.t) {
      case "hello":
        send({ t: "listening", format: REALTIME_FORMAT });
        startSending();
        greet({
          callid: typeof message.callid === "string" ? message.callid : "",
          from: typeof message.from === "string" && message.from ? message.from : null,
          to: typeof message.to === "string" ? message.to : "",
        });
        break;
      case "audio":
        if (typeof message.data === "string") {
          frames.push(new Uint8Array(Buffer.from(message.data, "base64")));
          notify();
        }
        break;
      case "bye":
        finish(typeof message.reason === "string" ? message.reason : "bye");
        socket.close();
        break;
      default:
        break;
    }
  });
  socket.onClose(() => {
    refuse(new Error("the call closed before hello"));
    finish("closed");
  });

  async function* incoming() {
    while (true) {
      const next = frames.shift();
      if (next) {
        yield next;
        continue;
      }
      if (ended !== null) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }

  return {
    hello,
    get ended() {
      return ended;
    },
    incoming: incoming(),
    async play(audio, signal) {
      // Barge-in: what 46elks has buffered is dropped at once, also after the sentence was
      // sent, and the next sentence starts a new `sending`.
      signal?.addEventListener(
        "abort",
        () => {
          if (!sending) return;
          send({ t: "interrupt" });
          sending = false;
        },
        { once: true },
      );
      let pending = new Uint8Array(0);
      for await (const chunk of audio) {
        if (signal?.aborted || ended !== null) return;
        startSending();
        const joined = new Uint8Array(pending.length + chunk.length);
        joined.set(pending);
        joined.set(chunk, pending.length);
        let at = 0;
        for (; at + FRAME_BYTES <= joined.length; at += FRAME_BYTES) {
          send({
            t: "audio",
            data: Buffer.from(joined.subarray(at, at + FRAME_BYTES)).toString("base64"),
          });
        }
        pending = joined.slice(at);
      }
      if (pending.length > 0 && !signal?.aborted) {
        startSending();
        send({ t: "audio", data: Buffer.from(pending).toString("base64") });
      }
    },
    async hangUp() {
      if (ended !== null) return;
      const answered = new Promise<void>((resolve) => {
        saidBye = resolve;
      });
      send({ t: "bye" });
      // 46elks plays what is left first; a call that does not answer is closed after a while.
      await Promise.race([answered, new Promise((resolve) => setTimeout(resolve, 30_000))]);
      if (ended === null) {
        finish("timeout");
        socket.close();
      }
    },
  };
}
