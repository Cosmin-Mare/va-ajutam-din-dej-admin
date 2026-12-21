import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import AdminLayout from "./AdminLayout";
import type { NavId } from "./AdminNav";
import Icon from "./Icon";
import ui from "@/styles/ui.module.css";
import styles from "./CreateDraft.module.css";

type Props = {
  title: string;
  lead: React.ReactNode;
  endpoint: string;
  body: object;
  editBase: string;
  back: { href: string; label: string };
  activeNav?: NavId;
  disabled?: boolean;
  failMessage: string;
};

/** "New X" page: one explicit click creates an empty record and opens its editor. */
export default function CreateDraft({
  title,
  lead,
  endpoint,
  body,
  editBase,
  back,
  activeNav,
  disabled,
  failMessage,
}: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const start = async () => {
    setCreating(true);
    setError("");
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = (await r.json().catch(() => ({}))) as { id?: number; message?: string };
      if (r.ok && d.id) {
        await router.push(`${editBase}${d.id}`);
        return;
      }
      setError(d.message || failMessage);
    } catch {
      setError("Eroare de rețea. Verifică conexiunea și încearcă din nou.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <AdminLayout title={title} activeNav={activeNav}>
      <div className={styles.wrap}>
        <Link href={back.href} className={styles.back}>
          <Icon name="back" size={18} />
          {back.label}
        </Link>
        <div className={`${ui.panel} ${styles.card}`}>
          <h1 className={styles.title}>{title}</h1>
          <div className={styles.lead}>{lead}</div>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnPrimary} ${styles.cta}`}
            onClick={() => void start()}
            disabled={creating || disabled}
          >
            {creating ? <span className={ui.spinner} aria-hidden /> : <Icon name="plus" size={18} />}
            {creating ? "Se deschide editorul…" : "Creează și deschide editorul"}
          </button>
          {error ? (
            <p className={`${ui.banner} ${ui.bannerError} ${styles.error}`} role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </AdminLayout>
  );
}
