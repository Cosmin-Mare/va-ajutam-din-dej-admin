import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
/* eslint-disable @next/next/no-img-element -- admin previews from Firebase Storage */
import AdminLayout from "@/components/AdminLayout";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon, { type IconName } from "@/components/Icon";
import { useDashboardSection, type DashboardSection } from "@/hooks/useDashboardSection";
import ui from "@/styles/ui.module.css";
import styles from "./index.module.css";

interface Post {
  id: number;
  title: string;
  content: string;
  date: string;
  link: string;
  thumbnailUrl?: string;
}

interface Project {
  id: number;
  title: string;
  content: string;
  type: string;
  thumbnailUrl?: string;
}

interface Member {
  id: number;
  name: string;
  status: string;
  is_council: boolean;
  link: string;
  photoUrl?: string;
}

interface SponsorPartner {
  id: number;
  name: string;
  websiteUrl: string;
  role: "sponsor" | "partner";
  sortKey: number;
  logoUrl?: string;
}

type Collection = "posts" | "projects" | "members" | "sponsorPartners";

type Row = {
  id: number;
  title: string;
  untitled: string;
  image?: string;
  imageShape: "cover" | "round" | "logo";
  meta: React.ReactNode;
  excerpt?: string;
  search: string;
  editHref: string;
};

type SectionConfig = {
  title: string;
  lead: React.ReactNode;
  icon: IconName;
  collection: Collection;
  createLabel: string;
  noun: string;
  deleteTitle: string;
  emptyTitle: string;
  emptyBody: string;
};

const SECTIONS: Record<DashboardSection, SectionConfig> = {
  posts: {
    title: "Noutăți",
    lead: "Articolele din secțiunea de noutăți a site-ului, cele mai noi primele.",
    icon: "news",
    collection: "posts",
    createLabel: "Postare nouă",
    noun: "postare",
    deleteTitle: "Ștergi postarea?",
    emptyTitle: "Nicio noutate încă",
    emptyBody: "Scrie o postare nouă sau importă una de pe pagina de Facebook.",
  },
  projects: {
    title: "Proiecte",
    lead: "Proiectele și inițiativele prezentate pe site.",
    icon: "projects",
    collection: "projects",
    createLabel: "Proiect nou",
    noun: "proiect",
    deleteTitle: "Ștergi proiectul?",
    emptyTitle: "Niciun proiect încă",
    emptyBody: "Adaugă primul proiect ca să apară pe site.",
  },
  members: {
    title: "Membri",
    lead: "Oamenii afișați pe pagina echipei.",
    icon: "members",
    collection: "members",
    createLabel: "Membru nou",
    noun: "membru",
    deleteTitle: "Ștergi membrul?",
    emptyTitle: "Niciun membru încă",
    emptyBody: "Adaugă un membru ca să apară pe pagina echipei.",
  },
  sponsors: {
    title: "Sponsori",
    lead: (
      <>
        Logo-urile din grila de sponsori de pe <strong>/parteneri</strong>, în ordinea poziției.
      </>
    ),
    icon: "sponsors",
    collection: "sponsorPartners",
    createLabel: "Sponsor nou",
    noun: "sponsor",
    deleteTitle: "Ștergi sponsorul?",
    emptyTitle: "Niciun sponsor în listă",
    emptyBody: "Cât timp lista e goală, site-ul poate afișa varianta statică a paginii.",
  },
  partners: {
    title: "Parteneri",
    lead: (
      <>
        Organizațiile din grila de parteneri de pe <strong>/parteneri</strong>, în ordinea poziției.
      </>
    ),
    icon: "partners",
    collection: "sponsorPartners",
    createLabel: "Partener nou",
    noun: "partener",
    deleteTitle: "Ștergi partenerul?",
    emptyTitle: "Niciun partener în listă",
    emptyBody: "Adaugă un partener; tipul se poate schimba oricând din editor.",
  },
};

