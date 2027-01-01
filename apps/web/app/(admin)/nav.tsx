import Link from "next/link";
import { crm } from "@bojen/core/i18n/sv";
import { yardEnabled } from "../../lib/server";

type Page =
  | "overview"
  | "today"
  | "tasks"
  | "requests"
  | "pipeline"
  | "customers"
  | "places"
  | "campaigns"
  | "security"
  | "services"
  | "integrations"
  | "yard"
  | "sessions";

const LINKS: { page: Page; href: string }[] = [
  { page: "overview", href: "/oversikt" },
  { page: "today", href: "/idag" },
  { page: "tasks", href: "/idag/arenden" },
  { page: "requests", href: "/forfragningar" },
  { page: "pipeline", href: "/pipeline" },
  { page: "customers", href: "/kunder" },
  { page: "places", href: "/marinor" },
  { page: "campaigns", href: "/kampanjer" },
  { page: "security", href: "/sakerhet" },
  { page: "services", href: "/installningar/tjanster" },
  { page: "integrations", href: "/installningar/integrationer" },
  { page: "yard", href: "/varv" },
  { page: "sessions", href: "/varv/pass" },
];

const YARD_PAGES: readonly Page[] = ["yard", "sessions"];

/**
 * The menu on the staff pages; the page you are on is not a link. The yard's pages show only
 * for a firm that has turned the yard module on.
 */
export async function AdminNav({ current }: { current: Page }) {
  const yard = await yardEnabled();
  const links = LINKS.filter((l) => yard || l.page === current || !YARD_PAGES.includes(l.page));
  return (
    <nav className="admin-nav" aria-label={crm.nav.label}>
      {links.map(({ page, href }) =>
        page === current ? (
          <span key={page} aria-current="page">
            {crm.nav[page]}
          </span>
        ) : (
          <Link key={page} href={href}>
            {crm.nav[page]}
          </Link>
        ),
      )}
    </nav>
  );
}
