/**
 * The yard module's forms (varvsmodulen). Plain HTML forms that post here and are sent back
 * to the page with `?ok=` or `?fel=`, so they work on a phone in a hall with a poor signal
 * and without any script.
 *
 *   POST /api/varv/sla-pa        turn the module on (owner, admin)
 *   POST /api/varv/yta           add a dock, hall or yard (owner, admin)
 *   POST /api/varv/rad           add a row (owner, admin)
 *   POST /api/varv/kopiera       copy last season's hall rows (owner, admin)
 *   POST /api/varv/placera       store, move out or launch a boat (all staff)
 *   POST /api/varv/pass/starta   start one's own work session (all staff)
 *   POST /api/varv/pass/avsluta  close one's own session, with text and parts (all staff)
 *   POST /api/varv/underlag      put a job's proposed basis on its invoice basis (owner, admin)
 */
import {
  parseMaterials,
  previousSeason,
  type BasisLine,
  type PlacementState,
  type SessionMaterial,
  type YardAreaType,
} from "@bojen/core/yard";
import type { StaffSession } from "./staff-auth";

export interface YardDeps {
  session: (request: Request) => Promise<StaffSession | null>;
  now: () => Date;
  enabled: (tenantId: string) => Promise<boolean>;
  enable: (tenantId: string) => Promise<void>;
  createArea: (tenantId: string, input: { type: YardAreaType; name: string }) => Promise<string>;
  createRow: (
    tenantId: string,
    input: { areaId: string; name: string; spots: number; season: string },
  ) => Promise<string>;
  copyLastSeason: (tenantId: string, from: string, to: string) => Promise<number>;
  placeBoat: (
    tenantId: string,
    input: {
      boatId: string;
      season: string;
      state: PlacementState;
      rowId?: string | null;
      position?: number | null;
      staffId?: string | null;
    },
  ) => Promise<void>;
  startSession: (
    tenantId: string,
    input: { jobId: string; staffId: string; now: Date },
  ) => Promise<string>;
  closeSession: (
    tenantId: string,
    input: {
      sessionId: string;
      staffId: string;
      doneText: string;
      materials: SessionMaterial[];
      now: Date;
    },
  ) => Promise<void>;
  basis: (tenantId: string, jobId: string) => Promise<BasisLine[]>;
  bill: (
    tenantId: string,
    input: { jobId: string; lines: BasisLine[]; now: Date },
  ) => Promise<{ lines: number; parts: number }>;
}

const SEASON = /^\d{4}\/\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AREA_TYPES: readonly string[] = ["dock", "hall", "yard"];
const STATES: readonly string[] = ["stored", "moved_out", "launched"];

/** The error codes a page can show; anything else is shown as "failed". */
const isCoded = (e: unknown): e is { code: string } =>
  typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string";

