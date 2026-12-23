import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import type { Person } from "@/lib/newsletter-audience";
import { api, day, matches, type PageProps } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import { PersonName } from "./PeoplePicker";
import styles from "./newsletter.module.css";

const NOBODY = { email: "", name: "", note: "" };

export default function PeopleTab({ data, busy, run, load }: PageProps) {
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState<typeof NOBODY | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const shown = data.people.filter((p) => matches(p, search));

  const add = () =>
    run("person", async () => {
      await api("/people/add", adding);
      const { email } = adding!;
      setAdding(null);
      await load();
      return `Am adăugat adresa ${email.trim()}.`;
    });

  const rename = () =>
    run("person", async () => {
      await api("/people/rename", renaming);
      setRenaming(null);
      await load();
    });

  const unsubscribe = () =>
    run("person", async () => {
      const { email } = removing!;
      setRemoving(null);
      await api("/people/unsubscribe", { email });
      await load();
      return `${email} nu mai primește newsletterul.`;
    });

  const origin = (p: Person) => (p.note === null ? "Abonare pe site" : `Adăugat de mână: ${p.note}`);
  const listsOf = (p: Person) => data.lists.filter((l) => l.members.includes(p.id));

  return (
    <>
      {adding ? (
        <form className={`${ui.panel} ${ui.panelPad} ${styles.addForm}`} aria-label="Adaugă o persoană" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-add-email">E-mail</label>
            <input id="nl-add-email" type="email" className={ui.input} required maxLength={254} autoFocus value={adding.email} onChange={(e) => setAdding({ ...adding, email: e.target.value })} />
          </div>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="nl-add-name">Nume <span className={ui.labelOptional}>(opțional)</span></label>
            <input id="nl-add-name" className={ui.input} maxLength={100} value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} />
          </div>
          <div className={`${ui.field} ${styles.wide}`}>
            <label className={ui.label} htmlFor="nl-add-note">Cum a fost de acord?</label>
            <input id="nl-add-note" className={ui.input} required minLength={3} maxLength={300} placeholder="De exemplu: a bifat pe fișa de voluntar, 12 decembrie 2026" value={adding.note} onChange={(e) => setAdding({ ...adding, note: e.target.value })} />
            <span className={ui.hint}>Adaugă doar persoane care ți-au spus că vor să primească noutăți pe e-mail.</span>
          </div>
          <div className={`${styles.row} ${styles.wide}`}>
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} disabled={busy !== ""}>Adaugă persoana</button>
            <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} onClick={() => setAdding(null)}>Anulează</button>
          </div>
        </form>
      ) : (
        <div className={styles.toolbar}>
          <input type="search" className={ui.input} aria-label="Caută o persoană" placeholder="Caută după nume sau adresă" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => setAdding(NOBODY)}>
            <Icon name="plus" />
            Adaugă o persoană
          </button>
        </div>
      )}

      {data.people.length === 0 ? (
        <p className={ui.hint}>Niciun abonat încă. Formularul este pe prima pagină a site-ului și la Noutăți.</p>
      ) : (
        <ul className={`${ui.panel} ${styles.list}`}>
          {shown.map((p) => (
            <li key={p.id}>
              {renaming?.id === p.id ? (
                <form className={styles.inline} onSubmit={(e) => { e.preventDefault(); void rename(); }}>
                  <input className={ui.input} aria-label={`Numele pentru ${p.email}`} maxLength={100} autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} />
                  <button type="submit" className={`${ui.btn} ${ui.btnSecondary}`} disabled={busy !== ""}>Salvează</button>
                  <button type="button" className={`${ui.btn} ${ui.btnQuiet}`} onClick={() => setRenaming(null)}>Anulează</button>
                </form>
              ) : (
                <>
                  <span className={styles.campaign}>
                    <PersonName person={p} />
                    <span className={styles.date}>{[origin(p), day(p.since)].filter(Boolean).join(" · ")}</span>
                    {listsOf(p).length > 0 ? (
                      <span className={styles.badges}>{listsOf(p).map((l) => <span key={l.id} className={`${ui.badge} ${ui.badgeTeal}`}>{l.name}</span>)}</span>
                    ) : null}
                  </span>
                  <span className={styles.actions}>
                    <button type="button" className={`${ui.btn} ${ui.btnQuiet} ${ui.btnSm}`} disabled={busy !== ""} aria-label={`${p.name ? "Schimbă numele" : "Adaugă un nume"} pentru ${p.email}`} onClick={() => setRenaming({ id: p.id, name: p.name })}>
                      {p.name ? "Schimbă numele" : "Adaugă nume"}
                    </button>
                    {p.status === "active" ? (
                      <button type="button" className={`${ui.btn} ${ui.btnQuiet} ${ui.btnSm}`} disabled={busy !== ""} aria-label={`Dezabonează ${p.email}`} onClick={() => setRemoving(p)}>Dezabonează</button>
                    ) : (
                      <span className={ui.badge}>Dezabonat</span>
                    )}
                  </span>
                </>
              )}
            </li>
          ))}
          {shown.length === 0 ? <li>Nu am găsit pe nimeni.</li> : null}
        </ul>
      )}

      <ConfirmDialog
        open={removing !== null}
        title="Dezabonezi persoana?"
        body={<><strong>{removing?.email}</strong> nu mai primește nicio campanie, orice listă ai alege. Se poate abona din nou doar de pe site.</>}
        confirmLabel="Dezabonează"
        onConfirm={() => void unsubscribe()}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}
