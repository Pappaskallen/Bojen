/**
 * Erasing a whole firm from the command line (personuppgiftsbiträdesavtalet § 11), after the
 * firm has had its 30 days to ask for an export (`pnpm db:export-firm`):
 *
 *   pnpm --filter @bojen/worker erase-firm --firma <slug> --bekrafta <slug>
 *
 * The slug is written twice on purpose. Files in storage, every row of the firm, the staff's
 * sign-ins and the firm's data key are removed for good; only the backups keep them, and
 * they are overwritten within 35 days.
 */
import { connect, databaseUrl, eraseFirm, findFirm, firmLeftovers } from "@bojen/db";
import { reportDeps } from "./report-deps";

const USAGE = "pnpm --filter @bojen/worker erase-firm --firma <slug> --bekrafta <slug>";

const flag = (args: string[], name: string) => {
  const at = args.indexOf(name);
  const value = at >= 0 ? args[at + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
};

async function main(args: string[]): Promise<number> {
  const slug = flag(args, "--firma");
  if (!slug || flag(args, "--bekrafta") !== slug) {
    console.error(`${USAGE}\nSkriv firmans adress två gånger för att radera.`);
    return 2;
  }
  const { db, close } = connect(databaseUrl());
  try {
    const firm = await findFirm(db, slug);
    if (!firm) {
      console.error(`Hittar ingen firma med adressen ${slug}.`);
      return 1;
    }
    const { storage } = reportDeps(process.env.NODE_ENV === "production");
    const report = await eraseFirm({ db, storage }, firm.tenantId);
    if (!report) return 1;
    const left = await firmLeftovers(db, firm.tenantId);
    const rows = Object.values(report.rows).reduce((a, b) => a + b, 0);
    console.info(
      `${firm.name} är raderad: ${String(rows)} rader, ${String(report.files)} filer och ${String(report.signIns)} inloggningar.`,
    );
    if (left.length > 0) {
      console.error(`Kvar: ${left.join(", ")}`);
      return 1;
    }
    return 0;
  } finally {
    await close();
  }
}

process.exitCode = await main(process.argv.slice(2));
