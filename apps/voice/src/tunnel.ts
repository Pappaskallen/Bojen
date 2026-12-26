/**
 * A Cloudflare quick tunnel to the phone test, so 46elks can reach this computer. The tunnel
 * gets a new address each time it starts; `onAddress` hears it (and 46elks is pointed there).
 * If the tunnel stops, it is started again after a few seconds.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The quick tunnel's address in a line of cloudflared's log, as a websocket address. */
export function tunnelAddress(line: string): string | null {
  const found = /https:\/\/([a-z0-9-]+\.trycloudflare\.com)/.exec(line);
  return found ? `wss://${found[1]}/` : null;
}

/** cloudflared: CLOUDFLARED_PATH, the per-user install on Windows, or the one on PATH. */
export function cloudflaredPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.CLOUDFLARED_PATH) return env.CLOUDFLARED_PATH;
  const local =
    env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs", "cloudflared", "cloudflared.exe");
  return local && existsSync(local) ? local : "cloudflared";
}

const RESTART_MS = 5000;

export function startTunnel(input: {
  port: number;
  onAddress: (address: string) => void;
  log: (line: string) => void;
}): { stop: () => void } {
  let child: ChildProcess | null = null;
  let stopped = false;
  const start = () => {
    let announced = false;
    const proc = spawn(
      cloudflaredPath(),
      ["tunnel", "--no-autoupdate", "--url", `http://localhost:${String(input.port)}`],
      { stdio: ["ignore", "ignore", "pipe"], windowsHide: true },
    );
    child = proc;
    proc.stderr?.setEncoding("utf8");
    proc.stderr?.on("data", (chunk: string) => {
      const address = announced ? null : tunnelAddress(chunk);
      if (address) {
        announced = true;
        input.onAddress(address);
      }
    });
    proc.on("error", (error) => input.log(`Tunneln gick inte att starta: ${error.message}`));
    proc.on("exit", (code) => {
      if (stopped) return;
      input.log(`Tunneln stängdes (${String(code)}); startar igen.`);
      setTimeout(start, RESTART_MS);
    });
  };
  start();
  const stop = () => {
    stopped = true;
    child?.kill();
  };
  process.once("exit", stop);
  return { stop };
}
