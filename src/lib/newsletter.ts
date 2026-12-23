import { createHash, randomBytes } from "node:crypto";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { adminGetPost } from "@/lib/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import { renderIssue, SITE_URL, unsubscribeUrl, type IssueContent, type NewsletterPost } from "@/lib/newsletter-email";
import { classifyFailure, failureLabel, type Mailer } from "@/lib/newsletter-mail";

/**
 * Subscribers live in the collection the public site writes (its `src/lib/newsletter.ts`):
 * one document per address, whose id is a hash of the address. Older sign-ups have random
 * ids and no status; they count as subscribed until a hashed document exists.
 *
 * An issue goes draft → sending → sent. Its `recipients` are fixed when sending starts, and
 * each one is claimed before the email leaves, so nobody gets the same issue twice even if
 * two tabs send at once or a request dies half way.
 */

export type IssueStatus = "draft" | "sending" | "sent";
export type Issue = IssueContent & {
  id: string;
  status: IssueStatus;
  tested: boolean;
  updatedAt: string | null;
  sentAt: string | null;
  total: number;
  progress: Progress | null;
};
export type Progress = { pending: number; sent: number; failed: number; unknown: number; skipped: number };
export type Subscriber = { email: string; status: "active" | "unsubscribed"; since: string | null };

/** A message meant for the person using the admin. */
export class NewsletterError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const MAX_POSTS = 6;
const MAX_ATTEMPTS = 3;
/** Longer than a send request can live, so a claim this old belongs to one that died. */
const CLAIM_EXPIRES_MS = 3 * 60_000;

const db = () => getFirestore(getAdminApp());
const subscribersCol = () => db().collection(process.env.FIRESTORE_NEWSLETTER_COLLECTION?.trim() || "newsletter_emails");
const issuesCol = () => db().collection(process.env.FIRESTORE_NEWSLETTER_ISSUES_COLLECTION?.trim() || "newsletter_issues");

const iso = (v: unknown): string | null => (v instanceof Timestamp ? v.toDate().toISOString() : null);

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

type SubscriberRow = Subscriber & { id: string; token: string | null; saved: boolean; createdAt: Timestamp | null };

async function loadSubscribers(): Promise<SubscriberRow[]> {
  const snap = await subscribersCol().get();
  const rows = new Map<string, SubscriberRow>();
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
      saved,
      createdAt,
      since: iso(createdAt),
      status: saved && d.get("status") === "unsubscribed" ? "unsubscribed" : "active",
      token: saved && typeof token === "string" ? token : null,
    });
  }
  return Array.from(rows.values()).sort((a, b) => (b.since ?? "").localeCompare(a.since ?? ""));
}

export async function listSubscribers(): Promise<Subscriber[]> {
  return (await loadSubscribers()).map(({ email, status, since }) => ({ email, status, since }));
}

/** For someone who asks by phone or email to be taken off the list. */
export async function unsubscribeByAdmin(raw: unknown): Promise<void> {
  const email = normalizeEmail(raw);
  const row = email && (await loadSubscribers()).find((s) => s.email === email);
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

/* ---------- Issues ---------- */

function contentHash(c: IssueContent): string {
  return createHash("sha256").update(JSON.stringify([c.subject, c.body, c.posts])).digest("hex");
}

function content(d: DocumentSnapshot): IssueContent {
  return {
    subject: String(d.get("subject") ?? ""),
    body: String(d.get("body") ?? ""),
    posts: (d.get("posts") as NewsletterPost[] | undefined) ?? [],
  };
}

async function progress(ref: DocumentReference): Promise<Progress> {
  const count = async (states: string[]) =>
    (await ref.collection("recipients").where("state", "in", states).count().get()).data().count;
  const [pending, sent, failed, unknown, skipped] = await Promise.all([
    count(["pending", "sending"]),
    count(["sent"]),
    count(["failed"]),
    count(["unknown"]),
    count(["skipped"]),
  ]);
  return { pending, sent, failed, unknown, skipped };
}

async function toIssue(d: DocumentSnapshot): Promise<Issue> {
  const c = content(d);
  const status = d.get("status") as IssueStatus;
  return {
    ...c,
    id: d.id,
    status,
    tested: d.get("testedHash") === contentHash(c),
    updatedAt: iso(d.get("updatedAt")),
    sentAt: iso(d.get("sentAt")),
    total: Number(d.get("total") ?? 0),
    progress: status === "draft" ? null : ((d.get("result") as Progress | undefined) ?? (await progress(d.ref))),
  };
}

function issueRef(id: unknown): DocumentReference {
  if (typeof id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(id)) throw new NewsletterError("Newsletterul nu există.", 404);
  return issuesCol().doc(id);
}

async function issueSnap(id: unknown): Promise<DocumentSnapshot> {
  const snap = await issueRef(id).get();
  if (!snap.exists) throw new NewsletterError("Newsletterul nu există.", 404);
  return snap;
}

export async function listIssues(): Promise<Issue[]> {
  const snap = await issuesCol().orderBy("updatedAt", "desc").limit(50).get();
  return Promise.all(snap.docs.map(toIssue));
}

function excerpt(raw: string): string {
  const text = raw.replace(/<[^>]*>/g, " ").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (text.length <= 180) return text;
  return `${text.slice(0, 180).replace(/\s+\S*$/, "")}…`;
}

/** Photos go through the site's image proxy, which shrinks them. */
function emailImage(url: string | undefined): string | null {
  const m = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?]+)/.exec(url ?? "");
  if (!m) return null;
  const path = decodeURIComponent(m[1]).split("/").map(encodeURIComponent).join("/");
  return `${SITE_URL}/api/media/${path}?w=960`;
}

