import Link from "next/link";
import type { AdminSaveStatus } from "@/hooks/useAdminAutosave";
import Icon from "./Icon";
import ui from "@/styles/ui.module.css";
import styles from "./EditorFrame.module.css";

export type EditorSaveState = {
  dirty: boolean;
  status: AdminSaveStatus;
  errorMessage: string;
  lastSavedAt: number | null;
  retry: () => void;
  /** True while a manual save is running. */
  manualBusy: boolean;
};

type Props = {
  section: { label: string; href: string };
  /** What is being edited, e.g. "Postare". Shown before the id. */
  kind: string;
  id: number;
  /** Live title of the record; falls back to `untitled`. */
  title: string;
  untitled: string;
  formId: string;
  save: EditorSaveState;
  newLinks?: { href: string; label: string }[];
  asideLabel: string;
  aside: React.ReactNode;
  children: React.ReactNode;
};

function formatSavedTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("ro-RO", { hour: "2-digit", minute: "2-digit" });
}

function SaveStatus({ save }: { save: EditorSaveState }) {
  const { status, dirty, errorMessage, lastSavedAt, retry } = save;
  if (status === "saving") {
    return (
      <span className={`${styles.status} ${styles.statusSaving}`} role="status">
        <span className={styles.dot} aria-hidden />
        Se salvează…
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className={`${styles.status} ${styles.statusError}`} role="alert">
        <span className={styles.dot} aria-hidden />
        Nu s-a salvat: {errorMessage}.{" "}
        <button type="button" className={ui.linkBtn} onClick={() => retry()}>
          Reîncearcă
        </button>
      </span>
    );
  }
  if (dirty) {
    return (
      <span className={`${styles.status} ${styles.statusDirty}`} role="status">
        <span className={styles.dot} aria-hidden />
        Modificări nesalvate
      </span>
    );
  }
  return (
    <span className={`${styles.status} ${styles.statusSaved}`} role="status">
      <Icon name="check" size={16} />
      {status === "saved" && lastSavedAt != null
        ? `Salvat la ${formatSavedTime(lastSavedAt)}`
        : "Totul e salvat"}
    </span>
  );
}

export default function EditorFrame({
  section,
  kind,
  id,
  title,
  untitled,
  formId,
  save,
  newLinks,
  asideLabel,
  aside,
  children,
}: Props) {
  const saving = save.manualBusy || save.status === "saving";
  const saveDisabled = saving || (!save.dirty && save.status !== "error");
  const shownTitle = title.trim() || untitled;

  return (
    <div className={styles.wrap}>
      <div className={styles.bar} role="region" aria-label="Salvare">
        <Link href={section.href} className={styles.back}>
          <Icon name="back" size={18} />
          {section.label}
        </Link>
        <div className={styles.barRight}>
          <SaveStatus save={save} />
          <button
            type="submit"
            form={formId}
            className={`${ui.btn} ${ui.btnPrimary} ${ui.btnSm}`}
            disabled={saveDisabled}
          >
            {saving ? "Se salvează…" : "Salvează acum"}
          </button>
        </div>
      </div>

      <header className={styles.head}>
        <p className={styles.kind}>
          {kind} <span className={styles.id}>#{id}</span>
        </p>
        <h1 className={`${styles.title} ${title.trim() ? "" : styles.titleEmpty}`}>{shownTitle}</h1>
        <p className={styles.autosaveNote}>
          Textul se salvează automat la câteva secunde după ce te oprești din scris.
          {newLinks && newLinks.length > 0 ? (
            <>
              {" "}
              {newLinks.map((l, i) => (
                <span key={l.href}>
                  {i > 0 ? " sau " : "Adaugă "}
                  <Link href={l.href}>{l.label}</Link>
                </span>
              ))}
              .
            </>
          ) : null}
        </p>
      </header>

      <div className={styles.grid}>
        <div className={`${ui.panel} ${styles.formPanel}`}>{children}</div>
        <aside className={`${ui.panel} ${styles.asidePanel}`} aria-label={asideLabel}>
          {aside}
        </aside>
      </div>
    </div>
  );
}
