import Link from "next/link";
import { useId } from "react";
import { resolveAudience, type Audience, type PeopleList, type Person } from "@/lib/newsletter-audience";
import { count, persons } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import PeoplePicker, { PersonName } from "./PeoplePicker";
import styles from "./newsletter.module.css";

const KINDS: { kind: Audience["kind"]; label: string }[] = [
  { kind: "all", label: "Tuturor abonaților" },
  { kind: "lists", label: "Unor liste" },
  { kind: "people", label: "Aleg persoane" },
];

/** Everyone who will get it, and who is left out because they unsubscribed. */
export function RecipientList({ recipients, unsubscribed }: { recipients: Person[]; unsubscribed: Person[] }) {
  return (
    <>
      <ul className={styles.names} tabIndex={0} aria-label="Cine primește">
        {recipients.map((p) => <li key={p.id}><PersonName person={p} /></li>)}
      </ul>
      {unsubscribed.length > 0 ? (
        <details className={styles.excluded}>
          <summary>{count(unsubscribed.length, "persoană dezabonată nu primește", "persoane dezabonate nu primesc")}</summary>
          <ul className={styles.names}>{unsubscribed.map((p) => <li key={p.id}><PersonName person={p} /></li>)}</ul>
        </details>
      ) : null}
    </>
  );
}

type Props = { audience: Audience; people: Person[]; lists: PeopleList[]; onChange: (next: Audience) => void };

const toggled = (ids: string[], id: string, on: boolean) => (on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id));

export default function AudienceField({ audience, people, lists, onChange }: Props) {
  const radio = useId();
  const active = new Set(people.filter((p) => p.status === "active").map((p) => p.id));
  const result = resolveAudience(audience, people, lists);

  /** What there is to tick for a choice. It opens right under that choice. */
  const options = (kind: Audience["kind"]) => {
    if (kind === "people") {
      return <PeoplePicker people={people} selected={new Set(audience.personIds)} onToggle={(id, on) => onChange({ ...audience, personIds: toggled(audience.personIds, id, on) })} />;
    }
    if (kind === "all") return null;
    if (lists.length === 0) {
      return <p className={ui.hint}>Nu ai încă nicio listă. <Link className={ui.linkBtn} href="/newsletter?tab=liste">Creează una la Liste</Link></p>;
    }
    return (
      <ul className={styles.choices}>
        {lists.map((l) => (
          <li key={l.id}>
            <label className={ui.check}>
              <input type="checkbox" checked={audience.listIds.includes(l.id)} onChange={(e) => onChange({ ...audience, listIds: toggled(audience.listIds, l.id, e.target.checked) })} />
              <span>{l.name} <span className={styles.date}>{persons(l.members.filter((m) => active.has(m)).length)}</span></span>
            </label>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div className={styles.audience}>
      <fieldset className={styles.kinds}>
        <legend className={ui.srOnly}>Cui trimiți?</legend>
        {KINDS.map(({ kind, label }) => (
          <div key={kind} className={styles.kind}>
            <label className={ui.check}>
              <input type="radio" name={radio} checked={audience.kind === kind} onChange={() => onChange({ ...audience, kind })} />
              {label}
            </label>
            {audience.kind === kind ? options(kind) : null}
          </div>
        ))}
      </fieldset>

      {result.recipients.length > 0 ? (
        <details className={styles.who}>
          <summary><strong>{persons(result.recipients.length)}</strong> · Vezi cine primește</summary>
          <RecipientList {...result} />
        </details>
      ) : (
        <p className={ui.hint}>Încă nu primește nimeni.</p>
      )}
    </div>
  );
}
