import { createHash } from "node:crypto";
import { FieldValue, getFirestore, Timestamp, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { adminGetPost } from "@/lib/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import { audienceLabel, EVERYONE, resolveAudience, type Audience, type Person } from "@/lib/newsletter-audience";
import { renderIssue, SITE_URL, unsubscribeUrl, type IssueContent, type NewsletterPost } from "@/lib/newsletter-email";
import { classifyFailure, failureLabel, type Mailer } from "@/lib/newsletter-mail";
import {
  ensureSaved, isDocId, isPersonId, line, listLists, loadPeople, NewsletterError, normalizeEmail, subscribersCol, toPerson, type PersonRow,
} from "@/lib/newsletter-people";

/**
 * An issue is what the page calls a campaign. It goes draft → sending → sent. The people it
 * goes to are fixed when sending starts, as they were confirmed, and each one is claimed
 * before the email leaves, so nobody gets the same issue twice even if two tabs send at once
 * or a request dies half way.
 */

export type IssueStatus = "draft" | "sending" | "sent";
export type Issue = IssueContent & {
  id: string;
  /** Only for the people using the admin. It must never reach the email. */
  name: string;
  audience: Audience;
  /** Who it went to, as it was called then. Null for drafts. */
  sentTo: string | null;
  status: IssueStatus;
  tested: boolean;
  updatedAt: string | null;
  sentAt: string | null;
  total: number;
  progress: Progress | null;
};
export type Progress = { pending: number; sent: number; failed: number; unknown: number; skipped: number };
export type RecipientState = "pending" | "sending" | "sent" | "failed" | "unknown" | "skipped";
export type ResultRow = { email: string; name: string; state: RecipientState };

const MAX_POSTS = 6;
const MAX_ATTEMPTS = 3;
/** Longer than a send request can live, so a claim this old belongs to one that died. */
const CLAIM_EXPIRES_MS = 3 * 60_000;

const db = () => getFirestore(getAdminApp());
const issuesCol = () => db().collection(process.env.FIRESTORE_NEWSLETTER_ISSUES_COLLECTION?.trim() || "newsletter_issues");

const iso = (v: unknown): string | null => (v instanceof Timestamp ? v.toDate().toISOString() : null);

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

/** Issues from before lists existed have no audience: they were for everyone. */
function audienceOf(d: DocumentSnapshot): Audience {
  return { ...EVERYONE, ...(d.get("audience") as Partial<Audience> | undefined) };
}

function parseAudience(raw: unknown): Audience {
  const { kind, listIds = [], personIds = [] } = (raw ?? {}) as Record<string, unknown>;
  const known = kind === "all" || kind === "lists" || kind === "people";
  if (!known || !Array.isArray(listIds) || !Array.isArray(personIds) || !listIds.every(isDocId) || !personIds.every(isPersonId)) {
    throw new NewsletterError("Alege din nou cui trimiți.");
  }
  return { kind, listIds: Array.from(new Set(listIds)), personIds: Array.from(new Set(personIds)) };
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
    name: String(d.get("name") ?? ""),
    audience: audienceOf(d),
    sentTo: status === "draft" ? null : String(d.get("sentTo") ?? audienceLabel(EVERYONE, [])),
    status,
    tested: d.get("testedHash") === contentHash(c),
    updatedAt: iso(d.get("updatedAt")),
    sentAt: iso(d.get("sentAt")),
    total: Number(d.get("total") ?? 0),
    progress: status === "draft" ? null : ((d.get("result") as Progress | undefined) ?? (await progress(d.ref))),
  };
}

function issueRef(id: unknown): DocumentReference {
  if (!isDocId(id)) throw new NewsletterError("Campania nu există.", 404);
  return issuesCol().doc(id);
}

