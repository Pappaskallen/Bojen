import { ElksError } from "./elks";

export interface ElksNumbersOptions {
  username: string;
  password: string;
  /** `https://api.46elks.com`; tests point it at a fake. */
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
}

interface ElksNumber {
  id: string;
  number: string;
  active?: string;
  capabilities?: string[];
  websocket_url?: string;
}

/**
 * Points the account's websocket number (the one the test calls are connected to) at a new
 * address. A quick tunnel gets a new address each time it starts, so the phone test calls this
 * on every start (Robert could not call after the computer restarted, 2026-12-26).
 * Returns the number that now points there.
 */
export async function pointElksWebsocketNumber(
  options: ElksNumbersOptions,
  url: string,
): Promise<string> {
  const send = options.fetch ?? globalThis.fetch;
  const base = `${(options.baseUrl ?? "https://api.46elks.com").replace(/\/+$/, "")}/a1/numbers`;
  const headers = {
    authorization: `Basic ${Buffer.from(`${options.username}:${options.password}`).toString("base64")}`,
  };

  const listed = await send(base, { headers });
  if (!listed.ok) throw new ElksError(listed.status, await listed.text());
  const { data = [] } = (await listed.json()) as { data?: ElksNumber[] };
  const sockets = data.filter((n) => n.active === "yes" && n.capabilities?.includes("websocket"));
  const target = sockets[0];
  if (!target || sockets.length > 1)
    throw new Error(
      `Expected one active websocket number at 46elks, found ${String(sockets.length)}`,
    );

  const updated = await send(`${base}/${target.id}`, {
    method: "POST",
    headers,
    body: new URLSearchParams({ websocket_url: url }),
  });
  if (!updated.ok) throw new ElksError(updated.status, await updated.text());
  return target.number;
}
