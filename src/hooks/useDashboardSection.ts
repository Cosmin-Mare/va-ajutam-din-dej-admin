import { useEffect, useState } from "react";
import { useRouter } from "next/router";

export const DASHBOARD_SECTIONS = ["posts", "projects", "members", "sponsors", "partners"] as const;
export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number];

function parseHash(hash: string): DashboardSection | null {
  const h = hash.replace(/^#/, "");
  if (h === "") return "posts";
  return (DASHBOARD_SECTIONS as readonly string[]).includes(h) ? (h as DashboardSection) : null;
}

/** Which list the dashboard shows. Driven by the URL hash so links like `/#members` keep working. */
export function useDashboardSection(): DashboardSection {
  const router = useRouter();
  const [section, setSection] = useState<DashboardSection>("posts");

  useEffect(() => {
    // Unknown hashes (e.g. the skip link's #main-content) keep the current list.
    const sync = () => {
      const next = parseHash(window.location.hash);
      if (next) setSection(next);
    };
    sync();
    window.addEventListener("hashchange", sync);
    router.events.on("hashChangeComplete", sync);
    router.events.on("routeChangeComplete", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      router.events.off("hashChangeComplete", sync);
      router.events.off("routeChangeComplete", sync);
    };
  }, [router.events]);

  return section;
}
