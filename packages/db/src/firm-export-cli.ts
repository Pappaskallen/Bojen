/**
 * The export of a whole firm from the command line (personuppgiftsbiträdesavtalet § 11):
 *
 *   pnpm db:export-firm --firma <slug> [fil.json]
 *
 * The file holds the firm's customers, boats, jobs and reports, without codes or access
 * information. It contains personal data: send it to the firm encrypted and delete it after.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { connect } from "./client";
import { databaseUrl } from "./config";
import { exportFirm } from "./firm-export";
import { findFirm } from "./public-booking";

const USAGE = "pnpm db:export-firm --firma <slug> [fil.json]";

/** A path as the user typed it: pnpm runs the script in packages/db, not where it was started. */
const here = (file: string) => resolve(process.env.INIT_CWD ?? process.cwd(), file);

async function main(args: string[]): Promise<number> {
  const firmAt = args.indexOf("--firma");
  const slug = firmAt >= 0 ? args[firmAt + 1] : undefined;
  if (!slug || slug.startsWith("--")) {
    console.error(USAGE);
    return 2;
  }
  const file = here(
    args.find((a, i) => !a.startsWith("--") && i !== firmAt + 1) ?? `export-${slug}.json`,
  );
  const { db, close } = connect(databaseUrl());
  try {
    const firm = await findFirm(db, slug);
    if (!firm) {
      console.error(`Hittar ingen firma med adressen ${slug}.`);
      return 1;
    }
    const data = await exportFirm(db, firm.tenantId, new Date());
    if (!data) return 1;
    await writeFile(file, JSON.stringify(data, null, 2), { mode: 0o600 });
    console.info(
      `${firm.name}: ${String(data.customers.length)} kunder exporterade till ${file}. Filen innehåller personuppgifter: skicka den krypterad och radera den sedan.`,
    );
    return 0;
  } finally {
    await close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = await main(process.argv.slice(2));
}
