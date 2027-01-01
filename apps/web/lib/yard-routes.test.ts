import { describe, expect, it, vi } from "vitest";
import type { StaffSession } from "./staff-auth";
import { createYardRoutes, type YardDeps } from "./yard-routes";

const TENANT = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const BOAT = "33333333-3333-4333-8333-333333333333";
const ROW = "44444444-4444-4444-8444-444444444444";
const JOB = "55555555-5555-4555-8555-555555555555";
const SESSION = "66666666-6666-4666-8666-666666666666";
const NOW = new Date("2026-10-05T09:00:00Z");

const staff = (role: StaffSession["role"]): StaffSession =>
  ({
    step: "none",
    role,
    authUserId: "auth",
    context: { tenantId: TENANT, actor: { type: "staff", id: STAFF } },
  }) as StaffSession;

function setUp(role: StaffSession["role"] | null = "mechanic", enabled = true) {
  const deps: YardDeps = {
    session: () => Promise.resolve(role ? staff(role) : null),
    now: () => NOW,
    enabled: () => Promise.resolve(enabled),
    enable: vi.fn(() => Promise.resolve()),
    createArea: vi.fn(() => Promise.resolve("area")),
    createRow: vi.fn(() => Promise.resolve("row")),
    copyLastSeason: vi.fn(() => Promise.resolve(2)),
    placeBoat: vi.fn(() => Promise.resolve()),
    startSession: vi.fn(() => Promise.resolve(SESSION)),
    closeSession: vi.fn(() => Promise.resolve()),
    basis: vi.fn(() =>
      Promise.resolve([
        { kind: "labour" as const, description: "Arbete", quantity: 2, unitPriceOre: 95_000 },
      ]),
    ),
    bill: vi.fn(() => Promise.resolve({ lines: 1, parts: 0 })),
  };
  return { deps, routes: createYardRoutes(deps) };
}

const post = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return new Request("https://bojen.site/api/varv/x", { method: "POST", body: form });
};
const location = (r: Response) => new URL(r.headers.get("Location") ?? "", "https://bojen.site");

describe("the yard's forms", () => {
  it("lets any staff store a boat, and goes back with the season", async () => {
    const { deps, routes } = setUp("mechanic");
    const r = await routes.place(
      post({ sasong: "2026/27", bat: BOAT, lage: "stored", rad: ROW, plats: "2" }),
    );
    expect(r.status).toBe(303);
    // Relative, so the browser stays on the host it used.
    expect(r.headers.get("Location")).toMatch(/^\/varv\?/);
    expect(location(r).pathname).toBe("/varv");
    expect(location(r).searchParams.get("sasong")).toBe("2026/27");
    expect(location(r).searchParams.get("ok")).toBe("saved");
    expect(deps.placeBoat).toHaveBeenCalledWith(TENANT, {
      boatId: BOAT,
      season: "2026/27",
      state: "stored",
      rowId: ROW,
      position: 2,
      staffId: STAFF,
    });
  });

  it("shows the reason when a move is refused", async () => {
    const { deps, routes } = setUp("mechanic");
    vi.mocked(deps.placeBoat).mockRejectedValueOnce(
      Object.assign(new Error("x"), { code: "spot_taken" }),
    );
    const r = await routes.place(
      post({ sasong: "2026/27", bat: BOAT, lage: "stored", rad: ROW, plats: "1" }),
    );
    expect(location(r).searchParams.get("fel")).toBe("spot_taken");
  });

  it("keeps the map's layout and the invoice basis to the owner and administrators", async () => {
    const { deps, routes } = setUp("mechanic");
    expect((await routes.area(post({ typ: "hall", namn: "Hall 1" }))).status).toBe(403);
    expect((await routes.bill(post({ jobb: JOB }))).status).toBe(403);
    expect((await routes.enable(post({}))).status).toBe(403);
    expect(deps.createArea).not.toHaveBeenCalled();
    expect(deps.bill).not.toHaveBeenCalled();
  });

  it("refuses everything until the module is on, except turning it on", async () => {
    const { deps, routes } = setUp("owner", false);
    expect(
      (await routes.place(post({ sasong: "2026/27", bat: BOAT, lage: "launched" }))).status,
    ).toBe(403);
    expect((await routes.enable(post({}))).status).toBe(303);
    expect(deps.enable).toHaveBeenCalledWith(TENANT);
  });

  it("needs a signed-in person", async () => {
    const { routes } = setUp(null);
    expect((await routes.start(post({ jobb: JOB }))).status).toBe(401);
  });

  it("closes one's own session with the text and the parts as typed", async () => {
    const { deps, routes } = setUp("mechanic");
    const r = await routes.close(
      post({ pass: SESSION, utfort: "Bytt impeller", delar: "21951346; Impeller; 1" }),
    );
    expect(location(r).pathname).toBe("/varv/pass");
    expect(deps.closeSession).toHaveBeenCalledWith(TENANT, {
      sessionId: SESSION,
      staffId: STAFF,
      doneText: "Bytt impeller",
      materials: [{ articleNumber: "21951346", name: "Impeller", quantity: 1 }],
      now: NOW,
    });
    const bad = await routes.close(post({ pass: SESSION, utfort: "Bytt", delar: "bara text" }));
    expect(location(bad).searchParams.get("fel")).toBe("material");
  });

  it("bills what the sessions propose, never prices from the form", async () => {
    const { deps, routes } = setUp("owner");
    const r = await routes.bill(post({ jobb: JOB, pris: "1" }));
    expect(location(r).pathname).toBe(`/varv/order/${JOB}`);
    expect(location(r).searchParams.get("ok")).toBe("billed:1:0");
    expect(deps.bill).toHaveBeenCalledWith(TENANT, {
      jobId: JOB,
      lines: [{ kind: "labour", description: "Arbete", quantity: 2, unitPriceOre: 95_000 }],
      now: NOW,
    });
  });
});
