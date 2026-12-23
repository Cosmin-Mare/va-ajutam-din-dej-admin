import { useEffect, useState } from "react";
import type { Issue, RecipientState, ResultRow } from "@/lib/newsletter";
import { api, day, outcome, type PageProps } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import { PersonName } from "./PeoplePicker";
import styles from "./newsletter.module.css";

const STATE: Record<RecipientState, { label: string; tone: string }> = {
  failed: { label: "Adresă refuzată", tone: ui.badgePink },
  unknown: { label: "Nesigur, nerepetat", tone: ui.badgePink },
  skipped: { label: "Dezabonat între timp", tone: "" },
  pending: { label: "Urmează", tone: "" },
  sending: { label: "Urmează", tone: "" },
  sent: { label: "Trimis", tone: ui.badgeGreen },
};
/** Problems first: they are what someone opens this list for. */
const ORDER = Object.keys(STATE) as RecipientState[];

type Props = Pick<PageProps, "data" | "busy" | "run"> & { issue: Issue; sending: boolean; onContinue: () => void };

/** A campaign that started: who got it, and what was in it. */
export default function CampaignResult({ issue, data, busy, run, sending, onContinue }: Props) {
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const p = issue.progress!;
  const done = Math.max(0, issue.total - p.pending);

  // Read again when sending stops, not after every few emails.
  useEffect(() => {
    if (sending) return;
    let gone = false;
    api<{ rows: ResultRow[] }>(`/result?id=${issue.id}`)
      .then((r) => { if (!gone) { setRows(r.rows); setError(""); } })
      .catch((e: Error) => { if (!gone) setError(e.message); });
    return () => { gone = true; };
  }, [issue.id, issue.status, p.pending, sending]);

  return (
    <div className={styles.columns}>
      <section className={`${ui.panel} ${ui.panelPad} ${styles.sending}`} aria-label="Rezultat">
        <h2 className={ui.panelTitle}>Rezultat</h2>
        <p>{issue.sentTo}{issue.sentAt ? ` · ${day(issue.sentAt)}` : ""}</p>
        {issue.status === "sent" ? (
          <p>{outcome(p).replace(/^t/, "T")}.</p>
        ) : (
          <>
            <p role="status">{sending ? "Se trimite" : "Trimiterea s-a oprit"}: {done} din {issue.total}</p>
            <progress className={styles.progress} max={Math.max(1, issue.total)} value={done} aria-label="Cât s-a trimis" />
            {sending ? (
              <p className={ui.hint}>Ține pagina deschisă până se termină.</p>
            ) : (
              <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} disabled={busy !== "" || !data.sender.configured} onClick={onContinue}>
                Continuă trimiterea
              </button>
            )}
            <p className={ui.hint}>Cine a primit-o deja nu o primește din nou.</p>
          </>
        )}
        {error ? <p className={styles.saveError} role="alert">{error}</p> : null}
        {rows && !sending ? (
          <ul className={`${styles.names} ${styles.result}`} tabIndex={0} aria-label="Cine a primit campania">
            {[...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((r) => (
              <li key={r.email}>
                <PersonName person={r} />
                <span className={`${ui.badge} ${STATE[r.state].tone}`}>{STATE[r.state].label}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <section className={`${ui.panel} ${ui.panelPad} ${styles.review} ${styles.step}`} aria-label="Mesajul">
        <h2 className={ui.panelTitle}>{issue.subject}</h2>
        {preview ? (
          <iframe className={styles.preview} title="Previzualizare e-mail" sandbox="" srcDoc={preview} />
        ) : (
          <button
            type="button"
            className={`${ui.btn} ${ui.btnSecondary}`}
            disabled={busy !== ""}
            onClick={() => run("preview", async () => setPreview((await api<{ html: string }>(`/preview?id=${issue.id}`)).html))}
          >
            Vezi mesajul
          </button>
        )}
      </section>
    </div>
  );
}
