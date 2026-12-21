import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/components/AdminLayout";
import Icon from "@/components/Icon";
import { refreshSiteNow } from "@/lib/site-refresh-client";
import ui from "@/styles/ui.module.css";
import styles from "./facebook.module.css";

type FacebookRow = {
  id: string;
  title: string;
  excerpt: string;
  createdTime: string;
  permalink: string;
  picture: string | null;
  alreadySynced: boolean;
  sitePostId: number | null;
};

const MAX_IMPORT = 8;

export default function FacebookImportPage() {
  const [posts, setPosts] = useState<FacebookRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [successIds, setSuccessIds] = useState<number[]>([]);
  const [successSkipped, setSuccessSkipped] = useState(0);

  const loadPage = useCallback(async (after?: string) => {
    const params = new URLSearchParams({ limit: "15" });
    if (after) params.set("after", after);
    const res = await fetch(`/api/facebook/posts?${params.toString()}`);
    const data = (await res.json()) as {
      posts?: FacebookRow[];
      nextCursor?: string | null;
      message?: string;
    };
    if (!res.ok) throw new Error(data.message || "Nu am putut încărca postările Facebook.");
    return {
      posts: data.posts ?? [],
      nextCursor: data.nextCursor ?? null,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const page = await loadPage();
        if (cancelled) return;
        setPosts(page.posts);
        setNextCursor(page.nextCursor);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Eroare la încărcare.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [loadPage]);

  const availableIds = useMemo(
    () => posts.filter((p) => !p.alreadySynced).map((p) => p.id),
    [posts]
  );
  const selectedIds = useMemo(
    () => availableIds.filter((id) => selected[id]),
    [availableIds, selected]
  );

  const toggle = (id: string, synced: boolean) => {
    if (synced) return;
    setSelected((prev) => {
      const nextOn = !prev[id];
      if (nextOn) {
        const count = Object.keys(prev).filter((k) => prev[k]).length;
        if (count >= MAX_IMPORT) {
          setError(`Poți importa cel mult ${MAX_IMPORT} postări odată.`);
          return prev;
        }
      }
      setError("");
      return { ...prev, [id]: nextOn };
    });
  };

  const selectUnsynced = () => {
    const next: Record<string, boolean> = {};
    for (const id of availableIds.slice(0, MAX_IMPORT)) next[id] = true;
    setSelected(next);
  };

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await loadPage(nextCursor);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.posts.filter((p) => !seen.has(p.id))];
      });
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eroare la încărcare.");
    } finally {
      setLoadingMore(false);
    }
  };

  const importSelected = async () => {
    if (selectedIds.length === 0) return;
    setImporting(true);
    setError("");
    setSuccessIds([]);
    setSuccessSkipped(0);
    try {
      const res = await fetch("/api/facebook/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = (await res.json()) as {
        message?: string;
        created?: number;
        skipped?: number;
        createdIds?: number[];
        errors?: string[];
      };
      if (!res.ok) throw new Error(data.message || "Importul a eșuat.");
      setSuccessIds(data.createdIds ?? []);
      setSuccessSkipped(data.skipped ?? 0);
      if ((data.createdIds ?? []).length > 0) refreshSiteNow("post");
      if (data.errors && data.errors.length > 0) {
        setError(data.errors.join(" "));
      }
      setSelected({});
      const page = await loadPage();
      setPosts(page.posts);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Importul a eșuat.");
    } finally {
      setImporting(false);
    }
  };

  const unsyncedCount = availableIds.length;

  return (
    <AdminLayout title="Import Facebook" bottomBar>
      <header className={ui.pageHeader}>
        <div className={ui.pageHeaderText}>
          <h1 className={ui.pageTitle}>Import din Facebook</h1>
          <p className={ui.pageLead}>
            Postările recente de pe pagina <strong>VoluntariDejeni</strong>. Bifează ce vrei să apară
            pe site; nimic nu se importă automat. După import le poți edita ca pe orice noutate.
          </p>
        </div>
        <div className={ui.pageActions}>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnSecondary}`}
            onClick={selectUnsynced}
            disabled={unsyncedCount === 0}
          >
            {unsyncedCount > MAX_IMPORT
              ? `Selectează primele ${MAX_IMPORT} neimportate`
              : "Selectează toate neimportate"}
          </button>
        </div>
      </header>

      <div className={styles.messages}>
        {error ? (
          <div className={`${ui.banner} ${ui.bannerError}`} role="alert">
            {error}
          </div>
        ) : null}
        {successIds.length > 0 || successSkipped > 0 ? (
          <div className={`${ui.banner} ${ui.bannerSuccess}`} role="status">
            {successIds.length > 0 ? (
              <span>
                {successIds.length === 1 ? "Am importat o postare." : `Am importat ${successIds.length} postări.`}{" "}
                Deschide în editor:{" "}
                {successIds.map((id, i) => (
                  <span key={id}>
                    {i > 0 ? ", " : null}
                    <Link href={`/post/edit/${id}`}>#{id}</Link>
                  </span>
                ))}
              </span>
            ) : null}
            {successSkipped > 0 ? <span>{successSkipped} erau deja pe site și au fost sărite.</span> : null}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className={styles.grid} aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={`${styles.card} ${styles.cardSkeleton}`}>
              <div className={styles.media} />
              <div className={styles.body}>
                <span className={styles.skel} style={{ width: "70%" }} />
                <span className={styles.skel} style={{ width: "95%" }} />
                <span className={styles.skel} style={{ width: "50%" }} />
              </div>
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className={`${ui.panel} ${ui.empty}`}>
          <span className={ui.emptyTitle}>Nicio postare găsită</span>
          {error
            ? "Legătura cu Facebook nu a mers. Verifică tokenul paginii din setările serverului."
            : "Pagina de Facebook nu are postări publice recente."}
        </div>
      ) : (
        <>
          <ul className={styles.grid}>
            {posts.map((post) => {
              const on = Boolean(selected[post.id]);
              return (
                <li
                  key={post.id}
                  className={`${styles.card} ${on ? styles.cardSelected : ""} ${
                    post.alreadySynced ? styles.cardSynced : ""
                  }`}
                >
                  <label className={styles.media}>
                    {post.picture ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={post.picture} alt="" loading="lazy" />
                    ) : (
                      <span className={styles.noImage}>
                        <Icon name="image" size={26} />
                        fără imagine
                      </span>
                    )}
                    <span className={styles.checkWrap}>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={post.alreadySynced}
                        onChange={() => toggle(post.id, post.alreadySynced)}
                        aria-label={`Selectează: ${post.title}`}
                      />
                    </span>
                    {post.alreadySynced ? (
                      <span className={styles.syncedFlag}>
                        <Icon name="check" size={14} />
                        Deja pe site
                      </span>
                    ) : null}
                  </label>
                  <div
                    className={styles.body}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("a")) return;
                      toggle(post.id, post.alreadySynced);
                    }}
                  >
                    <h2 className={styles.cardTitle}>{post.title}</h2>
                    <p className={styles.excerpt}>{post.excerpt}</p>
                    <div className={styles.meta}>
                      <time dateTime={post.createdTime}>
                        {new Date(post.createdTime).toLocaleString("ro-RO", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </time>
                      <span className={styles.metaLinks}>
                        {post.alreadySynced && post.sitePostId ? (
                          <Link href={`/post/edit/${post.sitePostId}`}>Editează pe site</Link>
                        ) : null}
                        <a href={post.permalink} target="_blank" rel="noopener noreferrer">
                          Facebook
                          <Icon name="external" size={13} />
                        </a>
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {nextCursor ? (
            <div className={styles.more}>
              <button
                type="button"
                className={`${ui.btn} ${ui.btnSecondary}`}
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? <span className={ui.spinner} aria-hidden /> : null}
                {loadingMore ? "Se încarcă…" : "Încarcă postări mai vechi"}
              </button>
            </div>
          ) : null}
        </>
      )}

      <div className={styles.actionBar} role="region" aria-label="Import">
        <span className={styles.actionCount} role="status">
          {selectedIds.length === 0 ? (
            "Nicio postare selectată"
          ) : (
            <>
              <strong>{selectedIds.length}</strong> din max. {MAX_IMPORT} selectate
            </>
          )}
        </span>
        <div className={styles.actionButtons}>
          {selectedIds.length > 0 ? (
            <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} onClick={() => setSelected({})}>
              Deselectează
            </button>
          ) : null}
          <button
            type="button"
            className={`${ui.btn} ${ui.btnPrimary}`}
            onClick={() => void importSelected()}
            disabled={importing || selectedIds.length === 0}
          >
            {importing ? <span className={ui.spinner} aria-hidden /> : null}
            {importing ? "Se importă…" : "Importă pe site"}
          </button>
        </div>
      </div>
    </AdminLayout>
  );
}