export function createYardRoutes(deps: YardDeps) {
  /**
   * Back to the page, with a relative address: behind Next.js and proxies `request.url` may
   * name another host than the browser used, and there the sign-in cookie is missing.
   */
  const back = (_request: Request, path: string, params: Record<string, string>) => {
    const query = new URLSearchParams(params).toString();
    return new Response(null, {
      status: 303,
      headers: { Location: query ? `${path}?${query}` : path, "Cache-Control": "no-store" },
    });
  };

  /** The signed-in person, and the form, once the yard module is on (or being turned on). */
  async function guard(request: Request, opts: { owner: boolean; turningOn?: boolean }) {
    const session = await deps.session(request);
    if (session?.step !== "none") return new Response(null, { status: 401 });
    if (opts.owner && session.role === "mechanic") return new Response(null, { status: 403 });
    if (!opts.turningOn && !(await deps.enabled(session.context.tenantId)))
      return new Response(null, { status: 403 });
    const form = await request.formData().catch(() => null);
    if (!form) return new Response(null, { status: 400 });
    return { session, form, tenantId: session.context.tenantId };
  }

  const text = (form: FormData, key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v.trim() : "";
  };
  const id = (form: FormData, key: string) => {
    const v = text(form, key);
    return UUID.test(v) ? v : null;
  };
  const season = (form: FormData) => {
    const v = text(form, "sasong");
    return SEASON.test(v) ? v : null;
  };
  const int = (form: FormData, key: string) => {
    const v = Number(text(form, key));
    return Number.isInteger(v) ? v : null;
  };

  /** Runs the change and goes back with its result, or with the error's code. */
  async function run(
    request: Request,
    path: string,
    keep: Record<string, string>,
    change: () => Promise<string>,
  ) {
    try {
      return back(request, path, { ...keep, ok: await change() });
    } catch (e) {
      return back(request, path, { ...keep, fel: isCoded(e) ? e.code : "failed" });
    }
  }

  return {
    async enable(request: Request) {
      const g = await guard(request, { owner: true, turningOn: true });
      if (g instanceof Response) return g;
      await deps.enable(g.tenantId);
      return back(request, "/varv", {});
    },

    async area(request: Request) {
      const g = await guard(request, { owner: true });
      if (g instanceof Response) return g;
      const type = text(g.form, "typ");
      const name = text(g.form, "namn");
      const s = season(g.form) ?? "";
      if (!AREA_TYPES.includes(type) || !name)
        return back(request, "/varv", { sasong: s, fel: "failed" });
      return run(request, "/varv", { sasong: s }, async () => {
        await deps.createArea(g.tenantId, { type: type as YardAreaType, name });
        return "saved";
      });
    },

    async row(request: Request) {
      const g = await guard(request, { owner: true });
      if (g instanceof Response) return g;
      const s = season(g.form);
      const areaId = id(g.form, "yta");
      const spots = int(g.form, "platser");
      const name = text(g.form, "namn");
      if (!s || !areaId || spots === null || !name)
        return back(request, "/varv", { sasong: s ?? "", fel: "failed" });
      return run(request, "/varv", { sasong: s }, async () => {
        await deps.createRow(g.tenantId, { areaId, name, spots, season: s });
        return "saved";
      });
    },

    async copy(request: Request) {
      const g = await guard(request, { owner: true });
      if (g instanceof Response) return g;
      const s = season(g.form);
      if (!s) return back(request, "/varv", { fel: "failed" });
      return run(request, "/varv", { sasong: s }, async () => {
        const n = await deps.copyLastSeason(g.tenantId, previousSeason(s), s);
        return `copied:${String(n)}`;
      });
    },

    async place(request: Request) {
      const g = await guard(request, { owner: false });
      if (g instanceof Response) return g;
      const s = season(g.form);
      const boatId = id(g.form, "bat");
      const state = text(g.form, "lage");
      if (!s || !boatId || !STATES.includes(state))
        return back(request, "/varv", { sasong: s ?? "", fel: "failed" });
      return run(request, "/varv", { sasong: s }, async () => {
        await deps.placeBoat(g.tenantId, {
          boatId,
          season: s,
          state: state as PlacementState,
          rowId: state === "stored" ? id(g.form, "rad") : null,
          position: state === "stored" ? int(g.form, "plats") : null,
          staffId: g.session.context.actor.id,
        });
        return "saved";
      });
    },

    async start(request: Request) {
      const g = await guard(request, { owner: false });
      if (g instanceof Response) return g;
      const jobId = id(g.form, "jobb");
      if (!jobId) return back(request, "/varv/pass", { fel: "unknown_job" });
      return run(request, "/varv/pass", {}, async () => {
        await deps.startSession(g.tenantId, {
          jobId,
          staffId: g.session.context.actor.id,
          now: deps.now(),
        });
        return "saved";
      });
    },

    async close(request: Request) {
      const g = await guard(request, { owner: false });
      if (g instanceof Response) return g;
      const sessionId = id(g.form, "pass");
      if (!sessionId) return back(request, "/varv/pass", { fel: "unknown_session" });
      const materials = parseMaterials(text(g.form, "delar"));
      if (materials === null) return back(request, "/varv/pass", { fel: "material" });
      return run(request, "/varv/pass", {}, async () => {
        await deps.closeSession(g.tenantId, {
          sessionId,
          staffId: g.session.context.actor.id,
          doneText: text(g.form, "utfort"),
          materials,
          now: deps.now(),
        });
        return "saved";
      });
    },

    /**
     * Approves what the job's sessions propose, as the page showed it: the proposal is made
     * again here rather than read from the form, so nobody can post a price of their own.
     */
    async bill(request: Request) {
      const g = await guard(request, { owner: true });
      if (g instanceof Response) return g;
      const jobId = id(g.form, "jobb");
      if (!jobId) return back(request, "/varv/pass", { fel: "unknown_job" });
      const path = `/varv/order/${jobId}`;
      return run(request, path, {}, async () => {
        const lines = await deps.basis(g.tenantId, jobId);
        const done = await deps.bill(g.tenantId, { jobId, lines, now: deps.now() });
        return `billed:${String(done.lines)}:${String(done.parts)}`;
      });
    },
  };
}
