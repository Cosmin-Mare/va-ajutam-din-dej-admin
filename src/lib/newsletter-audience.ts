/** Who a campaign goes to. No I/O, so the page's live count and the server's list match. */

export type Person = {
  /** Hash of the address, also for older sign-ups whose document has another id. */
  id: string;
  email: string;
  name: string;
  status: "active" | "unsubscribed";
  since: string | null;
  /** How someone added by hand agreed. Null for sign-ups on the site. */
  note: string | null;
};
export type PeopleList = { id: string; name: string; members: string[] };

/** `kind` says which ids count; the others are kept so switching back loses nothing. */
export type Audience = { kind: "all" | "lists" | "people"; listIds: string[]; personIds: string[] };

export const EVERYONE: Audience = { kind: "all", listIds: [], personIds: [] };

/** Everyone chosen, once each. Unsubscribed people are only reported, never recipients. */
export function resolveAudience<P extends Person>(audience: Audience, people: P[], lists: PeopleList[]): { recipients: P[]; unsubscribed: P[] } {
  const ids = new Set(
    audience.kind === "lists"
      ? lists.filter((l) => audience.listIds.includes(l.id)).flatMap((l) => l.members)
      : audience.personIds,
  );
  const chosen = audience.kind === "all" ? people : people.filter((p) => ids.has(p.id));
  return {
    recipients: chosen.filter((p) => p.status === "active"),
    unsubscribed: chosen.filter((p) => p.status !== "active"),
  };
}

export function audienceLabel(audience: Audience, lists: PeopleList[]): string {
  if (audience.kind === "all") return "Toți abonații";
  if (audience.kind === "people") return "Persoane alese";
  const names = lists.filter((l) => audience.listIds.includes(l.id)).map((l) => l.name);
  if (names.length === 0) return "Nicio listă";
  return `${names.length === 1 ? "Lista" : "Listele"} ${names.join(", ")}`;
}
