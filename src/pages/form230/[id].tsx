import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import AdminLayout from "@/components/AdminLayout";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  FORM230_STATUS_LABEL,
  FORM230_STATUSES,
  type Form230Duration,
  type Form230Status,
} from "@/lib/form230-config";
import Icon from "@/components/Icon";
import ui from "@/styles/ui.module.css";
import styles from "./form230.module.css";

type Detail = {
  id: string;
  taxYear: number;
  nume: string;
  prenume: string;
  initiala: string;
  cnp: string;
  email: string;
  telefon: string;
  localitate: string;
  judet: string;
  strada: string;
  numar: string;
  durationYears: Form230Duration;
  consentAnafShare: boolean;
  consentNewsletter: boolean;
  signaturePng: string;
  status: Form230Status;
  errorNote: string;
  createdAt: string;
  hasPdf: boolean;
  driveFileId: string;
};

export default function Form230DetailPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : "";
  const [row, setRow] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/form230/get?id=${encodeURIComponent(id)}`);
      const data = (await res.json()) as Detail & { message?: string };
      if (cancelled) return;
      if (!res.ok) {
        setError(data.message || "Nu am găsit formularul.");
        return;
      }
      setRow(data);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const save = async () => {
    if (!row) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch("/api/form230/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          status: row.status,
          errorNote: row.errorNote,
          nume: row.nume,
          prenume: row.prenume,
          initiala: row.initiala,
          cnp: row.cnp,
          email: row.email,
          telefon: row.telefon,
          localitate: row.localitate,
          judet: row.judet,
          strada: row.strada,
          numar: row.numar,
          durationYears: row.durationYears,
          consentAnafShare: row.consentAnafShare,
        }),
      });
      if (!res.ok) {
        const j = (await res.json()) as { message?: string };
        throw new Error(j.message || "Salvarea a eșuat");
      }
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eroare");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!row) return;
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/form230/delete?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
      if (!res.ok) {
        const j = (await res.json()) as { message?: string };
        throw new Error(j.message || "Ștergerea nu a reușit.");
      }
      await router.push("/form230");
    } catch (e) {
      setAsking(false);
      setDeleting(false);
      setError(e instanceof Error ? e.message : "Ștergerea nu a reușit.");
    }
  };

  const set = (patch: Partial<Detail>) => {
    setSaved(false);
    setRow((r) => (r ? { ...r, ...patch } : r));
  };

  const text = (key: keyof Detail, label: string, opts?: { mono?: boolean; maxLength?: number; type?: string; wide?: boolean }) => (
    <div className={`${ui.field} ${opts?.wide ? styles.full : ""}`}>
      <label htmlFor={`f-${key}`} className={ui.label}>
        {label}
      </label>
      <input
        id={`f-${key}`}
        type={opts?.type ?? "text"}
        className={`${ui.input} ${opts?.mono ? ui.mono : ""}`}
        value={String(row?.[key] ?? "")}
        maxLength={opts?.maxLength}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Detail>)}
      />
    </div>
  );

  const fullName = row ? `${row.nume} ${row.prenume}`.trim() : "";

  return (
    <AdminLayout title={fullName || "Formular 230"} activeNav="form230">
      <div className={styles.detailBar}>
        <Link href="/form230" className={styles.back}>
          <Icon name="back" size={18} />
          Toate formularele
        </Link>
        {row ? (
          <div className={styles.detailBarRight}>
            {saved ? (
              <span className={styles.savedNote} role="status">
                <Icon name="check" size={16} />
                Salvat
              </span>
            ) : null}
            {row.hasPdf ? (
              <a
                className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`}
                href={`/api/form230/pdf?id=${encodeURIComponent(row.id)}`}
              >
                <Icon name="download" size={16} />
                PDF
              </a>
            ) : null}
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`}
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              <Icon name="trash" size={16} />
              Șterge
            </button>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnPrimary} ${ui.btnSm}`}
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? <span className={ui.spinner} aria-hidden /> : null}
              {busy ? "Se salvează…" : "Salvează modificările"}
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className={`${ui.banner} ${ui.bannerError} ${styles.message}`} role="alert">
          {error}
        </div>
      ) : null}

      {!row ? (
        !error ? (
          <p className={styles.stateCell} role="status">
            <span className={ui.spinner} aria-hidden /> Se încarcă formularul…
          </p>
        ) : null
      ) : (
        <>
          <header className={styles.detailHead}>
            <h1 className={ui.pageTitle}>{fullName || "Fără nume"}</h1>
            <div className={styles.detailMeta}>
              <span className={`${styles.badge} ${styles[row.status]}`}>
                {FORM230_STATUS_LABEL[row.status]}
              </span>
              <span>Anul fiscal {row.taxYear}</span>
              <span>Primit {new Date(row.createdAt).toLocaleString("ro-RO", { dateStyle: "medium", timeStyle: "short" })}</span>
              <span>Newsletter: {row.consentNewsletter ? "da" : "nu"}</span>
            </div>
          </header>

          <div className={styles.detailGrid}>
            <div className={styles.detailMain}>
              <section className={`${ui.panel} ${styles.fieldset}`} aria-labelledby="sec-status">
                <h2 id="sec-status" className={styles.fieldsetTitle}>
                  Verificare
                </h2>
                <div className={styles.grid}>
                  <div className={ui.field}>
                    <label htmlFor="f-status" className={ui.label}>
                      Status
                    </label>
                    <select
                      id="f-status"
                      className={ui.input}
                      value={row.status}
                      onChange={(e) => set({ status: e.target.value as Form230Status })}
                    >
                      {FORM230_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {FORM230_STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={ui.field}>
                    <label htmlFor="f-duration" className={ui.label}>
                      Durata redirecționării
                    </label>
                    <select
                      id="f-duration"
                      className={ui.input}
                      value={row.durationYears}
                      onChange={(e) => set({ durationYears: e.target.value as Form230Duration })}
                    >
                      <option value="1">1 an</option>
                      <option value="2">2 ani</option>
                    </select>
                  </div>
                  <div className={`${ui.field} ${styles.full}`}>
                    <label htmlFor="f-errorNote" className={ui.label}>
                      Notă eroare <span className={ui.labelOptional}>(apare în listă)</span>
                    </label>
                    <input
                      id="f-errorNote"
                      className={ui.input}
                      value={row.errorNote}
                      placeholder="ex. CNP invalid, adresă incompletă"
                      onChange={(e) => set({ errorNote: e.target.value })}
                    />
                  </div>
                  <label className={`${ui.check} ${styles.full}`}>
                    <input
                      type="checkbox"
                      checked={row.consentAnafShare}
                      onChange={(e) => set({ consentAnafShare: e.target.checked })}
                    />
                    Acord ca ANAF să comunice datele de identificare către asociație
                  </label>
                </div>
              </section>

              <section className={`${ui.panel} ${styles.fieldset}`} aria-labelledby="sec-person">
                <h2 id="sec-person" className={styles.fieldsetTitle}>
                  Contribuabil
                </h2>
                <div className={styles.grid}>
                  {text("nume", "Nume")}
                  {text("prenume", "Prenume")}
                  {text("initiala", "Inițiala tatălui", { maxLength: 2 })}
                  {text("cnp", "CNP", { mono: true })}
                  {text("email", "Email", { type: "email" })}
                  {text("telefon", "Telefon", { type: "tel" })}
                </div>
              </section>

              <section className={`${ui.panel} ${styles.fieldset}`} aria-labelledby="sec-address">
                <h2 id="sec-address" className={styles.fieldsetTitle}>
                  Adresă
                </h2>
                <div className={styles.grid}>
                  {text("strada", "Strada")}
                  {text("numar", "Număr")}
                  {text("localitate", "Localitate")}
                  {text("judet", "Județ")}
                </div>
              </section>
            </div>

            <aside className={`${ui.panel} ${styles.fieldset} ${styles.sigPanel}`} aria-labelledby="sec-sig">
              <h2 id="sec-sig" className={styles.fieldsetTitle}>
                Semnătură
              </h2>
              {row.signaturePng ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.sig} src={row.signaturePng} alt="Semnătura contribuabilului" />
              ) : (
                <p className={`${ui.banner} ${ui.bannerError}`}>
                  Lipsește semnătura. Fără ea formularul nu poate fi depus la ANAF.
                </p>
              )}
            </aside>
          </div>

          <ConfirmDialog
            open={asking}
            title="Ștergi formularul?"
            body={
              <>
                <p>
                  <strong>{fullName || "Fără nume"}</strong>, CNP terminat în {row.cnp.slice(-4)}, primit{" "}
                  {new Date(row.createdAt).toLocaleString("ro-RO", { dateStyle: "medium", timeStyle: "short" })}.
                </p>
                {row.status === "inclus_in_borderou" || row.status === "depus_anaf" ? (
                  <p>
                    <strong>Atenție:</strong> are statusul „{FORM230_STATUS_LABEL[row.status]}”.
                  </p>
                ) : null}
                <p>
                  Se șterge definitiv, cu PDF și semnătură, și nu mai poate fi depus la ANAF.
                  {row.driveFileId ? " Copia PDF din Google Drive rămâne acolo." : ""}
                </p>
              </>
            }
            confirmLabel="Șterge definitiv"
            busy={deleting}
            onConfirm={() => void remove()}
            onClose={() => setAsking(false)}
          />
        </>
      )}
    </AdminLayout>
  );
}