const CREATE: Record<DashboardSection, { endpoint: string; body: object; editBase: string }> = {
  posts: { endpoint: "/api/post/create", body: {}, editBase: "/post/edit/" },
  projects: { endpoint: "/api/project/create", body: {}, editBase: "/project/edit/" },
  members: { endpoint: "/api/member/create", body: {}, editBase: "/member/edit/" },
  sponsors: { endpoint: "/api/sponsor-partner/create", body: { role: "sponsor" }, editBase: "/sponsor-partner/edit/" },
  partners: { endpoint: "/api/sponsor-partner/create", body: { role: "partner" }, editBase: "/sponsor-partner/edit/" },
};

const DELETE_ENDPOINT: Record<Collection, string> = {
  posts: "/api/post/delete",
  projects: "/api/project/delete",
  members: "/api/member/delete",
  sponsorPartners: "/api/sponsor-partner/delete",
};

const GET_ENDPOINT: Record<Collection, string> = {
  posts: "/api/post/get-all",
  projects: "/api/project/get-all",
  members: "/api/member/get-all",
  sponsorPartners: "/api/sponsor-partner/get-all",
};

function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatDate(d: string): string {
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return "fără dată";
  return t.toLocaleDateString("ro-RO", { day: "numeric", month: "short", year: "numeric" });
}

