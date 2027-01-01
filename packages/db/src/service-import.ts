/**
 * The firm's services and prices from Excel: the template, a filled-in file back to cells,
 * and saving a checked plan in one transaction. A service with the same name (any case) is
 * updated, a new one is added, and nothing is removed, so the same list can be read again.
 */
import { crm } from "@bojen/core/i18n/sv";
import type { Cell } from "@bojen/core/onboarding";
import { serviceTemplate, type ServicePlan } from "@bojen/core/services";
import { and, eq, isNull } from "drizzle-orm";
import readXlsxFile from "read-excel-file/node";
import writeXlsxFile from "write-excel-file/node";
import type { Database } from "./client";
import { serviceType } from "./schema";

const texts = crm.serviceImport;

/** The template, with a bold header and the help sheet. */
export async function serviceTemplateXlsx(): Promise<Buffer> {
  const { data, help } = serviceTemplate();
  const [header = [], ...examples] = data;
  const bold = (value: string) => ({ value, fontWeight: "bold" as const });
  return writeXlsxFile([
    {
      sheet: texts.sheet,
      data: [header.map((title) => bold(String(title))), ...examples],
      columns: header.map((title) => ({ width: Math.max(14, String(title).length + 4) })),
      stickyRowsCount: 1,
    },
    {
      sheet: texts.helpSheet,
      data: help.map((row, i) =>
        i === 2 ? row.map(bold) : row.map((value) => ({ value, wrap: true })),
      ),
      columns: [{ width: 24 }, { width: 8 }, { width: 70 }, { width: 40 }],
    },
  ]).toBuffer();
}

/** The service sheet's cells: the sheet named as in the template, or else the first. */
export async function readServiceFile(input: Buffer): Promise<Cell[][]> {
  const sheets = await readXlsxFile(input);
  const sheet = sheets.find((s) => s.sheet === texts.sheet) ?? sheets[0];
  return (sheet?.data ?? []) as Cell[][];
}

export interface ServiceImportResult {
  created: number;
  updated: number;
}

/** Saves a plan without problems; call it only when `plan.problems` is empty. */
export async function saveServiceImport(
  db: Pick<Database, "transaction">,
  tenantId: string,
  plan: ServicePlan,
): Promise<ServiceImportResult> {
  if (plan.problems.length > 0) throw new Error("the service list has problems");
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: serviceType.id, name: serviceType.name })
      .from(serviceType)
      .where(and(eq(serviceType.tenantId, tenantId), isNull(serviceType.deletedAt)));
    const byName = new Map(existing.map((s) => [s.name.trim().toLowerCase(), s.id]));
    let created = 0;
    let updated = 0;
    for (const s of plan.services) {
      const values = {
        name: s.name,
        priceUnit: s.unit,
        priceOre: s.priceOre,
        minPriceOre: s.minPriceOre,
        defaultDurationMinutes: s.minutes,
        requiredMode: s.requiredMode,
        preparationText: s.preparation,
      };
      const id = byName.get(s.name.trim().toLowerCase());
      if (id) {
        await tx
          .update(serviceType)
          .set({ ...values, updatedAt: new Date() })
          .where(and(eq(serviceType.tenantId, tenantId), eq(serviceType.id, id)));
        updated += 1;
      } else {
        await tx.insert(serviceType).values({ tenantId, ...values });
        created += 1;
      }
    }
    return { created, updated };
  });
}
