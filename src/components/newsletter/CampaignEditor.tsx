import { useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import type { Issue } from "@/lib/newsletter";
import { resolveAudience, type Audience, type Person } from "@/lib/newsletter-audience";
import { api, day, persons, type PageProps } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import AudienceField, { RecipientList } from "./AudienceField";
import styles from "./newsletter.module.css";

type PostRow = { id: number; title: string; date: string };
type Draft = { id: string; name: string; subject: string; body: string; postIds: number[]; audience: Audience };
type Confirmation = { key: string; recipients: Person[]; unsubscribed: Person[] };

const MAX_POSTS = 6;
const SAVE_AFTER_MS = 1400;
const TEST_EMAIL_KEY = "newsletter-test-email";

const draftOf = (i: Issue): Draft => ({
  id: i.id,
  name: i.name,
  subject: i.subject,
  body: i.body,
  postIds: i.posts.map((p) => p.id),
  audience: i.audience,
});

const contentOf = (d: Draft) => JSON.stringify([d.subject, d.body, d.postIds]);

type Props = PageProps & {
  issue: Issue;
  onIssue: (issue: Issue) => void;
  onError: (message: string) => void;
  onStarted: (id: string) => Promise<string | void>;
  onDelete: () => void;
};

/** Mounted once per draft: what is typed stays here and is saved on its own, like the rest of the admin. */
export default function CampaignEditor({ issue, data, busy, run, load, onIssue, onError, onStarted, onDelete }: Props) {
  const [draft, setDraft] = useState(() => draftOf(issue));
  const [saved, setSaved] = useState(draft);
  const [saveError, setSaveError] = useState("");
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [preview, setPreview] = useState("");
  const [testEmail, setTestEmail] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const latest = useRef({ draft, saved, onIssue, onError });
  latest.current = { draft, saved, onIssue, onError };
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** Saves what is on the page now. One at a time, so an older text never lands over a newer one. */
  const save = useCallback((): Promise<void> => {
    const next = queue.current.then(async () => {
      const d = latest.current.draft;
      if (JSON.stringify(d) === JSON.stringify(latest.current.saved)) return;
      const answer = await api<{ issue: Issue }>("/save", d);
      latest.current.saved = d;
      setSaved(d);
      setSaveError("");
      latest.current.onIssue(answer.issue);
    });
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => save().catch((e: Error) => setSaveError(e.message)), SAVE_AFTER_MS);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeunload", warn);
    };
  }, [draft, dirty, save]);

  // Leaving for a list or another page keeps the last words typed.
  useEffect(
    () => () => {
      save().catch((e: Error) => latest.current.onError(`Ultimele modificări nu s-au salvat. ${e.message}`));
    },
    [save],
  );

  useEffect(() => {
    setTestEmail(window.localStorage.getItem(TEST_EMAIL_KEY) ?? "");
    fetch("/api/post/get-all")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: PostRow[]) => setPosts(rows.slice(0, 30)))
      .catch(() => setPosts([]));
  }, []);

  const change = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const changeContent = (patch: Partial<Draft>) => {
    change(patch);
    setPreview("");
  };
  const togglePost = (id: number) => {
    const on = draft.postIds.includes(id);
    if (!on && draft.postIds.length >= MAX_POSTS) return;
    changeContent({ postIds: on ? draft.postIds.filter((p) => p !== id) : [...draft.postIds, id] });
  };

  const showPreview = () =>
    run("preview", async () => {
      await save();
      setPreview((await api<{ html: string }>(`/preview?id=${draft.id}`)).html);
    });

  const sendTest = () =>
    run("test", async () => {
      await save();
      onIssue((await api<{ issue: Issue }>("/test", { id: draft.id, email: testEmail })).issue);
      window.localStorage.setItem(TEST_EMAIL_KEY, testEmail);
      return `Am trimis testul la ${testEmail}. Uită-te și în Spam dacă nu apare în câteva minute.`;
    });

  /** The people come from the server, worked out from the saved campaign: the same ones it will send to. */
  const review = () =>
    run("review", async () => {
      await save();
      setConfirmation(await api<Confirmation>(`/recipients?id=${draft.id}`));
      await load();
    });

  const start = () =>
    run("start", async () => {
      try {
        await api("/start", { id: draft.id, confirmed: confirmation?.key });
      } finally {
        setConfirmation(null);
        await load();
      }
      return onStarted(draft.id);
    });

  const spin = (kind: string) => (busy === kind ? <span className={ui.spinner} aria-hidden /> : null);
  const { configured, from, replyTo } = data.sender;
  const empty = !draft.subject.trim() || (!draft.body.trim() && draft.postIds.length === 0);
  const tested = issue.tested && contentOf(draft) === contentOf(saved);
  const total = resolveAudience(draft.audience, data.people, data.lists).recipients.length;
  const missing = empty
    ? "Scrie întâi un subiect și un mesaj."
    : !configured
      ? "Trimiterea nu este încă pornită."
      : !tested
        ? "Trimite-ți întâi un test cu varianta finală."
        : total === 0
          ? "Alege cui trimiți."
          : "";

  return (
    <>
      <div className={styles.columns}>
        <section className={`${ui.panel} ${ui.panelPad} ${styles.editor}`} aria-label="Scrie campania">
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-name">Numele campaniei</label>
            <input id="nl-name" className={ui.input} value={draft.name} maxLength={100} placeholder="De exemplu: Crăciun 2026" onChange={(e) => change({ name: e.target.value })} />
            <span className={ui.hint}>Îl vezi doar tu, aici. Nu apare în e-mail.</span>
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-subject">Subiect</label>
            <input id="nl-subject" className={ui.input} value={draft.subject} maxLength={150} placeholder="De exemplu: Ce am făcut împreună în decembrie" onChange={(e) => changeContent({ subject: e.target.value })} />
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-body">Mesaj</label>
            <textarea id="nl-body" className={`${ui.input} ${styles.body}`} value={draft.body} maxLength={20000} onChange={(e) => changeContent({ body: e.target.value })} />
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
                      <span>{p.title.normalize("NFKC")} <span className={styles.date}>{day(p.date)}</span></span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div className={styles.row}>
            {saveError ? (
              <span className={styles.saveError} role="alert">
                Nu s-a salvat. {saveError}{" "}
                <button type="button" className={ui.linkBtn} onClick={() => save().catch((e: Error) => setSaveError(e.message))}>Încearcă din nou</button>
              </span>
            ) : (
              <span className={ui.hint} role="status">{dirty ? "Se salvează…" : "Ciorna este salvată."}</span>
            )}
            <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} disabled={busy !== ""} onClick={onDelete}>Șterge ciorna</button>
          </div>
        </section>

        <section className={`${ui.panel} ${ui.panelPad} ${styles.review}`} aria-label="Verifică și trimite">
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>1. Cui trimiți?</h2>
            <AudienceField audience={draft.audience} people={data.people} lists={data.lists} onChange={(audience) => change({ audience })} />
          </div>
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>2. Vezi cum arată</h2>
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || empty} onClick={showPreview}>
              {spin("preview")}Previzualizează
            </button>
            {preview ? <iframe className={styles.preview} title="Previzualizare e-mail" sandbox="" srcDoc={preview} /> : null}
          </div>
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>3. Trimite-ți un test</h2>
            <form className={styles.inline} onSubmit={(e) => { e.preventDefault(); void sendTest(); }}>
              <input type="email" className={ui.input} aria-label="Adresa pentru test" placeholder="adresa ta de e-mail" required value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
              <button type="submit" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || empty || !configured}>
                {spin("test")}Trimite testul
              </button>
            </form>
            {tested ? (
              <p className={styles.ok}><Icon name="check" size={16} /> Varianta aceasta a fost testată.</p>
            ) : (
              <p className={ui.hint}>Dacă schimbi textul după test, trimite-ți încă unul.</p>
            )}
          </div>
          <div className={styles.step}>
            <h2 className={ui.panelTitle}>4. Verifică și trimite</h2>
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} disabled={busy !== "" || missing !== ""} onClick={review}>
              {spin("review")}Verifică cine primește
            </button>
            <p className={ui.hint}>{missing || "Vezi lista completă înainte să plece ceva."}</p>
            <p className={ui.hint}>Pleacă de la {from}. Răspunsurile ajung la {replyTo}.</p>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmation !== null}
        title={`Trimiți campania la ${persons(confirmation?.recipients.length ?? 0)}?`}
        body={
          confirmation ? (
            <>
              <p>„<strong>{draft.subject}</strong>” pleacă imediat și nu mai poate fi oprită pentru cei care au primit-o.</p>
              <RecipientList recipients={confirmation.recipients} unsubscribed={confirmation.unsubscribed} />
            </>
          ) : null
        }
        confirmLabel={`Trimite la ${persons(confirmation?.recipients.length ?? 0)}`}
        busy={busy === "start"}
        onConfirm={() => void start()}
        onClose={() => setConfirmation(null)}
      />
    </>
  );
}
