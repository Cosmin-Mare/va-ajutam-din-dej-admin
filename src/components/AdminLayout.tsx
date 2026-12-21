import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import AdminNav, { type NavId } from "./AdminNav";
import Icon from "./Icon";
import styles from "./AdminLayout.module.css";

type AdminLayoutProps = {
  children: React.ReactNode;
  /** Browser tab title. */
  title?: string;
  /** Overrides which sidebar item is highlighted. */
  activeNav?: NavId;
  /** Extra space at the bottom for pages with a sticky action bar. */
  bottomBar?: boolean;
};

const DESKTOP_MQ = "(min-width: 64rem)";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function AdminLayout({ children, title, activeNav, bottomBar }: AdminLayoutProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktop, setDesktop] = useState(true);
  const sidebarRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useIsoLayoutEffect(() => {
    const mq = window.matchMedia(DESKTOP_MQ);
    const sync = () => {
      setDesktop(mq.matches);
      if (mq.matches) setMenuOpen(false);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const close = () => setMenuOpen(false);
    router.events.on("routeChangeStart", close);
    router.events.on("hashChangeStart", close);
    return () => {
      router.events.off("routeChangeStart", close);
      router.events.off("hashChangeStart", close);
    };
  }, [router.events]);

  // Must run before the focus effect below: an inert sidebar can't take focus.
  useEffect(() => {
    const el = sidebarRef.current;
    if (el) el.inert = !desktop && !menuOpen;
  }, [desktop, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    sidebarRef.current?.querySelector<HTMLElement>("a")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const docTitle = title ? `${title} · Admin Vă Ajutăm din Dej` : "Admin Vă Ajutăm din Dej";

  return (
    <div className={styles.shell}>
      <Head>
        <title>{docTitle}</title>
      </Head>
      <a href="#main-content" className={styles.skipLink}>
        Sari la conținut
      </a>

      <header className={styles.mobileBar}>
        <button
          ref={toggleRef}
          type="button"
          className={styles.menuBtn}
          aria-expanded={menuOpen}
          aria-controls="admin-sidebar"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <Icon name={menuOpen ? "close" : "menu"} size={22} />
          <span className={styles.srOnly}>{menuOpen ? "Închide meniul" : "Deschide meniul"}</span>
        </button>
        <Link href="/#posts" className={styles.mobileBrand}>
          Vă Ajutăm din Dej
        </Link>
      </header>

      {menuOpen ? (
        <div className={styles.scrim} onClick={() => setMenuOpen(false)} aria-hidden />
      ) : null}

      <aside
        ref={sidebarRef}
        id="admin-sidebar"
        className={`${styles.sidebar} ${menuOpen ? styles.sidebarOpen : ""}`}
      >
        <div className={styles.brand}>
          <Link href="/#posts" className={styles.brandName}>
            Vă Ajutăm
            <br />
            din Dej
          </Link>
          <p className={styles.brandSub}>Administrare site</p>
        </div>

        <AdminNav active={activeNav} onNavigate={() => setMenuOpen(false)} />

        <div className={styles.sidebarFoot}>
          <a href="https://vaajutamdindej.ro" target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={16} />
            Vezi site-ul public
          </a>
        </div>
      </aside>

      <main
        id="main-content"
        className={`${styles.main} ${bottomBar ? styles.mainWithBar : ""}`}
        tabIndex={-1}
      >
        <div className={styles.mainInner}>{children}</div>
      </main>
    </div>
  );
}
