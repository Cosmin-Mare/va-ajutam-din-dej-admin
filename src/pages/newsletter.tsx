import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import type { Issue, Progress, Subscriber } from "@/lib/newsletter";
import ui from "@/styles/ui.module.css";
import styles from "./newsletter.module.css";

type Overview = {
  subscribers: Subscriber[];
  issues: Issue[];
  sender: { configured: boolean; from: string; replyTo: string };
};
type PostRow = { id: number; title: string; date: string };
type Draft = { id: string | null; subject: string; body: string; postIds: number[]; tested: boolean };

const EMPTY: Draft = { id: null, subject: "", body: "", postIds: [], tested: false };
const MAX_POSTS = 6;
const TEST_EMAIL_KEY = "newsletter-test-email";

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/newsletter${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (res.status === 401) throw new Error("Sesiunea a expirat. Autentifică-te din nou.");
  if (!res.ok) throw new Error(data.message || "Ceva nu a mers. Încearcă din nou.");
  return data;
}

/** Romanian count: 1 abonat, 5 abonați, 25 de abonați. */
function count(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const rest = n % 100;
  return n !== 0 && (rest === 0 || rest >= 20) ? `${n} de ${many}` : `${n} ${many}`;
}
const people = (n: number) => count(n, "abonat", "abonați");

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("ro-RO", { dateStyle: "medium" }) : "");

function outcome(p: Progress): string {
  return [
    `trimis la ${people(p.sent)}`,
    p.failed ? count(p.failed, "adresă refuzată", "adrese refuzate") : "",
    p.unknown ? `${count(p.unknown, "trimitere nesigură", "trimiteri nesigure")}, nerepetate` : "",
    p.skipped ? count(p.skipped, "persoană dezabonată între timp", "persoane dezabonate între timp") : "",
  ].filter(Boolean).join(" · ");
}

const draftOf = (i: Issue): Draft => ({
  id: i.id,
  subject: i.subject,
  body: i.body,
  postIds: i.posts.map((p) => p.id),
  tested: i.tested,
});