function clip(s: string, n = 160): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n)}…` : one;
}

type DataState = {
  posts: Post[];
  projects: Project[];
  members: Member[];
  sponsorPartners: SponsorPartner[];
};

export default function Dashboard() {
  const router = useRouter();
  const section = useDashboardSection();
  const cfg = SECTIONS[section];

  const [data, setData] = useState<DataState>({
    posts: [],
    projects: [],
    members: [],
    sponsorPartners: [],
  });
  const [ready, setReady] = useState(false);
  const [loadErrors, setLoadErrors] = useState<Partial<Record<Collection, boolean>>>({});
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ id: number; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const loadCollection = useCallback(async (c: Collection) => {
    try {
      const r = await fetch(GET_ENDPOINT[c]);
      if (!r.ok) throw new Error(String(r.status));
      const rows = (await r.json()) as unknown[];
      setData((d) => ({ ...d, [c]: rows }));
      setLoadErrors((e) => ({ ...e, [c]: false }));
    } catch (err) {
      console.error(`Error fetching ${c}:`, err);
      setLoadErrors((e) => ({ ...e, [c]: true }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      (["posts", "projects", "members", "sponsorPartners"] as Collection[]).map(loadCollection)
    ).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCollection]);

  // Switching lists: fresh search, back to top.
  useEffect(() => {
    setQuery("");
    setActionError("");
    window.scrollTo({ top: 0 });
  }, [section]);

  // "/" focuses the search box, like most list tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rows: Row[] = useMemo(() => {
    switch (section) {
      case "posts":
        return data.posts.map((p) => ({
          id: p.id,
          title: p.title,
          untitled: "Postare fără titlu",
          image: p.thumbnailUrl,
          imageShape: "cover",
          excerpt: clip(p.content),
          meta: (
            <>
              <span className={styles.metaItem}>{formatDate(p.date)}</span>
              {p.link ? (
                <a
                  className={styles.metaLink}
                  href={p.link}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  pe Facebook
                </a>
              ) : null}
            </>
          ),
          search: fold(`${p.title} ${p.content}`),
          editHref: `/post/edit/${p.id}`,
        }));
      case "projects":
        return data.projects.map((p) => ({
          id: p.id,
          title: p.title,
          untitled: "Proiect fără titlu",
          image: p.thumbnailUrl,
          imageShape: "cover",
          excerpt: clip(p.content),
          meta: p.type ? <span className={ui.badge}>{p.type}</span> : null,
          search: fold(`${p.title} ${p.content} ${p.type}`),
          editHref: `/project/edit/${p.id}`,
        }));
      case "members":
        return data.members.map((m) => ({
          id: m.id,
          title: m.name,
          untitled: "Membru fără nume",
          image: m.photoUrl,
          imageShape: "round",
          meta: (
            <>
              {m.status ? <span className={styles.metaItem}>{m.status}</span> : null}
              {m.is_council ? (
                <span className={`${ui.badge} ${ui.badgePink}`}>Consiliu</span>
              ) : null}
            </>
          ),
          search: fold(`${m.name} ${m.status}`),
          editHref: `/member/edit/${m.id}`,
        }));
      case "sponsors":
      case "partners": {
        const role = section === "sponsors" ? "sponsor" : "partner";
        return data.sponsorPartners
          .filter((r) => r.role === role)
          .map((r) => ({
            id: r.id,
            title: r.name,
            untitled: "Fără nume",
            image: r.logoUrl,
            imageShape: "logo",
            meta: (
              <>
                <span className={`${styles.metaItem} ${styles.position}`}>
                  {r.sortKey >= Number.MAX_SAFE_INTEGER ? "Fără poziție" : `Poziția ${r.sortKey}`}
                </span>
                {r.websiteUrl ? (
                  <a
                    className={styles.metaLink}
                    href={r.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {hostOf(r.websiteUrl)}
                  </a>
                ) : (
                  <span className={styles.metaMuted}>fără site</span>
                )}
              </>
            ),
            search: fold(`${r.name} ${r.websiteUrl}`),
            editHref: `/sponsor-partner/edit/${r.id}`,
          }));
      }
    }
  }, [section, data]);

  const visibleRows = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return rows;
    return rows.filter((r) => r.search.includes(q));
  }, [rows, query]);

  const loadFailed = Boolean(loadErrors[cfg.collection]);

  const createNew = async () => {
    const c = CREATE[section];
    setCreating(true);
    setActionError("");
    try {
      const r = await fetch(c.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(c.body),
      });
      const d = (await r.json().catch(() => ({}))) as { id?: number; message?: string };
      if (r.ok && d.id) {
        await router.push(`${c.editBase}${d.id}`);
        return;
      }
      setActionError(d.message || `Nu am putut crea ${cfg.noun === "membru" ? "membrul" : cfg.noun}. Încearcă din nou.`);
    } catch {
      setActionError("Eroare de rețea. Verifică conexiunea și încearcă din nou.");
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const { id } = pendingDelete;
    const c = cfg.collection;
    setDeleting(true);
    setActionError("");
    try {
      const r = await fetch(`${DELETE_ENDPOINT[c]}?id=${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error(String(r.status));
      setData((d) => ({
        ...d,
        [c]: (d[c] as { id: number }[]).filter((row) => row.id !== id),
      }));
      setPendingDelete(null);
    } catch (err) {
      console.error("Delete failed:", err);
      setPendingDelete(null);
      setActionError("Ștergerea nu a reușit. Elementul este încă pe site; încearcă din nou.");
    } finally {
      setDeleting(false);
    }
  };

  const total = rows.length;

  return (
    <AdminLayout title={cfg.title}>
      <header className={ui.pageHeader}>
        <div className={ui.pageHeaderText}>
          <h1 className={ui.pageTitle}>
            {cfg.title}
            {ready && !loadFailed ? (
              <span className={ui.pageTitleCount}>
                {total === 1 ? "1 element" : `${total} elemente`}
              </span>
            ) : null}
          </h1>
          <p className={ui.pageLead}>{cfg.lead}</p>
        </div>
        <div className={ui.pageActions}>
          {section === "posts" ? (
            <Link href="/facebook" className={`${ui.btn} ${ui.btnSecondary}`}>
              <Icon name="facebook" size={18} />
              Importă din Facebook
            </Link>
          ) : null}
          <button
            type="button"
            className={`${ui.btn} ${ui.btnPrimary}`}
            onClick={() => void createNew()}
            disabled={creating}
          >
            {creating ? <span className={ui.spinner} aria-hidden /> : <Icon name="plus" size={18} />}
            {creating ? "Se creează…" : cfg.createLabel}
          </button>
        </div>
      </header>

      {actionError ? (
        <div className={`${ui.banner} ${ui.bannerError} ${styles.banner}`} role="alert">
          {actionError}
        </div>
      ) : null}

      <div className={styles.listPanel}>
        <div className={styles.listToolbar}>
          <label className={styles.search}>
            <Icon name="search" size={18} />
            <span className={ui.srOnly}>Caută în {cfg.title.toLowerCase()}</span>
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Caută în ${cfg.title.toLowerCase()}…`}
              disabled={!ready || loadFailed || total === 0}
            />
            <kbd className={styles.kbd} aria-hidden>
              /
            </kbd>
          </label>
          {query && ready ? (
            <span className={styles.resultCount} role="status">
              {visibleRows.length} din {total}
            </span>
          ) : null}
        </div>

        {!ready ? (
          <ul className={styles.list} aria-busy="true" aria-label="Se încarcă">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className={`${styles.row} ${styles.skeletonRow}`}>
                <span className={`${styles.thumb} ${styles.skel}`} />
                <span className={styles.skelLines}>
                  <span className={styles.skel} style={{ width: "45%" }} />
                  <span className={styles.skel} style={{ width: "75%" }} />
                </span>
              </li>
            ))}
          </ul>
        ) : loadFailed ? (
          <div className={ui.empty} role="alert">
            <span className={ui.emptyTitle}>Lista nu s-a putut încărca</span>
            Serverul nu a răspuns. Verifică conexiunea și reîncearcă.
            <div className={ui.emptyActions}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnSecondary}`}
                onClick={() => void loadCollection(cfg.collection)}
              >
                Reîncearcă
              </button>
            </div>
          </div>
        ) : total === 0 ? (
          <div className={ui.empty}>
            <span className={styles.emptyIcon}>
              <Icon name={cfg.icon} size={26} />
            </span>
            <span className={ui.emptyTitle}>{cfg.emptyTitle}</span>
            {cfg.emptyBody}
          </div>
        ) : visibleRows.length === 0 ? (
          <div className={ui.empty}>
            <span className={ui.emptyTitle}>Niciun rezultat pentru „{query.trim()}”</span>
            Caută după alt cuvânt din titlu sau nume.
            <div className={ui.emptyActions}>
              <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => setQuery("")}>
                Șterge căutarea
              </button>
            </div>
          </div>
        ) : (
          <ul className={styles.list}>
            {visibleRows.map((row) => {
              const name = row.title.trim() || row.untitled;
              return (
                <li key={row.id} className={styles.row}>
                  <span
                    className={`${styles.thumb} ${
                      row.imageShape === "round"
                        ? styles.thumbRound
                        : row.imageShape === "logo"
                          ? styles.thumbLogo
                          : ""
                    }`}
                  >
                    {row.image ? (
                      <img src={row.image} alt="" loading="lazy" />
                    ) : (
                      <Icon name={row.imageShape === "round" ? "members" : "image"} size={20} />
                    )}
                  </span>
                  <div className={styles.rowBody}>
                    <Link
                      href={row.editHref}
                      className={`${styles.rowTitle} ${row.title.trim() ? "" : styles.rowTitleEmpty}`}
                    >
                      {name}
                    </Link>
                    {row.excerpt ? <p className={styles.excerpt}>{row.excerpt}</p> : null}
                    {row.meta ? <div className={styles.meta}>{row.meta}</div> : null}
                  </div>
                  <div className={styles.rowActions}>
                    <Link
                      href={row.editHref}
                      className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm} ${styles.editBtn}`}
                    >
                      <Icon name="edit" size={16} />
                      Editează
                    </Link>
                    <button
                      type="button"
                      className={`${ui.iconBtn} ${ui.iconBtnDanger}`}
                      onClick={() => setPendingDelete({ id: row.id, title: name })}
                      aria-label={`Șterge: ${name}`}
                      title="Șterge"
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete != null}
        title={cfg.deleteTitle}
        body={
          pendingDelete ? (
            <p>
              <strong>{pendingDelete.title}</strong> dispare de pe site. Acțiunea nu poate fi
              anulată.
            </p>
          ) : null
        }
        confirmLabel="Șterge definitiv"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setPendingDelete(null)}
      />
    </AdminLayout>
  );
}
