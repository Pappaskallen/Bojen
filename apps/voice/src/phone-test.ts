/**
 * Real test calls without a server (byggplan step 6.2b, decided with Robert 2026-12-06):
 * 46elks Realtime Voice opens a WebSocket to this computer for each call (through a tunnel),
 * and the agent answers with Azure Speech and Claude as the test firm of the eval suite
 * ("Storm Teknik AB"). Its tools answer from the suite's world, so nothing reaches a
 * database or admin, and no sms goes out. Each call costs about 15 öre a minute at 46elks
 * plus a little Claude.
 *
 *   pnpm --filter @bojen/voice phone-test [scenario] [--port 8095] [--any] [--tunnel]
 *
 * `--tunnel` starts a Cloudflare quick tunnel and points the 46elks websocket number at it, so
 * one command is enough after the computer has restarted.
 * Only 46elks' addresses may connect (`--any` lets anyone, for a local try). The keys come
 * from `.env.local` and are never printed.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import {
  azureSpeechFromEnv,
  createClaudeCallReviewer,
  createClaudeConversation,
  ELKS_REALTIME_ADDRESSES,
  createElksRealtimeCall,
  pointElksWebsocketNumber,
  elevenLabsFromEnv,
  elevenLabsSpeechFromEnv,
  realtimeCallerAddress,
} from "@bojen/adapters";
import {
  normaliseReview,
  reviewText,
  reviewTranscript,
  type CallReviewer,
  type ReviewTurn,
  type SpeechToText,
} from "@bojen/core";
import { WebSocketServer } from "ws";
import { SCENARIOS } from "../evals/scenarios";
import { createEvalWorld } from "../evals/world";
import { handleCall } from "./call";
import { startTunnel } from "./tunnel";

/** Prints what the speech to text hears, partial and final, with seconds since the call began. */
function heard(stt: SpeechToText): SpeechToText {
  return {
    async *transcripts(audio) {
      const start = Date.now();
      for await (const t of stt.transcripts(audio)) {
        const at = ((Date.now() - start) / 1000).toFixed(1);
        console.log(`    [${at} s] ${t.final ? "hörde" : "hör…"}: ${t.text}`);
        yield t;
      }
    },
  };
}

function option(name: string) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

/**
 * Sonnet reads the call afterwards and lists mishearings, misunderstandings and replies that
 * sound read out, each with what to change (Robert's wish, 2026-12-10). The review is printed
 * and kept in `granskning/` (git-ignored), so the fixes can be made between calls.
 */
async function review(
  reviewer: CallReviewer,
  callId: string,
  turns: readonly ReviewTurn[],
  p90: number | null,
) {
  const transcript = reviewTranscript(turns);
  const found = normaliseReview(await reviewer.review(transcript));
  const text = reviewText(found);
  console.info(`[granskning]\n${text}`);
  const dir = fileURLToPath(new URL("../../../granskning/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const day = new Date().toISOString().slice(0, 16).replace(":", "");
  const file = `${dir}${day}-${callId.slice(-6)}.md`;
  writeFileSync(
    file,
    `# Samtal ${day}\n\nSvarstid p90: ${String(p90 ?? "-")} ms\n\n## Granskning\n\n${text}\n\n## Utskrift\n\n${transcript}\n`,
  );
  console.info(`[granskning] Sparad i ${file}`);
}

/** The tunnel, and 46elks pointed at each new address it gets. */
function openTunnel(port: number) {
  const username = process.env.ELKS_API_USERNAME;
  const password = process.env.ELKS_API_PASSWORD;
  if (!username || !password)
    throw new Error("ELKS_API_USERNAME and ELKS_API_PASSWORD must be set for --tunnel");
  startTunnel({
    port,
    log: (line) => console.warn(`[tunnel] ${line}`),
    onAddress: (address) => {
      pointElksWebsocketNumber({ username, password }, address).then(
        (number) => console.info(`[tunnel] ${address}, och 46elks ${number} pekar dit.`),
        (error: unknown) =>
          console.error(
            "[tunnel] 46elks gick inte att peka om:",
            error instanceof Error ? error.message : error,
          ),
      );
    },
  });
}

function main() {
  const envFile = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const speech = azureSpeechFromEnv();
  // ElevenLabs speaks and listens (Scribe) when its key is there (Robert's choice, 2026-12-06).
  const voice = elevenLabsFromEnv();
  const ears = elevenLabsSpeechFromEnv();
  if (!speech) throw new Error("AZURE_SPEECH_KEY must be set in .env.local");
  if (!process.env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY must be set in .env.local");

  const id = process.argv.slice(2).find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
  const scenario = SCENARIOS.find((s) => s.id === (id ?? "ny-varservice"));
  if (!scenario) throw new Error(`No scenario "${id ?? ""}"`);
  const port = Number(option("--port") ?? 8095);
  const anyone = process.argv.includes("--any");
  const model = createClaudeConversation();
  const reviewer = createClaudeCallReviewer();

  const server = createServer((_, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("Bojen testsamtal\n");
  });
  const wss = new WebSocketServer({ server });
  wss.on("connection", (ws, req) => {
    const address = realtimeCallerAddress(req.headers, req.socket.remoteAddress);
    if (!anyone && !ELKS_REALTIME_ADDRESSES.includes(address)) {
      console.warn(`[samtal] Nekad anslutning från ${address}.`);
      ws.close(1008, "not allowed");
      return;
    }
    const call = createElksRealtimeCall({
      send: (text) => ws.send(text),
      close: () => ws.close(),
      onMessage: (listener) => ws.on("message", (data) => listener(String(data))),
      onClose: (listener) => ws.on("close", listener),
    });
    void (async () => {
      const hello = await call.hello;
      console.info(`[samtal] Samtal ${hello.callid} till ${hello.to} (scenario ${scenario.id}).`);
      const world = createEvalWorld(scenario);
      const result = await handleCall({
        tools: world.tools,
        model,
        stt: heard(ears ?? speech.stt),
        tts: voice ?? speech.tts,
        audio: call,
        to: hello.to,
        from: hello.from,
        externalId: hello.callid,
      });
      for (const turn of result?.turns ?? []) {
        console.info(`  Ringaren: ${turn.caller}`);
        console.info(`  Agenten:  ${turn.agent}${turn.interrupted ? " (avbruten)" : ""}`);
      }
      console.info(
        `[samtal] Slut (${call.ended ?? "?"}). Verktyg: ${world.calls.map((c) => c.name).join(", ") || "inga"}.`,
      );
      console.info(
        `[samtal] Svarstid per tur: ${result?.latencies.join(", ") ?? "-"} ms, p90 ${String(result?.p90 ?? "-")} ms.`,
      );
      if (result?.turns.length) await review(reviewer, hello.callid, result.turns, result.p90);
    })().catch((error: unknown) => {
      console.error("[samtal] Fel:", error instanceof Error ? error.message : error);
      ws.close();
    });
  });
  server.listen(port, () => {
    console.info(
      `[samtal] Lyssnar på ws://localhost:${String(port)} som ${scenario.id}, röst ${voice ? "ElevenLabs" : "Azure"}, öron ${ears ? "Scribe" : "Azure"}.`,
    );
    if (process.argv.includes("--tunnel")) openTunnel(port);
  });
}

main();
