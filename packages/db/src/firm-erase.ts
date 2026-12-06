/**
 * Erasing a whole firm when the contract has ended (personuppgiftsbiträdesavtalet § 11): the
 * files in storage, every row with the firm's `tenant_id`, the staff's sign-ins and last the
 * firm itself, so its data key (and with it every code) is gone. Bojen runs it with
 * `pnpm --filter @bojen/worker erase-firm` after the 30 days for an export.
 *
 * The tables are found from the database, not from a list, so a new table cannot be
 * forgotten. Foreign keys decide the order: a table that is still referenced is tried again
 * after the others, until nothing is left.
 */
import type { ObjectStorage } from "@bojen/core";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Database } from "./client";
import { appUser, attachment, call, tenant } from "./schema";

export interface FirmEraseDeps {
  db: Pick<Database, "select" | "delete" | "execute" | "transaction">;
  storage: ObjectStorage;
}

export interface FirmEraseReport {
  files: number;
  rows: Record<string, number>;
  signIns: number;
}

/** The tables in `public` with a `tenant_id`, except the firm itself. */
async function tenantTables(db: Pick<Database, "execute">): Promise<string[]> {
  const rows = (await db.execute(sql`
    select c.table_name as name
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'tenant_id'
       and t.table_type = 'BASE TABLE'
     order by c.table_name`)) as unknown as { name: string }[];
  return rows.map((r) => r.name);
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Erases the firm; null when there is no such firm. Files go first, then the rows in one transaction. */
export async function eraseFirm(
  deps: FirmEraseDeps,
  tenantId: string,
): Promise<FirmEraseReport | null> {
  const { db } = deps;
  const [firm] = await db.select({ id: tenant.id }).from(tenant).where(eq(tenant.id, tenantId));
  if (!firm) return null;

  const files = await db
    .select({ key: attachment.storageKey })
    .from(attachment)
    .where(eq(attachment.tenantId, tenantId));
  const audio = await db
    .select({ key: call.audioKey })
    .from(call)
    .where(and(eq(call.tenantId, tenantId), isNotNull(call.audioKey)));
  const keys = [...files.map((f) => f.key), ...audio.flatMap((a) => (a.key ? [a.key] : []))];
  if (keys.length > 0) await deps.storage.delete(keys);

  return db.transaction(async (tx) => {
    const staff = await tx
      .select({ authUserId: appUser.authUserId })
      .from(appUser)
      .where(and(eq(appUser.tenantId, tenantId), isNotNull(appUser.authUserId)));
    const authIds = staff.flatMap((s) => (s.authUserId ? [s.authUserId] : []));

    const rows: Record<string, number> = {};
    let left = await tenantTables(tx);
    while (left.length > 0) {
      const blocked: string[] = [];
      for (const table of left) {
        try {
          const deleted = await tx.transaction(async (sp) => {
            const result = (await sp.execute(
              sql`delete from ${sql.raw(quoted(table))} where tenant_id = ${tenantId} returning 1`,
            )) as unknown as unknown[];
            return result.length;
          });
          if (deleted > 0) rows[table] = deleted;
        } catch {
          blocked.push(table);
        }
      }
      if (blocked.length === left.length) {
        throw new Error(`could not erase the firm: ${blocked.join(", ")} still referenced`);
      }
      left = blocked;
    }

    await tx.delete(tenant).where(eq(tenant.id, tenantId));
    let signIns = 0;
    if (authIds.length > 0) {
      // The staff's Supabase sign-ins; their sessions and factors go with them.
      const gone = (await tx.execute(
        sql`delete from auth.users where id in (${sql.join(
          authIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )}) returning 1`,
      )) as unknown as unknown[];
      signIns = gone.length;
    }
    return { files: keys.length, rows, signIns };
  });
}

/** Whether the firm still has anything at all, for the test and the command's last check. */
export async function firmLeftovers(
  db: Pick<Database, "execute" | "select">,
  tenantId: string,
): Promise<string[]> {
  const left: string[] = [];
  for (const table of await tenantTables(db)) {
    const rows = (await db.execute(
      sql`select 1 from ${sql.raw(quoted(table))} where tenant_id = ${tenantId} limit 1`,
    )) as unknown as unknown[];
    if (rows.length > 0) left.push(table);
  }
  const [still] = await db.select({ id: tenant.id }).from(tenant).where(eq(tenant.id, tenantId));
  if (still) left.push("tenant");
  return left;
}
