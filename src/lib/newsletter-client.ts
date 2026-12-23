import type { Issue, Progress } from "@/lib/newsletter";
import type { PeopleList, Person } from "@/lib/newsletter-audience";

/** Helpers for the newsletter page: requests, Romanian counts, search. */

export type Overview = {
  people: Person[];
  lists: PeopleList[];
  issues: Issue[];
  sender: { configured: boolean; from: string; replyTo: string };
};

/** What the parts of the page share. `run` shows progress and errors for one action at a time. */
export type PageProps = {
  data: Overview;
  busy: string;
  run: (kind: string, work: () => Promise<string | void>) => Promise<void>;
  load: () => Promise<Overview>;
};

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/newsletter${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string };
  if (res.status === 401) throw new Error("Sesiunea a expirat. Autentifică-te din nou.");
  if (!res.ok) throw new Error(data.message || "Ceva nu a mers. Încearcă din nou.");
  return data;
}

/** Romanian count: 1 abonat, 5 abonați, 25 de abonați. */
export function count(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const rest = n % 100;
  return n !== 0 && (rest === 0 || rest >= 20) ? `${n} de ${many}` : `${n} ${many}`;
}
export const persons = (n: number) => count(n, "persoană", "persoane");

export const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("ro-RO", { dateStyle: "medium" }) : "");

export function outcome(p: Progress): string {
  return [
    `trimisă la ${persons(p.sent)}`,
    p.failed ? count(p.failed, "adresă refuzată", "adrese refuzate") : "",
    p.unknown ? `${count(p.unknown, "trimitere nesigură", "trimiteri nesigure")}, nerepetate` : "",
    p.skipped ? count(p.skipped, "persoană dezabonată între timp", "persoane dezabonate între timp") : "",
  ].filter(Boolean).join(" · ");
}

export const campaignName = (i: { name: string; subject: string }) => i.name || i.subject || "Campanie fără nume";

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Finds „Ștefan” when someone types „stefan”, by name or address. */
export function matches(p: Person, search: string): boolean {
  const words = plain(search).split(/\s+/).filter(Boolean);
  const text = plain(`${p.name} ${p.email}`);
  return words.every((w) => text.includes(w));
}
