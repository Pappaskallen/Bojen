/**
 * The firm's services and prices from Excel: only the owner and administrators.
 *
 *   GET  /api/installningar/tjanster/mall   → the template as .xlsx
 *   POST /api/installningar/tjanster        → form with `fil` (and `spara=1` to save)
 *
 * The answer is JSON: every service the file holds, every row to fix, and what was saved.
 * Nothing is saved while a single row has a problem.
 */
import type { Cell } from "@bojen/core/onboarding";
import { parseServiceSheet, type ServicePlan } from "@bojen/core/services";
import type { StaffSession } from "./staff-auth";

export interface ServiceImportDeps {
  session: (request: Request) => Promise<StaffSession | null>;
  template: () => Promise<Buffer>;
  read: (file: Buffer) => Promise<Cell[][]>;
  save: (tenantId: string, plan: ServicePlan) => Promise<{ created: number; updated: number }>;
}

export const SERVICE_FILE_MAX_BYTES = 2_000_000;

export interface ServiceImportAnswer {
  services: {
    row: number;
    name: string;
    perM2: boolean;
    kronor: number | null;
    minKronor: number | null;
    minutes: number;
  }[];
  problems: { row: number; message: string }[];
  saved: { created: number; updated: number } | null;
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const kronor = (ore: number | null) => (ore === null ? null : ore / 100);

export function createServiceImportRoutes(deps: ServiceImportDeps) {
  async function owner(request: Request) {
    const session = await deps.session(request);
    if (session?.step !== "none") return new Response(null, { status: 401 });
    if (session.role === "mechanic") return new Response(null, { status: 403 });
    return session;
  }

  return {
    async template(request: Request): Promise<Response> {
      const session = await owner(request);
      if (session instanceof Response) return session;
      const file = await deps.template();
      return new Response(new Uint8Array(file), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="tjanster-och-priser.xlsx"',
          "Cache-Control": "no-store",
        },
      });
    },

    async upload(request: Request): Promise<Response> {
      const session = await owner(request);
      if (session instanceof Response) return session;
      const form = await request.formData().catch(() => null);
      const file = form?.get("fil");
      if (!(file instanceof File) || file.size === 0) return json({ fel: "noFile" }, 400);
      if (file.size > SERVICE_FILE_MAX_BYTES) return json({ fel: "tooBig" }, 413);
      let cells: Cell[][];
      try {
        cells = await deps.read(Buffer.from(await file.arrayBuffer()));
      } catch {
        return json({ fel: "notExcel" }, 400);
      }
      const plan = parseServiceSheet(cells);
      const answer: ServiceImportAnswer = {
        services: plan.services.map((s) => ({
          row: s.row,
          name: s.name,
          perM2: s.unit === "per_m2",
          kronor: kronor(s.priceOre),
          minKronor: kronor(s.minPriceOre),
          minutes: s.minutes,
        })),
        problems: plan.problems,
        saved: null,
      };
      if (form?.get("spara") !== "1" || plan.problems.length > 0) return json(answer);
      answer.saved = await deps.save(session.context.tenantId, plan);
      return json(answer);
    },
  };
}
