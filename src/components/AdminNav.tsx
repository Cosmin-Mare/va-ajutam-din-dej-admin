import Link from "next/link";
import { useRouter } from "next/router";
import Icon, { type IconName } from "./Icon";
import { useDashboardSection } from "@/hooks/useDashboardSection";
import styles from "./AdminNav.module.css";

export type NavId = "posts" | "projects" | "members" | "sponsors" | "partners" | "facebook" | "newsletter" | "form230";

type NavItem = { id: NavId; label: string; href: string; icon: IconName };

const CONTENT_ITEMS: NavItem[] = [
  { id: "posts", label: "Noutăți", href: "/#posts", icon: "news" },
  { id: "projects", label: "Proiecte", href: "/#projects", icon: "projects" },
  { id: "members", label: "Membri", href: "/#members", icon: "members" },
  { id: "sponsors", label: "Sponsori", href: "/#sponsors", icon: "sponsors" },
  { id: "partners", label: "Parteneri", href: "/#partners", icon: "partners" },
];

const TOOL_ITEMS: NavItem[] = [
  { id: "facebook", label: "Import Facebook", href: "/facebook", icon: "facebook" },
  { id: "newsletter", label: "Newsletter", href: "/newsletter", icon: "mail" },
  { id: "form230", label: "Formular 230", href: "/form230", icon: "form" },
];

function routeActiveId(pathname: string, role?: string): NavId {
  if (pathname.startsWith("/facebook")) return "facebook";
  if (pathname.startsWith("/newsletter")) return "newsletter";
  if (pathname.startsWith("/form230")) return "form230";
  if (pathname.startsWith("/project")) return "projects";
  if (pathname.startsWith("/member")) return "members";
  if (pathname.startsWith("/sponsor-partner")) return role === "partner" ? "partners" : "sponsors";
  return "posts";
}

type Props = {
  /** Overrides the route-derived active item (e.g. a sponsor edited as partner). */
  active?: NavId;
  onNavigate?: () => void;
};

export default function AdminNav({ active, onNavigate }: Props) {
  const router = useRouter();
  const section = useDashboardSection();
  const roleQ = router.query.role;
  const role = Array.isArray(roleQ) ? roleQ[0] : roleQ;
  const current: NavId =
    active ?? (router.pathname === "/" ? section : routeActiveId(router.pathname, role));

  const renderGroup = (label: string, items: NavItem[]) => (
    <div className={styles.group}>
      <p className={styles.groupLabel}>{label}</p>
      <ul className={styles.list}>
        {items.map((item) => {
          const on = current === item.id;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className={`${styles.link} ${on ? styles.active : ""}`}
                aria-current={on ? "page" : undefined}
                onClick={onNavigate}
                scroll={item.href.startsWith("/#") ? false : undefined}
              >
                <Icon name={item.icon} size={19} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <nav className={styles.nav} aria-label="Administrare">
      {renderGroup("Conținut site", CONTENT_ITEMS)}
      {renderGroup("Instrumente", TOOL_ITEMS)}
    </nav>
  );
}