export default function NewsletterPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "preview" | "test" | "start" | "send" | "delete">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmSend, setConfirmSend] = useState(false);
  const [removing, setRemoving] = useState<{ kind: "draft"; id: string } | { kind: "subscriber"; email: string } | null>(null);
  const started = useRef(false);
  const messages = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const next = await api<Overview>("");
    setData(next);
    return next;
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setTestEmail(window.localStorage.getItem(TEST_EMAIL_KEY) ?? "");
    load()
      .then((d) => {
        const last = d.issues.find((i) => i.status === "draft");
        if (last) setDraft(draftOf(last));
      })
      .catch((e: Error) => setError(e.message));
    fetch("/api/post/get-all")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: PostRow[]) => setPosts(rows.slice(0, 30)))
      .catch(() => setPosts([]));
  }, [load]);

  // The buttons are further down the page than the messages they cause.
  useEffect(() => {
    if (error || notice) messages.current?.scrollIntoView({ block: "nearest" });
  }, [error, notice]);

  const leaving = dirty || busy === "send";
  useEffect(() => {
    if (!leaving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [leaving]);

  const active = useMemo(() => data?.subscribers.filter((s) => s.status === "active") ?? [], [data]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.subscribers ?? []).filter((s) => !q || s.email.includes(q));
  }, [data, search]);
  const drafts = data?.issues.filter((i) => i.status === "draft") ?? [];
  const sending = data?.issues.filter((i) => i.status === "sending") ?? [];
  const sent = data?.issues.filter((i) => i.status === "sent") ?? [];
  const configured = data?.sender.configured ?? false;
  const empty = !draft.subject.trim() || (!draft.body.trim() && draft.postIds.length === 0);

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch, tested: false }));
    setDirty(true);
    setPreview("");
    setNotice("");
  };

  const run = async (kind: typeof busy, work: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ceva nu a mers.");
    } finally {
      setBusy("");
    }
  };

  /** Everything works on the saved copy, so what is previewed and tested is what gets sent. */
  const save = async (): Promise<string> => {
    if (draft.id && !dirty) return draft.id;
    const { issue } = await api<{ issue: Issue }>("/save", draft);
    setDraft(draftOf(issue));
    setDirty(false);
    await load();
    return issue.id;
  };

  const open = (next: Draft) => {
    if (dirty && !window.confirm("Ai modificări nesalvate. Le pierzi dacă deschizi alt newsletter.")) return;
    setDraft(next);
    setDirty(false);
    setPreview("");
    setError("");
    setNotice("");
    window.scrollTo({ top: 0 });
  };

  const showPreview = () =>
    run("preview", async () => {
      const id = await save();
      setPreview((await api<{ html: string }>(`/preview?id=${id}`)).html);
    });

  const sendTest = () =>
    run("test", async () => {
      const id = await save();
      const { issue } = await api<{ issue: Issue }>("/test", { id, email: testEmail });
      window.localStorage.setItem(TEST_EMAIL_KEY, testEmail);
      setDraft(draftOf(issue));
      setNotice(`Am trimis testul la ${testEmail}. Uită-te și în Spam dacă nu apare în câteva minute.`);
    });

  const deliver = async (id: string) => {
    let last = -1;
    for (;;) {
      const { issue, stopped } = await api<{ issue: Issue; stopped: string | null }>("/send", { id });
      setData((d) => d && { ...d, issues: d.issues.map((i) => (i.id === id ? issue : i)) });
      if (stopped) throw new Error(stopped);
      if (issue.status === "sent") {
        setNotice(`Gata: ${outcome(issue.progress!)}.`);
        return;
      }
      const pending = issue.progress?.pending ?? 0;
      if (pending === last) await new Promise((r) => setTimeout(r, 5000));
      last = pending;
    }
  };

  const sendToAll = () =>
    run("start", async () => {
      try {
        await api("/start", { id: draft.id, expected: active.length });
      } catch (e) {
        await load();
        throw e;
      } finally {
        setConfirmSend(false);
      }
      const id = draft.id!;
      setDraft(EMPTY);
      setPreview("");
      await load();
      window.scrollTo({ top: 0 });
      setBusy("send");
      await deliver(id);
    });

  const confirmRemove = () =>
    run("delete", async () => {
      const target = removing;
      setRemoving(null);
      if (target?.kind === "draft") {
        await api("/delete", { id: target.id });
        setDraft(EMPTY);
        setDirty(false);
        setPreview("");
      } else if (target) {
        await api("/unsubscribe", { email: target.email });
        setNotice(`${target.email} nu mai primește newsletterul.`);
      }
      await load();
    });

  const togglePost = (id: number) => {
    const on = draft.postIds.includes(id);
    if (!on && draft.postIds.length >= MAX_POSTS) return;
    change({ postIds: on ? draft.postIds.filter((p) => p !== id) : [...draft.postIds, id] });
  };

  const spin = (kind: typeof busy) => (busy === kind ? <span className={ui.spinner} aria-hidden /> : null);
  const ready = configured && draft.tested && !dirty && active.length > 0;

  return (
    <AdminLayout title="Newsletter">
      <header className={ui.pageHeader}>
        <div className={ui.pageHeaderText}>
          <h1 className={ui.pageTitle}>
            Newsletter
            {data ? <span className={ui.pageTitleCount}>{people(active.length)}</span> : null}
          </h1>
          <p className={ui.pageLead}>
            Scrie un mesaj, trimite-ți un test, apoi trimite-l tuturor celor abonați pe site.
          </p>
        </div>
        <div className={ui.pageActions}>
          <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => open(EMPTY)} disabled={busy !== ""}>
            <Icon name="plus" />
            Newsletter nou
          </button>
        </div>
      </header>

      <div ref={messages} className={styles.messages}>
        {data && !configured ? (
          <div className={`${ui.banner} ${ui.bannerInfo}`}>
            Trimiterea nu este încă pornită. Poți scrie și previzualiza, dar nu pleacă niciun e-mail.
          </div>
        ) : null}
        {error ? <div className={`${ui.banner} ${ui.bannerError}`} role="alert">{error}</div> : null}
        {notice ? <div className={`${ui.banner} ${ui.bannerSuccess}`} role="status">{notice}</div> : null}
      </div>

      {sending.map((i) => {
        const p = i.progress!;
        const done = Math.max(0, i.total - p.pending);
        return (
          <section key={i.id} className={`${ui.panel} ${ui.panelPad} ${styles.sending}`}>
            <h2 className={ui.panelTitle}>{i.subject}</h2>
            <p role="status">{busy === "send" ? "Se trimite" : "Trimiterea s-a oprit"}: {done} din {i.total}</p>
            <progress className={styles.progress} max={Math.max(1, i.total)} value={done} />
            {busy === "send" ? (
              <p className={ui.hint}>Ține pagina deschisă până se termină.</p>
            ) : (
              <button
                type="button"
                className={`${ui.btn} ${ui.btnPrimary}`}
                disabled={busy !== "" || !configured}
                onClick={() =>
                  run("send", async () => {
                    // Completes the recipient list if the first attempt was cut off.
                    if (!i.total) await api("/start", { id: i.id, expected: active.length });
                    await deliver(i.id);
                  })
                }
              >
                Continuă trimiterea
              </button>
            )}
            <p className={ui.hint}>Cine l-a primit deja nu îl primește din nou.</p>
          </section>
        );
      })}

      <div className={styles.columns}>
        <section className={`${ui.panel} ${ui.panelPad} ${styles.editor}`} aria-label="Scrie newsletterul">
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-subject">Subiect</label>
            <input
              id="nl-subject"
              className={ui.input}
              value={draft.subject}
              maxLength={150}
              placeholder="De exemplu: Ce am făcut împreună în decembrie"
              onChange={(e) => change({ subject: e.target.value })}
            />
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-body">Mesaj</label>
            <textarea
              id="nl-body"
              className={`${ui.input} ${styles.body}`}
              value={draft.body}
              maxLength={20000}
              onChange={(e) => change({ body: e.target.value })}
            />
            <span className={ui.hint}>Lasă un rând liber între paragrafe. Linkurile devin apăsabile.</span>
          </div>
          <fieldset className={styles.posts}>
            <legend className={ui.label}>
              Noutăți de pe site <span className={ui.labelOptional}>(opțional, cel mult {MAX_POSTS})</span>
            </legend>
            {posts.length === 0 ? <p className={ui.hint}>Nicio noutate de adăugat.</p> : null}
            <ul>
              {posts.map((p) => {
                const on = draft.postIds.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className={ui.check}>
                      <input type="checkbox" checked={on} disabled={!on && draft.postIds.length >= MAX_POSTS} onChange={() => togglePost(p.id)} />
                      <span>
                        {p.title.normalize("NFKC")} <span className={styles.date}>{day(p.date)}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div className={styles.row}>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || !dirty} onClick={() => run("save", async () => { await save(); setNotice("Salvat ca ciornă."); })}>
              {spin("save")}Salvează ciorna
            </button>
            {draft.id ? (
              <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} disabled={busy !== ""} onClick={() => setRemoving({ kind: "draft", id: draft.id! })}>
                Șterge ciorna
              </button>
            ) : null}
          </div>
        </section>

        <section className={`${ui.panel} ${ui.panelPad} ${styles.review}`} aria-label="Verifică și trimite">
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>1. Vezi cum arată</h2>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || empty} onClick={showPreview}>
              {spin("preview")}Previzualizează
            </button>
            {preview ? <iframe className={styles.preview} title="Previzualizare newsletter" sandbox="" srcDoc={preview} /> : null}
          </div>
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>2. Trimite-ți un test</h2>
            <form className={styles.test} onSubmit={(e) => { e.preventDefault(); void sendTest(); }}>
              <input
                type="email"
                className={ui.input}
                aria-label="Adresa pentru test"
                placeholder="adresa ta de e-mail"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />
              <button type="submit" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || empty || !configured}>
                {spin("test")}Trimite testul
              </button>
            </form>
            {draft.tested && !dirty ? (
              <p className={styles.ok}><Icon name="check" size={16} /> Varianta aceasta a fost testată.</p>
            ) : (
              <p className={ui.hint}>Dacă schimbi textul după test, trimite-ți încă unul.</p>
            )}
          </div>
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>3. Trimite tuturor</h2>
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} disabled={busy !== "" || !ready} onClick={() => setConfirmSend(true)}>
              {spin("start")}{active.length ? `Trimite la ${people(active.length)}` : "Niciun abonat încă"}
            </button>
            {data ? <p className={ui.hint}>Pleacă de la {data.sender.from}. Răspunsurile ajung la {data.sender.replyTo}.</p> : null}
          </div>
        </section>
      </div>

      {drafts.length > 1 || (drafts.length === 1 && drafts[0].id !== draft.id) ? (
        <section className={styles.section}>
          <h2>Ciorne</h2>
          <ul className={`${ui.panel} ${styles.list}`}>
            {drafts.filter((i) => i.id !== draft.id).map((i) => (
              <li key={i.id}>
                <span><strong>{i.subject || "Fără subiect"}</strong><span className={styles.date}>{day(i.updatedAt)}</span></span>
                <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={busy !== ""} onClick={() => open(draftOf(i))}>Deschide</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={styles.section}>
        <h2>Trimise</h2>
        {sent.length === 0 ? (
          <p className={ui.hint}>Niciun newsletter trimis încă.</p>
        ) : (
          <ul className={`${ui.panel} ${styles.list}`}>
            {sent.map((i) => (
              <li key={i.id}>
                <span><strong>{i.subject}</strong><span className={styles.date}>{day(i.sentAt)} · {outcome(i.progress!)}</span></span>
                <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={busy !== ""} onClick={() => open({ ...draftOf(i), id: null, tested: false })}>
                  Folosește ca model
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <h2>Abonați</h2>
        {!data ? (
          <p className={ui.hint}>{error ? "Lista nu a putut fi încărcată." : "Se încarcă…"}</p>
        ) : data.subscribers.length === 0 ? (
          <p className={ui.hint}>Niciun abonat încă. Formularul este pe prima pagină a site-ului și la Noutăți.</p>
        ) : (
          <>
            <input type="search" className={`${ui.input} ${styles.search}`} aria-label="Caută un abonat" placeholder="Caută o adresă" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul className={`${ui.panel} ${styles.list} ${styles.subscribers}`}>
              {shown.map((s) => (
                <li key={s.email}>
                  <span><span className={styles.email}>{s.email}</span><span className={styles.date}>{day(s.since)}</span></span>
                  {s.status === "active" ? (
                    <button type="button" className={`${ui.btn} ${ui.btnQuiet} ${ui.btnSm}`} disabled={busy !== ""} onClick={() => setRemoving({ kind: "subscriber", email: s.email })}>Dezabonează</button>
                  ) : (
                    <span className={ui.badge}>Dezabonat</span>
                  )}
                </li>
              ))}
              {shown.length === 0 ? <li>Nicio adresă găsită.</li> : null}
            </ul>
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirmSend}
        title={`Trimiți newsletterul la ${people(active.length)}?`}
        body={<>„<strong>{draft.subject}</strong>” pleacă imediat și nu mai poate fi oprit pentru cei care l-au primit.</>}
        confirmLabel={`Trimite la ${people(active.length)}`}
        busy={busy === "start"}
        onConfirm={() => void sendToAll()}
        onClose={() => setConfirmSend(false)}
      />
      <ConfirmDialog
        open={removing !== null}
        title={removing?.kind === "subscriber" ? "Dezabonezi adresa?" : "Ștergi ciorna?"}
        body={
          removing?.kind === "subscriber" ? (
            <><strong>{removing.email}</strong> nu mai primește newsletterul. Se poate abona din nou de pe site.</>
          ) : (
            "Ciorna se șterge definitiv."
          )
        }
        confirmLabel={removing?.kind === "subscriber" ? "Dezabonează" : "Șterge"}
        onConfirm={() => void confirmRemove()}
        onClose={() => setRemoving(null)}
      />
    </AdminLayout>
  );
}
