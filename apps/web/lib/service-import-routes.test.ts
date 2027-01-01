import { describe, expect, it, vi } from "vitest";
import {
  SERVICE_FILE_MAX_BYTES,
  createServiceImportRoutes,
  type ServiceImportAnswer,
  type ServiceImportDeps,
} from "./service-import-routes";
import type { StaffSession } from "./staff-auth";

const owner: StaffSession = {
  context: { tenantId: "t1", actor: { type: "staff", id: "u1" } },
  role: "owner",
  authUserId: "a1",
  aal: "aal2",
  factorIds: [],
  step: "none",
  accessToken: "token",
};

const HEADER = ["Tjänst", "Prisenhet", "Pris (kr exkl. moms)", "Lägsta pris (kr)", "Tid (minuter)"];
const GOOD = [
  HEADER,
  ["Vårservice", "", 2950, null, 120],
  ["Vinterförvaring utomhus", "per m²", 120, 2500, null],
];

function routes(cells: unknown[][], over: Partial<ServiceImportDeps> = {}) {
  const deps: ServiceImportDeps = {
    session: () => Promise.resolve(owner),
    template: () => Promise.resolve(Buffer.from("xlsx")),
    read: () => Promise.resolve(cells as never),
    save: vi.fn(() => Promise.resolve({ created: 1, updated: 1 })),
    ...over,
  };
  return { deps, r: createServiceImportRoutes(deps) };
}

const upload = (save: boolean, file: Blob | null = new Blob(["x"])) => {
  const form = new FormData();
  if (file) form.set("fil", file, "priser.xlsx");
  if (save) form.set("spara", "1");
  return new Request("https://bojen.test/api/installningar/tjanster", {
    method: "POST",
    body: form,
  });
};

describe("the service import routes", () => {
  it("checks a list without saving it, and saves it when asked", async () => {
    const { deps, r } = routes(GOOD);
    const checked = (await (await r.upload(upload(false))).json()) as ServiceImportAnswer;
    expect(checked.problems).toEqual([]);
    expect(checked.saved).toBeNull();
    expect(checked.services[1]).toEqual({
      row: 3,
      name: "Vinterförvaring utomhus",
      perM2: true,
      kronor: 120,
      minKronor: 2500,
      minutes: 0,
    });
    expect(deps.save).not.toHaveBeenCalled();

    const saved = (await (await r.upload(upload(true))).json()) as ServiceImportAnswer;
    expect(saved.saved).toEqual({ created: 1, updated: 1 });
    expect(deps.save).toHaveBeenCalledWith("t1", expect.objectContaining({ problems: [] }));
  });

  it("saves nothing while a row has a problem", async () => {
    const { deps, r } = routes([...GOOD, ["Bälgbyte", "", 6900, null, null]]);
    const answer = (await (await r.upload(upload(true))).json()) as ServiceImportAnswer;
    expect(answer.problems).toEqual([
      { row: 4, message: "Tid (minuter) krävs för ett jobb, till exempel 120." },
    ]);
    expect(answer.saved).toBeNull();
    expect(deps.save).not.toHaveBeenCalled();
  });

  it("refuses a missing, large or unreadable file", async () => {
    const { r } = routes(GOOD);
    expect((await r.upload(upload(false, null))).status).toBe(400);
    const big = new Blob([new Uint8Array(SERVICE_FILE_MAX_BYTES + 1)]);
    expect((await r.upload(upload(false, big))).status).toBe(413);
    const broken = routes(GOOD, { read: () => Promise.reject(new Error("not a zip")) }).r;
    const response = await broken.upload(upload(false));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ fel: "notExcel" });
  });

  it("is only for the owner and administrators, signed in with both factors", async () => {
    const mechanic = routes(GOOD, {
      session: () => Promise.resolve({ ...owner, role: "mechanic" }),
    }).r;
    expect((await mechanic.upload(upload(true))).status).toBe(403);
    expect((await mechanic.template(upload(false))).status).toBe(403);
    const halfway = routes(GOOD, {
      session: () => Promise.resolve({ ...owner, step: "challenge" }),
    }).r;
    expect((await halfway.upload(upload(true))).status).toBe(401);
    const template = await routes(GOOD).r.template(upload(false));
    expect(template.headers.get("Content-Disposition")).toContain("tjanster-och-priser.xlsx");
  });
});
