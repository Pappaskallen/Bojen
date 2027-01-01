import { crm } from "@bojen/core/i18n/sv";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The result of the last form, from `?ok=` or `?fel=`. */
export function YardNotice({ query }: { query: Record<string, string | string[] | undefined> }) {
  const t = crm.yard;
  const fel = one(query.fel);
  const ok = one(query.ok);
  if (fel)
    return (
      <p className="error" role="alert">
        {t.errors[fel] ?? t.errors.failed}
      </p>
    );
  if (!ok) return null;
  const [kind, a = "0", b = "0"] = ok.split(":");
  const text =
    kind === "copied"
      ? t.copied(Number(a))
      : kind === "billed"
        ? t.order.approved(Number(a), Number(b))
        : t.saved;
  return (
    <p className="notice" role="status">
      {text}
    </p>
  );
}

export const queryValue = one;
