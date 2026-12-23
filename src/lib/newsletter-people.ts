import { createHash, randomBytes } from "node:crypto";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import type { PeopleList, Person } from "@/lib/newsletter-audience";

/**
 * Subscribers live in the collection the public site writes (its `src/lib/newsletter.ts`):
 * one document per address, whose id is a hash of the address. Older sign-ups have random
 * ids and no status; they count as subscribed until a hashed document exists.
 *
 * Lists hold those hashes, so an older sign-up can be on a list too. Being on a list never
 * makes someone a recipient: the subscriber's own status decides.
 */

/** A message meant for the person using the admin. */
export class NewsletterError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const db = () => getFirestore(getAdminApp());
export const subscribersCol = () => db().collection(process.env.FIRESTORE_NEWSLETTER_COLLECTION?.trim() || "newsletter_emails");
const listsCol = () => db().collection(process.env.FIRESTORE_NEWSLETTER_LISTS_COLLECTION?.trim() || "newsletter_lists");

/** Same rule as on the public site. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@<>()",;:\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z0-9-]{2,}$/.test(email) ? email : null;
}

export function subscriberId(email: string): string {
  return createHash("sha256").update(email).digest("hex");
}

export const isPersonId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
export const isDocId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9]{10,40}$/.test(v);

/** One line of text, or an error the page can show. */
export function line(raw: unknown, max: number, tooLong: string): string {
  const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (text.length > max) throw new NewsletterError(tooLong);
  return text;
}

/* ---------- People ---------- */

export type PersonRow = Person & { token: string | null; saved: boolean; createdAt: Timestamp | null };

export async function loadPeople(): Promise<PersonRow[]> {
  const snap = await subscribersCol().get();
  const rows = new Map<string, PersonRow>();
  for (const d of snap.docs) {
    const email = normalizeEmail(d.get("email"));
    if (!email) continue;
    const id = subscriberId(email);
    const saved = d.id === id;
    const known = rows.get(id);
    if (known?.saved && !saved) continue;
    const createdAt = d.get("createdAt") instanceof Timestamp ? (d.get("createdAt") as Timestamp) : null;
    const token: unknown = d.get("token");
    rows.set(id, {
      id,
      email,
      name: String(d.get("name") ?? ""),
      note: d.get("source") === "admin" ? String(d.get("consentNote") ?? "") : null,
      saved,
      createdAt,
      since: createdAt?.toDate().toISOString() ?? null,
      status: saved && d.get("status") === "unsubscribed" ? "unsubscribed" : "active",
      token: saved && typeof token === "string" ? token : null,
    });
  }
  return Array.from(rows.values()).sort((a, b) => (b.since ?? "").localeCompare(a.since ?? ""));
}

/** What the page may see: never the unsubscribe token. */
export const toPerson = ({ id, email, name, status, since, note }: PersonRow): Person => ({ id, email, name, status, since, note });

export async function listPeople(): Promise<Person[]> {
  return (await loadPeople()).map(toPerson);
}

const newToken = () => randomBytes(24).toString("hex");

/** Gives an older sign-up its own document and token. An existing token is in emails already sent, so it stays. */
export async function ensureSaved(p: PersonRow): Promise<void> {
  if (p.token) return;
  const ref = subscribersCol().doc(p.id);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.get("token")) return;
    if (snap.exists) tx.update(ref, { token: newToken() });
    else tx.create(ref, { email: p.email, status: "active", source: "website", createdAt: p.createdAt, token: newToken() });
  });
}

