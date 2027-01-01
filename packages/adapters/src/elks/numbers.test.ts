import { describe, expect, it } from "vitest";
import { pointElksWebsocketNumber } from "./numbers";

function fakeElks(numbers: unknown[], status = 200) {
  const requests: { url: string; method: string; body: string }[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = init?.body;
    requests.push({
      url,
      method: init?.method ?? "GET",
      body: body instanceof URLSearchParams ? body.toString() : "",
    });
    const answer = init?.method === "POST" ? { ok: true } : { data: numbers };
    return Promise.resolve(new Response(JSON.stringify(answer), { status }));
  };
  return { fetch, requests };
}

const options = { username: "u", password: "p", baseUrl: "https://elks.test/" };

describe("the websocket number", () => {
  it("points the one active websocket number at the new address", async () => {
    const elks = fakeElks([
      { id: "n1", number: "+46766851101", active: "yes", capabilities: ["sms", "voice"] },
      { id: "n2", number: "+4600701352", active: "yes", capabilities: ["websocket"] },
      { id: "n3", number: "+4600700000", active: "no", capabilities: ["websocket"] },
    ]);
    const number = await pointElksWebsocketNumber(
      { ...options, fetch: elks.fetch },
      "wss://ny.trycloudflare.com/",
    );
    expect(number).toBe("+4600701352");
    expect(elks.requests).toEqual([
      { url: "https://elks.test/a1/numbers", method: "GET", body: "" },
      {
        url: "https://elks.test/a1/numbers/n2",
        method: "POST",
        body: "websocket_url=wss%3A%2F%2Fny.trycloudflare.com%2F",
      },
    ]);
  });

  it("changes nothing when there is no single websocket number, or 46elks says no", async () => {
    const none = fakeElks([
      { id: "n1", number: "+46766851101", active: "yes", capabilities: ["sms"] },
    ]);
    await expect(
      pointElksWebsocketNumber({ ...options, fetch: none.fetch }, "wss://x/"),
    ).rejects.toThrow("found 0");
    expect(none.requests).toHaveLength(1);
    const refused = fakeElks([], 401);
    await expect(
      pointElksWebsocketNumber({ ...options, fetch: refused.fetch }, "wss://x/"),
    ).rejects.toThrow("46elks answered 401");
  });
});
