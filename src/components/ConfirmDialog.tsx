import { useEffect, useId, useRef } from "react";
import ui from "@/styles/ui.module.css";
import styles from "./ConfirmDialog.module.css";

type Props = {
  open: boolean;
  title: string;
  body?: React.ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** Modal confirmation built on <dialog>: focus trap and Escape come from the browser. */
export default function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      cancelRef.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
    >
      <div className={styles.inner}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {body ? <div className={styles.body}>{body}</div> : null}
        <div className={styles.actions}>
          <button
            ref={cancelRef}
            type="button"
            className={`${ui.btn} ${ui.btnSecondary}`}
            onClick={onClose}
            disabled={busy}
          >
            Anulează
          </button>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnDanger}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <span className={ui.spinner} aria-hidden /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
