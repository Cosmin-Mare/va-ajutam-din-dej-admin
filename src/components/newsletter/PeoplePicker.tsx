import { useState } from "react";
import type { Person } from "@/lib/newsletter-audience";
import { matches } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import styles from "./newsletter.module.css";

/** Name first when there is one, address always: two people can share a name. */
export function PersonName({ person }: { person: Pick<Person, "name" | "email"> }) {
  return (
    <span className={styles.person}>
      {person.name ? <strong>{person.name}</strong> : null}
      <span className={person.name ? styles.date : undefined}>{person.email}</span>
    </span>
  );
}

type Props = {
  people: Person[];
  selected: ReadonlySet<string>;
  /** People whose tick is being saved. */
  pending?: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
};

/** Search and tick. Unsubscribed people show only if already ticked, so they can be taken off. */
export default function PeoplePicker({ people, selected, pending, onToggle }: Props) {
  const [search, setSearch] = useState("");
  // Whoever was ticked when this opened comes first. Fixed, so rows don't jump while ticking.
  const [first] = useState(selected);
  const offered = people.filter((p) => p.status === "active" || selected.has(p.id));
  const shown = offered
    .filter((p) => matches(p, search))
    .sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));

  if (offered.length === 0) return <p className={ui.hint}>Nu ai încă niciun abonat.</p>;
  return (
    <div className={styles.picker}>
      <input type="search" className={ui.input} aria-label="Caută o persoană" placeholder="Caută după nume sau adresă" value={search} onChange={(e) => setSearch(e.target.value)} />
      <ul>
        {shown.map((p) => (
          <li key={p.id}>
            <label className={ui.check}>
              <input type="checkbox" checked={selected.has(p.id)} disabled={pending?.has(p.id)} onChange={(e) => onToggle(p.id, e.target.checked)} />
              <PersonName person={p} />
            </label>
            {p.status === "active" ? null : <span className={ui.badge}>Dezabonat, nu primește</span>}
          </li>
        ))}
        {shown.length === 0 ? <li className={ui.hint}>Nu am găsit pe nimeni.</li> : null}
      </ul>
    </div>
  );
}