/** For someone who agreed in person, by phone or on paper. It never brings back someone who unsubscribed. */
export async function addPerson(input: { email?: unknown; name?: unknown; note?: unknown }): Promise<void> {
  const email = normalizeEmail(input.email);
  if (!email) throw new NewsletterError("Scrie o adresă de e-mail corectă.");
  const name = line(input.name, 100, "Numele poate avea cel mult 100 de caractere.");
  const note = line(input.note, 300, "Nota poate avea cel mult 300 de caractere.");
  if (note.length < 3) throw new NewsletterError("Scrie cum a fost de acord să primească e-mailuri.");
  const known = (await loadPeople()).find((p) => p.email === email);
  const ref = subscribersCol().doc(subscriberId(email));
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.get("status") === "unsubscribed") {
      throw new NewsletterError("Persoana s-a dezabonat. Se poate abona din nou doar ea, de pe site.", 409);
    }
    if (snap.exists || known) throw new NewsletterError("Adresa este deja la Abonați.", 409);
    tx.create(ref, {
      email,
      name,
      status: "active",
      source: "admin",
      consentNote: note,
      consentAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      token: newToken(),
    });
  });
}

export async function renamePerson(id: unknown, raw: unknown): Promise<void> {
  const name = line(raw, 100, "Numele poate avea cel mult 100 de caractere.");
  const person = (await loadPeople()).find((p) => p.id === id);
  if (!person) throw new NewsletterError("Adresa nu este în listă.", 404);
  await ensureSaved(person);
  await subscribersCol().doc(person.id).update({ name });
}

/** For someone who asks by phone or email to be taken off the list. */
export async function unsubscribeByAdmin(raw: unknown): Promise<void> {
  const email = normalizeEmail(raw);
  const row = email && (await loadPeople()).find((s) => s.email === email);
  if (!row) throw new NewsletterError("Adresa nu este în listă.", 404);
  await subscribersCol().doc(row.id).set(
    {
      email: row.email,
      status: "unsubscribed",
      unsubscribedAt: FieldValue.serverTimestamp(),
      ...(row.saved ? {} : { createdAt: row.createdAt, source: "website" }),
    },
    { merge: true },
  );
}

/* ---------- Lists ---------- */

const NO_LIST = "Lista nu mai există.";

function listRef(id: unknown) {
  if (!isDocId(id)) throw new NewsletterError(NO_LIST, 404);
  return listsCol().doc(id);
}

export async function listLists(): Promise<PeopleList[]> {
  const snap = await listsCol().get();
  return snap.docs
    .map((d) => ({ id: d.id, name: String(d.get("name") ?? ""), members: (d.get("members") as string[] | undefined) ?? [] }))
    .sort((a, b) => a.name.localeCompare(b.name, "ro"));
}

/** Creates a list, or renames the one with this id. */
export async function saveList(input: { id?: unknown; name?: unknown }): Promise<{ id: string }> {
  const name = line(input.name, 60, "Numele listei poate avea cel mult 60 de caractere.");
  if (!name) throw new NewsletterError("Scrie un nume pentru listă.");
  const ref = input.id ? listRef(input.id) : listsCol().doc();
  await db().runTransaction(async (tx) => {
    const all = await tx.get(listsCol());
    if (input.id && !all.docs.some((d) => d.id === ref.id)) throw new NewsletterError(NO_LIST, 404);
    const same = (d: { id: string; get(field: string): unknown }) =>
      d.id !== ref.id && String(d.get("name")).toLocaleLowerCase("ro") === name.toLocaleLowerCase("ro");
    if (all.docs.some(same)) throw new NewsletterError("Ai deja o listă cu acest nume.", 409);
    tx.set(ref, { name, ...(input.id ? {} : { members: [], createdAt: FieldValue.serverTimestamp() }) }, { merge: true });
  });
  return { id: ref.id };
}

export async function deleteList(id: unknown): Promise<void> {
  await listRef(id).delete();
}

const NOT_FOUND = 5;

/** One tick at a time, so two people ticking at once don't undo each other. */
export async function setListMember(id: unknown, personId: unknown, on: unknown): Promise<void> {
  if (!isPersonId(personId)) throw new NewsletterError("Adresa nu este în listă.", 404);
  await listRef(id)
    .update({ members: on === true ? FieldValue.arrayUnion(personId) : FieldValue.arrayRemove(personId) })
    .catch((e: { code?: number }) => {
      throw e.code === NOT_FOUND ? new NewsletterError(NO_LIST, 404) : e;
    });
}