async function issueSnap(id: unknown): Promise<DocumentSnapshot> {
  const snap = await issueRef(id).get();
  if (!snap.exists) throw new NewsletterError("Campania nu există.", 404);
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

type DraftInput = { id?: unknown; name?: unknown; subject?: unknown; body?: unknown; postIds?: unknown; audience?: unknown };

export async function saveDraft(input: DraftInput): Promise<Issue> {
  const subject = line(input.subject, 150, "Subiectul poate avea cel mult 150 de caractere.");
  const body = String(input.body ?? "").trim();
  // A page opened before names and recipients existed sends neither: what is saved then stays.
  const extra = {
    ...(input.name === undefined ? {} : { name: line(input.name, 100, "Numele poate avea cel mult 100 de caractere.") }),
    ...(input.audience === undefined ? {} : { audience: parseAudience(input.audience) }),
  };
  if (body.length > 20_000) throw new NewsletterError("Mesajul este prea lung.");
  const posts = await loadPosts(input.postIds);
  const ref = input.id ? issueRef(input.id) : issuesCol().doc();
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (input.id && !snap.exists) throw new NewsletterError("Campania nu există.", 404);
    if (snap.exists && snap.get("status") !== "draft") throw new NewsletterError("Campania a fost deja trimisă și nu mai poate fi schimbată.", 409);
    tx.set(ref, { ...extra, subject, body, posts, status: "draft", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  return toIssue(await ref.get());
}

export async function deleteDraft(id: unknown): Promise<void> {
  const ref = issueRef(id);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("status") !== "draft") throw new NewsletterError("O campanie trimisă nu se poate șterge.", 409);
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
  if (snap.get("status") !== "draft") throw new NewsletterError("Campania a fost deja trimisă.", 409);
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

/** Stands for exactly these people, so a confirmation can't be used for others, not even for the same number. */
function recipientsKey(people: Person[]): string {
  return createHash("sha256").update(people.map((p) => p.id).sort().join()).digest("hex");
}

/** Exactly who the saved draft would go to now. Sending needs the `key` of this answer. */
export async function confirmRecipients(id: unknown): Promise<{ key: string; recipients: Person[]; unsubscribed: Person[] }> {
  const [snap, people, lists] = await Promise.all([issueSnap(id), loadPeople(), listLists()]);
  const { recipients, unsubscribed } = resolveAudience(audienceOf(snap), people, lists);
  return { key: recipientsKey(recipients), recipients: recipients.map(toPerson), unsubscribed: unsubscribed.map(toPerson) };
}

/** What happened to each person of a campaign that started. */
export async function campaignResult(id: unknown): Promise<ResultRow[]> {
  const [snap, people] = await Promise.all([issueRef(id).collection("recipients").get(), loadPeople()]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  return snap.docs
    .map((d) => ({ email: String(d.get("email")), name: names.get(d.id) ?? "", state: d.get("state") as RecipientState }))
    .sort((a, b) => a.email.localeCompare(b.email));
}

const ALREADY_EXISTS = 6;

/** Writes the confirmed people as recipients. Safe to repeat: existing recipients are never touched. */
async function addRecipients(ref: DocumentReference, people: PersonRow[]): Promise<void> {
  const snap = await ref.get();
  if (snap.get("ready") === true) return;
  // Starts from before `recipientIds` existed always went to everyone.
  const ids = snap.get("recipientIds") as string[] | undefined;
  const confirmed = new Set(ids ?? resolveAudience(EVERYONE, people, []).recipients.map((p) => p.id));
  const rows = people.filter((p) => confirmed.has(p.id));
  for (let i = 0; i < rows.length; i += 50) {
    await Promise.all(
      rows.slice(i, i + 50).map(async (p) => {
        await ensureSaved(p);
        await ref.collection("recipients").doc(p.id).create({ email: p.email, state: "pending", attempts: 0 }).catch((e: { code?: number }) => {
          if (e.code !== ALREADY_EXISTS) throw e;
        });
      }),
    );
  }
  const total = (await ref.collection("recipients").count().get()).data().count;
  await ref.update({ ready: true, total, recipientIds: FieldValue.delete() });
}

/** `confirmed` is the key of the people shown in the confirmation. */
export async function startSending(id: unknown, confirmed: unknown): Promise<Issue> {
  const ref = issueRef(id);
  const [people, lists] = await Promise.all([loadPeople(), listLists()]);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new NewsletterError("Campania nu există.", 404);
    // A start that died before every recipient was written can be repeated.
    if (snap.get("status") === "sending" && snap.get("ready") !== true) return;
    if (snap.get("status") !== "draft") throw new NewsletterError("Campania a fost deja trimisă.", 409);
    const c = content(snap);
    assertComplete(c);
    if (snap.get("testedHash") !== contentHash(c)) throw new NewsletterError("Trimite-ți întâi un test cu varianta finală.", 409);
    const audience = audienceOf(snap);
    const { recipients } = resolveAudience(audience, people, lists);
    if (recipients.length === 0) throw new NewsletterError("Nimeni nu ar primi campania. Alege cui trimiți.");
    if (recipientsKey(recipients) !== confirmed) {
      throw new NewsletterError("S-a schimbat cine primește campania. Verifică lista și confirmă din nou.", 409);
    }
    tx.update(ref, {
      status: "sending",
      ready: false,
      recipientIds: recipients.map((p) => p.id),
      sentTo: audienceLabel(audience, lists),
      startedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  await addRecipients(ref, people);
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
  if (issue.get("status") !== "sending") throw new NewsletterError("Trimiterea nu a fost pornită.", 409);
  if (issue.get("ready") !== true) await addRecipients(issue.ref, await loadPeople());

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
