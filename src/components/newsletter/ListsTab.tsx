import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { PeopleList } from "@/lib/newsletter-audience";
import { api, persons, type Overview, type PageProps } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import PeoplePicker from "./PeoplePicker";
import styles from "./newsletter.module.css";

type Props = PageProps & { onData: (change: (d: Overview) => Overview) => void; onError: (message: string) => void };

export default function ListsTab({ data, busy, run, load, onData, onError }: Props) {
  const [newName, setNewName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const open = data.lists.find((l) => l.id === openId) ?? null;
  const active = new Set(data.people.filter((p) => p.status === "active").map((p) => p.id));
  const size = (l: PeopleList) => l.members.filter((m) => active.has(m)).length;

  const show = (id: string, itsName: string) => {
    setOpenId(id);
    setName(itsName);
  };

  const create = () =>
    run("list", async () => {
      const { id } = await api<{ id: string }>("/lists/save", { name: newName });
      await load();
      show(id, newName.trim());
      setNewName("");
      return "Am creat lista. Bifează acum persoanele.";
    });

  const rename = () =>
    run("list", async () => {
      await api("/lists/save", { id: openId, name });
      await load();
      return "Am schimbat numele listei.";
    });

  const remove = () =>
    run("list", async () => {
      setDeleting(false);
      await api("/lists/delete", { id: openId });
      setOpenId(null);
      await load();
      return "Am șters lista. Persoanele au rămas la Abonați.";
    });

  /** Each tick is saved at once. If that fails, the page goes back to what is saved. */
  const toggle = async (list: PeopleList, personId: string, on: boolean) => {
    const mark = (saving: boolean) =>
      setPending((s) => {
        const next = new Set(s);
        if (saving) next.add(personId);
        else next.delete(personId);
        return next;
      });
    const put = (member: boolean) =>
      onData((d) => ({
        ...d,
        lists: d.lists.map((l) =>
          l.id === list.id ? { ...l, members: [...l.members.filter((m) => m !== personId), ...(member ? [personId] : [])] } : l,
        ),
      }));
    mark(true);
    put(on);
    onError("");
    try {
      await api("/lists/member", { id: list.id, personId, on });
    } catch (e) {
      put(!on);
      onError(`Bifa nu s-a salvat. ${e instanceof Error ? e.message : ""}`);
    } finally {
      mark(false);
    }
  };

  return (
    <div className={styles.listColumns}>
      <section className={styles.listNav} aria-label="Listele tale">
        <form className={styles.inline} onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <input className={ui.input} aria-label="Numele listei noi" placeholder="De exemplu: Voluntari" required maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || !newName.trim()}>Creează lista</button>
        </form>
        {data.lists.length === 0 ? (
          <p className={ui.hint}>Nicio listă încă. O listă adună persoanele cărora le scrii des împreună.</p>
        ) : (
          <ul className={`${ui.panel} ${styles.listButtons}`}>
            {data.lists.map((l) => (
              <li key={l.id}>
                <button type="button" aria-pressed={l.id === openId} onClick={() => show(l.id, l.name)}>
                  <strong>{l.name}</strong>
                  <span className={styles.date}>{persons(size(l))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open ? (
        <section className={`${ui.panel} ${ui.panelPad} ${styles.editor}`} aria-label={`Lista ${open.name}`}>
          <form className={ui.field} onSubmit={(e) => { e.preventDefault(); void rename(); }}>
            <label className={ui.label} htmlFor="nl-list-name">Numele listei</label>
            <span className={styles.inline}>
              <input id="nl-list-name" className={ui.input} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== "" || !name.trim() || name.trim() === open.name}>Schimbă numele</button>
            </span>
          </form>
          <div className={ui.field}>
            <span className={ui.label}>Cine este pe listă <span className={ui.labelOptional}>({persons(size(open))}, bifele se salvează singure)</span></span>
            <PeoplePicker key={open.id} people={data.people} selected={new Set(open.members)} pending={pending} onToggle={(id, on) => void toggle(open, id, on)} />
          </div>
          <div className={styles.row}>
            <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} disabled={busy !== ""} onClick={() => setDeleting(true)}>Șterge lista</button>
          </div>
        </section>
      ) : data.lists.length > 0 ? (
        <p className={ui.hint}>Alege o listă ca să vezi cine este pe ea.</p>
      ) : null}

      <ConfirmDialog
        open={deleting && open !== null}
        title={`Ștergi lista „${open?.name}”?`}
        body="Persoanele rămân la Abonați. Ciornele care foloseau lista nu mai trimit la ea."
        confirmLabel="Șterge lista"
        onConfirm={() => void remove()}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
}
