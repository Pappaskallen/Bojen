import { describe, expect, it } from "vitest";
import { cloudflaredPath, tunnelAddress } from "./tunnel";

describe("the tunnel", () => {
  it("finds the quick tunnel's address in cloudflared's log", () => {
    expect(
      tunnelAddress(
        "2026-12-26T09:00:01Z INF |  https://designing-conventional-schemes.trycloudflare.com  |",
      ),
    ).toBe("wss://designing-conventional-schemes.trycloudflare.com/");
    expect(tunnelAddress("INF Requesting new quick Tunnel on trycloudflare.com...")).toBeNull();
  });

  it("runs cloudflared from CLOUDFLARED_PATH, else from PATH", () => {
    expect(cloudflaredPath({ CLOUDFLARED_PATH: "C:/cf.exe" })).toBe("C:/cf.exe");
    expect(cloudflaredPath({ LOCALAPPDATA: "C:/finns-inte" })).toBe("cloudflared");
  });
});
