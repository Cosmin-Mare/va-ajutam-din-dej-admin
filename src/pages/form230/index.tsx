import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/components/AdminLayout";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import {
  FORM230_STATUS_LABEL,
  FORM230_STATUSES,
  form230TaxYear,
  type Form230Status,
} from "@/lib/form230-config";
import type { Form230ListRow } from "@/lib/form230-config";
import ui from "@/styles/ui.module.css";
import styles from "./form230.module.css";

async function downloadPost(url: string, body: object, fallbackName: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(j.message || "Export eșuat");
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition");
  const m = cd?.match(/filename="([^"]+)"/);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m?.[1] || fallbackName;
  a.click();
  URL.revokeObjectURL(a.href);
}

type Busy = "xml" | "zip" | "excel" | "status" | "delete" | null;

export default function Form230ListPage() {
  const defaultYear = form230TaxYear();
  const [taxYear, setTaxYear] = useState(defaultYear);
  const [status, setStatus] = useState<Form230Status | "all">("all");
  const [rows, setRows] = useState<Form230ListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [nrBorderou, setNrBorderou] = useState("1");
  const [busy, setBusy] = useState<Busy>(null);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ taxYear: String(taxYear), status });
      const res = await fetch(`/api/form230/list?${params}`);
      const data = (await res.json()) as { rows?: Form230ListRow[]; message?: string };
      if (!res.ok) throw new Error(data.message || "Nu am putut încărca formularele.");
      setRows(data.rows ?? []);
      setSelected({});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nu am putut încărca formularele.");
    } finally {
      setLoading(false);
    }
  }, [taxYear, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedIds = useMemo(
    () => Object.entries(selected).filter(([, v]) => v).map(([id]) => id),
    [selected]
  );
  const allOn = rows.length > 0 && selectedIds.length === rows.length;
  const someOn = selectedIds.length > 0 && !allOn;

  const yearOptions = [defaultYear + 1, defaultYear, defaultYear - 1, defaultYear - 2];

  const run = async (kind: Exclude<Busy, null>, fn: () => Promise<void>, done?: string) => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      await fn();
      if (done) setNotice(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operația a eșuat.");
    } finally {
      setBusy(null);
    }
  };

  const none = selectedIds.length === 0;
  const n = selectedIds.length;
  const nLabel = n === 1 ? "1 formular" : `${n} formulare`;
  const ticked = rows.filter((r) => selected[r.id]);
  const inAnaf = ticked.filter((r) => r.status === "inclus_in_borderou" || r.status === "depus_anaf").length;

  const remove = () =>
    run(
      "delete",
      async () => {
        try {
          const res = await fetch("/api/form230/delete", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: selectedIds }),
          });
          if (!res.ok) {
            const j = (await res.json().catch(() => ({}))) as { message?: string };
            throw new Error(j.message || "Ștergerea nu a reușit.");
          }
        } finally {
          setAsking(false);
        }
        await load();
      },
      n === 1 ? "1 formular șters definitiv." : `${nLabel} șterse definitiv.`
    );

  return (
    <AdminLayout title="Formular 230" bottomBar>
      <header className={ui.pageHeader}>
        <div className={ui.pageHeaderText}>
          <h1 className={ui.pageTitle}>
            Formular 230
            {!loading && !error ? (
              <span className={ui.pageTitleCount}>
                {rows.length === 1 ? "1 formular" : `${rows.length} formulare`}
              </span>
            ) : null}
          </h1>
          <p className={ui.pageLead}>
            Cererile de redirecționare primite pe site. CNP-ul e mascat în listă și apare întreg doar
            în detaliu și în exportul Excel, așa că tratează fișierele ca documente interne.
          </p>
        </div>
        <div className={styles.yearField}>
          <label htmlFor="taxYear" className={ui.label}>
            An fiscal
          </label>
          <select
            id="taxYear"
            className={ui.input}
            value={taxYear}
            onChange={(e) => setTaxYear(Number(e.target.value))}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className={styles.chips} role="group" aria-label="Filtrează după status">
        {(["all", ...FORM230_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`${styles.chip} ${status === s ? styles.chipOn : ""}`}
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
          >
            {s !== "all" ? <span className={`${styles.chipDot} ${styles[s]}`} aria-hidden /> : null}
            {s === "all" ? "Toate" : FORM230_STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {error ? (
        <div className={`${ui.banner} ${ui.bannerError} ${styles.message}`} role="alert">
          {error}
          <button type="button" className={ui.linkBtn} onClick={() => void load()}>
            Reîncearcă
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className={`${ui.banner} ${ui.bannerSuccess} ${styles.message}`} role="status">
          {notice}
        </div>
      ) : null}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.checkCol}>
                <input
                  type="checkbox"
                  checked={allOn}
                  ref={(el) => {
                    if (el) el.indeterminate = someOn;
                  }}
                  disabled={rows.length === 0}
                  onChange={(e) => {
                    const on = e.target.checked;
                    const next: Record<string, boolean> = {};
                    if (on) for (const r of rows) next[r.id] = true;
                    setSelected(next);
                  }}
                  aria-label="Selectează toate formularele"
                />
              </th>
              <th>Contribuabil</th>
              <th>CNP</th>
              <th>Localitate</th>
              <th>Durată</th>
              <th>Status</th>
              <th className={styles.right}>Primit</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className={styles.stateCell}>
                  <span className={ui.spinner} aria-hidden /> Se încarcă formularele…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.stateCell}>
                  {error
                    ? "Formularele nu s-au putut încărca."
                    : status === "all"
                    ? `Niciun formular primit pentru anul fiscal ${taxYear}.`
                    : `Niciun formular cu statusul „${FORM230_STATUS_LABEL[status]}” în ${taxYear}.`}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const on = Boolean(selected[r.id]);
                return (
                  <tr key={r.id} className={on ? styles.rowOn : undefined}>
                    <td className={styles.checkCol}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => setSelected((s) => ({ ...s, [r.id]: e.target.checked }))}
                        aria-label={`Selectează ${r.nume} ${r.prenume}`}
                      />
                    </td>
                    <td>
                      <Link href={`/form230/${r.id}`} className={styles.nameLink}>
                        {`${r.nume} ${r.prenume}`.trim() || "Fără nume"}
                      </Link>
                      {r.status === "cu_eroare" && r.errorNote ? (
                        <span className={styles.errorNote}>{r.errorNote}</span>
                      ) : null}
                    </td>
                    <td className={ui.mono}>{r.cnpMasked}</td>
                    <td>
                      {r.localitate}
                      {r.judet ? <span className={styles.dim}>, {r.judet}</span> : null}
                    </td>
                    <td>{r.durationYears === "1" ? "1 an" : "2 ani"}</td>
                    <td>
                      <span className={`${styles.badge} ${styles[r.status]}`}>
                        {FORM230_STATUS_LABEL[r.status]}
                      </span>
                    </td>
                    <td className={`${styles.right} ${styles.dim}`}>
                      {new Date(r.createdAt).toLocaleDateString("ro-RO")}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div
        className={`${styles.bulkBar} ${none ? styles.bulkBarIdle : ""}`}
        role="region"
        aria-label="Acțiuni pentru formularele selectate"
      >
        <div className={styles.bulkCount} role="status">
          {none ? (
            "Bifează formulare din tabel pentru export sau ștergere"
          ) : (
            <>
              <strong>{nLabel}</strong> selectate
              <button type="button" className={styles.bulkClear} onClick={() => setSelected({})}>
                Deselectează
              </button>
            </>
          )}
        </div>

        <div className={styles.bulkGroups}>
          <div className={styles.bulkGroup}>
            <label className={styles.borderou}>
              <span>Nr. borderou</span>
              <input
                value={nrBorderou}
                onChange={(e) => setNrBorderou(e.target.value)}
                inputMode="numeric"
                size={4}
              />
            </label>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnPrimary} ${ui.btnSm}`}
              disabled={busy != null || none}
              title="Descarcă fișierul XML pentru ANAF și marchează formularele ca incluse în borderou"
              onClick={() =>
                void run(
                  "xml",
                  async () => {
                    await downloadPost(
                      "/api/form230/export-xml",
                      { ids: selectedIds, nrBorderou, markIncluded: true },
                      "B230.xml"
                    );
                    await load();
                  },
                  `XML-ul B230 a fost descărcat; ${nLabel} marcate „Inclus în borderou”.`
                )
              }
            >
              {busy === "xml" ? <span className={ui.spinner} aria-hidden /> : <Icon name="download" size={16} />}
              XML B230
            </button>
          </div>

          <div className={styles.bulkGroup}>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSm} ${styles.darkBtn}`}
              disabled={busy != null || none}
              onClick={() =>
                void run("zip", () =>
                  downloadPost("/api/form230/export-zip", { ids: selectedIds }, "pdf.zip")
                )
              }
            >
              {busy === "zip" ? <span className={ui.spinner} aria-hidden /> : <Icon name="download" size={16} />}
              PDF-uri (ZIP)
            </button>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSm} ${styles.darkBtn}`}
              disabled={busy != null || none}
              onClick={() =>
                void run("excel", () =>
                  downloadPost("/api/form230/export-excel", { ids: selectedIds }, "formular230.xlsx")
                )
              }
            >
              {busy === "excel" ? <span className={ui.spinner} aria-hidden /> : <Icon name="download" size={16} />}
              Excel verificare
            </button>
          </div>

          <div className={styles.bulkGroup}>
            <label className={ui.srOnly} htmlFor="bulkStatus">
              Schimbă statusul formularelor selectate
            </label>
            <select
              id="bulkStatus"
              className={styles.darkSelect}
              disabled={busy != null || none}
              defaultValue=""
              onChange={(e) => {
                const next = e.target.value as Form230Status | "";
                e.target.value = "";
                if (!next) return;
                void run(
                  "status",
                  async () => {
                    const res = await fetch("/api/form230/status", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ids: selectedIds, status: next }),
                    });
                    if (!res.ok) throw new Error("Nu am putut actualiza statusul.");
                    await load();
                  },
                  `${nLabel} marcate „${FORM230_STATUS_LABEL[next]}”.`
                );
              }}
            >
              <option value="">Schimbă statusul…</option>
              {FORM230_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {FORM230_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.bulkGroup}>
            <button
              type="button"
              className={`${ui.btn} ${ui.btnSm} ${styles.darkBtn}`}
              disabled={busy != null || none}
              onClick={() => setAsking(true)}
            >
              <Icon name="trash" size={16} />
              Șterge
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={asking}
        title={n === 1 ? "Ștergi formularul?" : `Ștergi ${nLabel}?`}
        body={
          <>
            <ul className={styles.deleteList}>
              {ticked.map((r) => (
                <li key={r.id}>
                  <strong>{`${r.nume} ${r.prenume}`.trim() || "Fără nume"}</strong>, CNP terminat în{" "}
                  {r.cnpMasked.slice(-4)}, primit{" "}
                  {new Date(r.createdAt).toLocaleString("ro-RO", { dateStyle: "medium", timeStyle: "short" })}
                </li>
              ))}
            </ul>
            {inAnaf > 0 ? (
              <p>
                <strong>Atenție:</strong> {inAnaf === 1 ? "unul este deja inclus" : `${inAnaf} sunt deja incluse`} în
                borderou sau {inAnaf === 1 ? "depus" : "depuse"} la ANAF.
              </p>
            ) : null}
            <p>
              Se {n === 1 ? "șterge" : "șterg"} definitiv, cu PDF și semnătură, și nu mai{" "}
              {n === 1 ? "poate fi depus" : "pot fi depuse"} la ANAF. Copiile PDF din Google Drive rămân acolo.
            </p>
          </>
        }
        confirmLabel="Șterge definitiv"
        busy={busy === "delete"}
        onConfirm={() => void remove()}
        onClose={() => setAsking(false)}
      />
    </AdminLayout>
  );
}