async function loadPosts(ids: unknown): Promise<NewsletterPost[]> {
  if (!Array.isArray(ids)) return [];
  const unique = Array.from(new Set(ids.map(Number))).filter((n) => Number.isInteger(n) && n > 0);
  if (unique.length > MAX_POSTS) throw new NewsletterError(`Poți adăuga cel mult ${MAX_POSTS} noutăți.`);
  const posts = await Promise.all(unique.map((id) => adminGetPost(id)));
  return posts.flatMap((p) =>
    p
      ? [{
          id: p.id,
          title: p.title.normalize("NFKC").replace(/\s+/g, " ").trim(),
          excerpt: excerpt(p.content),
          url: `${SITE_URL}/noutate/${p.id}`,
          imageUrl: emailImage(p.thumbnailUrl),
        }]
      : [],
  );
}

export async function saveDraft(input: { id?: unknown; subject?: unknown; body?: unknown; postIds?: unknown }): Promise<Issue> {
  const subject = String(input.subject ?? "").replace(/\s+/g, " ").trim();
  const body = String(input.body ?? "").trim();
  if (subject.length > 150) throw new NewsletterError("Subiectul poate avea cel mult 150 de caractere.");
  if (body.length > 20_000) throw new NewsletterError("Mesajul este prea lung.");
  const posts = await loadPosts(input.postIds);
  const ref = input.id ? issueRef(input.id) : issuesCol().doc();
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.id && !snap.exists) throw new NewsletterError("Newsletterul nu există.", 404);
    if (snap.exists && snap.get("status") !== "draft") throw new NewsletterError("Newsletterul a fost deja trimis și nu mai poate fi schimbat.", 409);
    tx.set(ref, { subject, body, posts, status: "draft", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  return toIssue(await ref.get());
}

export async function deleteDraft(id: unknown): Promise<void> {
  const ref = issueRef(id);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("status") !== "draft") throw new NewsletterError("Un newsletter trimis nu se poate șterge.", 409);
    tx.delete(ref);
  });
}

function assertComplete(c: IssueContent) {
  if (!c.subject) throw new NewsletterError("Scrie un subiect.");
  if (!c.body && c.posts.length === 0) throw new NewsletterError("Scrie un mesaj sau adaugă o noutate.");
}

export async function previewIssue(id: unknown): Promise<string> {
  return renderIssue(content(await issueSnap(id)), `${SITE_URL}/api/newsletter/unsubscribe`).html;
}

/** Sends one copy to the person writing it. Sending to everyone is allowed only after this. */
export async function sendTest(id: unknown, to: unknown, mailer: Mailer): Promise<Issue> {
  const email = normalizeEmail(to);
  if (!email) throw new NewsletterError("Scrie o adresă de e-mail corectă pentru test.");
  const snap = await issueSnap(id);
  if (snap.get("status") !== "draft") throw new NewsletterError("Newsletterul a fost deja trimis.", 409);
  const c = content(snap);
  assertComplete(c);
  const unsubscribe = `${SITE_URL}/api/newsletter/unsubscribe`;
  try {
    await mailer.send({ to: email, subject: `[Test] ${c.subject}`, ...renderIssue(c, unsubscribe), unsubscribe });
  } catch (e) {
    console.error("[newsletter] test", failureLabel(e));
    throw new NewsletterError(`Testul nu a plecat. ${stopReason(e)}`, 502);
  }
  await snap.ref.update({ testedHash: contentHash(c) });
  return toIssue(await snap.ref.get());
}

const ALREADY_EXISTS = 6;
const ignoreExisting = (e: { code?: number }) => {
  if (e.code !== ALREADY_EXISTS) throw e;
};

/** Fixes the recipient list. Safe to repeat: existing recipients are never touched. */
async function addRecipients(ref: DocumentReference, rows: SubscriberRow[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 50) {
    await Promise.all(
      rows.slice(i, i + 50).map(async (s) => {
        const doc = subscribersCol().doc(s.id);
        if (!s.saved) {
          await doc
            .create({ email: s.email, status: "active", source: "website", createdAt: s.createdAt, token: randomBytes(24).toString("hex") })
            .catch(ignoreExisting);
        } else if (!s.token) {
          await doc.update({ token: randomBytes(24).toString("hex") });
        }
        await ref.collection("recipients").doc(s.id).create({ email: s.email, state: "pending", attempts: 0 }).catch(ignoreExisting);
      }),
    );
  }
}

