/**
 * One call from first line to hang-up (byggplan step 6.2): the caller's audio goes through
 * speech to text, each final sentence to the agent, and the agent's answer back through
 * text to speech, sentence by sentence as the model writes it. When the caller starts
 * talking the agent stops at once (barge-in). The time from the caller's last word to the
 * first sound of the answer is measured for every turn (spec 8.5: p90 under 1.2 s).
 */
import {
  p90,
  spokenText,
  splitSentences,
  type CallAudio,
  type SpeechToText,
  type TextToSpeech,
} from "@bojen/core";
import type { CallAgent } from "./agent";

export interface CallLog {
  /** Milliseconds from the final transcript to the first audio of the answer, per turn. */
  latencies: number[];
  turns: { caller: string; agent: string; interrupted: boolean }[];
}

/**
 * The caller talks over the agent when the interim text has at least two words and has come
 * twice. A single word on its own is often noise or the agent's own voice heard back: Scribe
 * can make up a word such as "Karlslund." from line noise. A real one-word answer ("Nej")
 * still stops the agent when it becomes final, about half a second later.
 */
const BARGE_IN_WORDS = 2;
const BARGE_IN_INTERIMS = 2;

export async function runCall(input: {
  audio: CallAudio;
  stt: SpeechToText;
  tts: TextToSpeech;
  agent: CallAgent;
  firstLine: string;
  now?: () => number;
}): Promise<CallLog & { p90: number | null }> {
  const now = input.now ?? (() => performance.now());
  const log: CallLog = { latencies: [], turns: [] };
  type Turn = { controller: AbortController; done: Promise<void> };
  let current: Turn | null = null;
  let hungUp = false;
  const hangUp = async () => {
    if (hungUp) return;
    hungUp = true;
    await input.audio.hangUp();
  };

  /**
   * Starts making one sentence's sound at once, with its figures as words, so that the next
   * sentence is ready while the one before is heard (no pause between short sentences).
   */
  function prepare(text: string, signal: AbortSignal) {
    const chunks: Uint8Array[] = [];
    let done = false;
    let failed: unknown = null;
    let wake: (() => void) | null = null;
    const notify = () => {
      const w = wake;
      wake = null;
      w?.();
    };
    void (async () => {
      try {
        for await (const chunk of input.tts.synthesize(spokenText(text), signal)) {
          chunks.push(chunk);
          notify();
        }
      } catch (error) {
        failed = error;
      } finally {
        done = true;
        notify();
      }
    })();
    return async function* sound() {
      while (true) {
        const next = chunks.shift();
        if (next) {
          yield next;
          continue;
        }
        if (failed && !signal.aborted) throw failed;
        if (done) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    };
  }

  /** Plays one prepared sentence; notes when its first sound came, for the turn's latency. */
  async function say(
    sound: () => AsyncIterable<Uint8Array>,
    signal: AbortSignal,
    onFirstSound?: () => void,
  ) {
    async function* played() {
      let first = true;
      for await (const chunk of sound()) {
        if (first) {
          first = false;
          onFirstSound?.();
        }
        yield chunk;
      }
    }
    await input.audio.play(played(), signal);
  }

  function startTurn(caller: string): Turn {
    const controller = new AbortController();
    const signal = controller.signal;
    const heard = now();
    let measured = false;
    const firstSound = () => {
      if (measured) return;
      measured = true;
      log.latencies.push(Math.round(now() - heard));
    };
    // Sentences are spoken one after another while the model is still writing.
    let buffer = "";
    let speaking = Promise.resolve();
    let streamed = false;
    let askedForMore = false;
    let started = false;
    let rest: string[] = [];
    const voice = (text: string) => {
      const sound = prepare(text, signal);
      speaking = speaking.then(() => (signal.aborted ? undefined : say(sound, signal, firstSound)));
    };
    // The first sentence is spoken at once; the rest of the answer is voiced as one piece,
    // so it flows like speech instead of sentences read out one by one.
    const speak = (sentence: string) => {
      // The model sometimes asks "Något mer?" twice in one answer; say it once.
      if (/^något mer\b/i.test(sentence)) {
        if (askedForMore) return;
        askedForMore = true;
      }
      if (started) {
        rest.push(sentence);
        return;
      }
      started = true;
      voice(sentence);
    };
    const flush = () => {
      if (rest.length) voice(rest.join(" "));
      rest = [];
    };
    const done = (async () => {
      let answer = "";
      try {
        answer = await input.agent.reply(caller, {
          signal,
          onText: (delta) => {
            streamed = true;
            buffer += delta;
            const { sentences, rest } = splitSentences(buffer);
            buffer = rest;
            sentences.forEach(speak);
          },
        });
        if (!signal.aborted) {
          if (streamed && buffer.trim()) speak(buffer.trim());
          // A turn that was not streamed (a fallback line) is spoken whole.
          if (!streamed && answer) speak(answer);
          buffer = "";
          flush();
        }
        await speaking;
      } finally {
        log.turns.push({ caller, agent: answer, interrupted: signal.aborted });
      }
    })();
    return { controller, done };
  }

  const opening = new AbortController().signal;
  await say(prepare(input.firstLine, opening), opening);

  let interims = 0;
  for await (const t of input.stt.transcripts(input.audio.incoming)) {
    const words = t.text.trim();
    if (!t.final) {
      if (!words) continue;
      interims++;
      // The caller talks over the answer: stop speaking and thinking at once.
      const talking = interims >= BARGE_IN_INTERIMS && words.split(/\s+/).length >= BARGE_IN_WORDS;
      if (current && talking) current.controller.abort();
      continue;
    }
    interims = 0;
    if (!words) continue;
    if (current) {
      current.controller.abort();
      await current.done.catch(() => undefined);
    }
    const turn = startTurn(words);
    current = turn;
    // The next words are read while this turn is spoken; the call ends with the agent.
    void turn.done.then(async () => {
      if (input.agent.ended) await hangUp();
    });
  }
  const last: Turn | null = current;
  if (last) await last.done.catch(() => undefined);
  if (input.agent.ended) await hangUp();
  return { ...log, p90: p90(log.latencies) };
}