/** `expected` is the number shown in the confirmation, so nobody confirms one list and sends to another. */
export async function startSending(id: unknown, expected: unknown): Promise<Issue> {
  const ref = issueRef(id);
  const rows = (await loadSubscribers()).filter((s) => s.status === "active");
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new NewsletterError("Newsletterul nu există.", 404);
    // A start that died before the list was complete can be repeated.
    if (snap.get("status") === "sending" && snap.get("ready") !== true) return;
    if (snap.get("status") !== "draft") throw new NewsletterError("Newsletterul a fost deja trimis.", 409);
    const c = content(snap);
    assertComplete(c);
    if (snap.get("testedHash") !== contentHash(c)) throw new NewsletterError("Trimite-ți întâi un test cu varianta finală.", 409);
    if (rows.length === 0) throw new NewsletterError("Nu este niciun abonat.");
    if (rows.length !== expected) throw new NewsletterError("Lista de abonați s-a schimbat între timp. Verifică numărul și confirmă din nou.", 409);
    tx.update(ref, { status: "sending", ready: false, startedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  });
  await addRecipients(ref, rows);
  const total = (await ref.collection("recipients").count().get()).data().count;
  await ref.update({ ready: true, total });
  return toIssue(await ref.get());
}

function stopReason(e: unknown): string {
  const err = (e ?? {}) as { code?: string; response?: string };
  if (err.code === "EAUTH") return "Google a refuzat parola căsuței. Verifică parola de aplicație.";
  if (/5\.4\.5|sending limit|sending quota/i.test(err.response ?? "")) return "Căsuța a atins limita zilnică Google. Continuă mâine.";
  return "Serverul de e-mail nu răspunde cum trebuie. Încearcă din nou peste câteva minute.";
}

async function claim(ref: DocumentReference): Promise<boolean> {
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.get("state") !== "pending") return false;
    tx.update(ref, { state: "sending", claimedAt: Timestamp.now(), attempts: FieldValue.increment(1) });
    return true;
  });
}

/** A request that died after claiming may or may not have sent the email: never send it again. */
async function releaseDeadClaims(ref: DocumentReference): Promise<void> {
  const snap = await ref.collection("recipients").where("state", "==", "sending").get();
  const now = Date.now();
  for (const d of snap.docs) {
    const at: unknown = d.get("claimedAt");
    if (at instanceof Timestamp && now - at.toMillis() < CLAIM_EXPIRES_MS) continue;
    await db().runTransaction(async (tx) => {
      const fresh = await tx.get(d.ref);
      if (fresh.get("state") === "sending") tx.update(d.ref, { state: "unknown", error: "interrupted" });
    });
  }
}

/** Sends the next few emails. The page calls it until nothing is pending. */
export async function sendBatch(
  id: unknown,
  mailer: Mailer,
  { size = 20, budgetMs = 30_000 }: { size?: number; budgetMs?: number } = {},
): Promise<{ issue: Issue; stopped: string | null }> {
  const issue = await issueSnap(id);
  if (issue.get("status") === "sent") return { issue: await toIssue(issue), stopped: null };
  if (issue.get("status") !== "sending" || issue.get("ready") !== true) throw new NewsletterError("Trimiterea nu a fost pornită.", 409);

  const c = content(issue);
  const until = Date.now() + budgetMs;
  let stopped: string | null = null;
  await releaseDeadClaims(issue.ref);
  const queue = await issue.ref.collection("recipients").where("state", "==", "pending").limit(size).get();

  for (const r of queue.docs) {
    if (Date.now() > until) break;
    if (!(await claim(r.ref))) continue;
    // Read again now: they may have unsubscribed since sending started.
    const subscriber = await subscribersCol().doc(r.id).get();
    const token: unknown = subscriber.get("token");
    if (subscriber.get("status") !== "active" || typeof token !== "string") {
      await r.ref.update({ state: "skipped" });
      continue;
    }
    const unsubscribe = unsubscribeUrl(r.id, token);
    try {
      await mailer.send({ to: String(r.get("email")), subject: c.subject, ...renderIssue(c, unsubscribe), unsubscribe });
    } catch (e) {
      const kind = classifyFailure(e);
      const error = failureLabel(e);
      console.error("[newsletter] send", kind, error);
      if (kind === "stop") {
        await r.ref.update({ state: "pending", attempts: FieldValue.increment(-1), error });
        stopped = stopReason(e);
        break;
      }
      const again = kind === "retry" && Number(r.get("attempts") ?? 0) + 1 < MAX_ATTEMPTS;
      await r.ref.update({ state: again ? "pending" : kind === "retry" ? "failed" : kind, error });
      if (kind === "unknown") {
        // Pause, so a connection that keeps dropping leaves one person uncertain, not everyone.
        stopped = stopReason(e);
        break;
      }
      continue;
    }
    await r.ref.update({ state: "sent", sentAt: FieldValue.serverTimestamp() });
  }

  const now = await progress(issue.ref);
  if (now.pending === 0) {
    await issue.ref.update({ status: "sent", sentAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), result: now });
  }
  return { issue: await toIssue(await issue.ref.get()), stopped };
}
