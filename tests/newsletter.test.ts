/** Needs the Firestore emulator (FIRESTORE_EMULATOR_HOST). No real email is ever sent. */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, test } from "node:test";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import * as nl from "@/lib/newsletter";
import { renderIssue } from "@/lib/newsletter-email";
import { classifyFailure, type Mail } from "@/lib/newsletter-mail";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Start the Firestore emulator first: these tests delete data.");
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  project_id: "local-test",
  client_email: "test@local-test.invalid",
  private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }),
});
process.env.FIRESTORE_NEWSLETTER_COLLECTION = "newsletter_test_admin";
process.env.FIRESTORE_NEWSLETTER_ISSUES_COLLECTION = "newsletter_test_issues";

const db = () => getFirestore(getAdminApp());
const subs = () => db().collection("newsletter_test_admin");
let sent: Mail[] = [];
let fail: (m: Mail) => unknown = () => null;
const mailer = {
  async send(m: Mail) {
    const e = fail(m);
    if (e) throw e;
    sent.push(m);
  },
  close() {},
};

beforeEach(async () => {
  await db().recursiveDelete(subs());
  await db().recursiveDelete(db().collection("newsletter_test_issues"));
  sent = [];
  fail = () => null;
});

const legacy = (email: string) => subs().add({ email, source: "website", createdAt: Timestamp.now() });
async function ready(...emails: string[]) {
  for (const e of emails) await legacy(e);
  const d = await nl.saveDraft({ subject: "Salut", body: "Text" });
  await nl.sendTest(d.id, "eu@example.com", mailer);
  sent = [];
  return d.id;
}
async function finish(id: string) {
  for (let i = 0; i < 20; i++) {
    const r = await nl.sendBatch(id, mailer);
    if (r.issue.status === "sent" || r.stopped) return r;
  }
  throw new Error("never finished");
}

test("old duplicate sign-ups are one person; bad addresses are left out", async () => {
  await legacy("Ion@Example.com");
  await legacy("ion@example.com ");
  await legacy("nu-e-adresa");
  assert.deepEqual((await nl.listSubscribers()).map((s) => s.email), ["ion@example.com"]);
});

test("everyone gets one email with their own unsubscribe link", async () => {
  const emails = Array.from({ length: 25 }, (_, i) => `p${i}@example.com`);
  const id = await ready(...emails);
  await nl.startSending(id, 25);
  const { issue } = await finish(id);
  assert.equal(issue.status, "sent");
  assert.equal(issue.progress!.sent, 25);
  assert.deepEqual(sent.map((m) => m.to).sort(), [...emails].sort());
  assert.equal(new Set(sent.map((m) => m.unsubscribe)).size, 25);
  const doc = await subs().doc(nl.subscriberId(sent[0].to)).get();
  assert.ok(sent[0].unsubscribe.endsWith(`?id=${doc.id}&t=${doc.get("token")}`));
  assert.ok(sent[0].html.includes(`t=${doc.get("token")}`) && sent[0].text.includes(sent[0].unsubscribe));
});

test("news posts keep their photo and link", async () => {
  await db().collection("posts").doc("901").set({
    title: "Titlu", content: "<p>Text</p>", date: Timestamp.now(),
    thumbnailStorageUrl: "https://firebasestorage.googleapis.com/v0/b/x.firebasestorage.app/o/posts%2F901%2Fthumbnail.webp?alt=media&token=t",
  });
  const { posts } = await nl.saveDraft({ subject: "S", body: "", postIds: [901] });
  await db().collection("posts").doc("901").delete();
  assert.deepEqual(posts, [{
    id: 901, title: "Titlu", excerpt: "Text", url: "https://vaajutamdindej.ro/noutate/901",
    imageUrl: "https://vaajutamdindej.ro/api/media/posts/901/thumbnail.webp?w=960",
  }]);
});

test("double clicks and two tabs send nothing twice", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com", "d@example.com");
  const starts = await Promise.allSettled([nl.startSending(id, 4), nl.startSending(id, 4)]);
  assert.ok(starts.some((s) => s.status === "fulfilled"));
  await Promise.all([nl.sendBatch(id, mailer), nl.sendBatch(id, mailer), nl.sendBatch(id, mailer)]);
  await finish(id);
  await nl.sendBatch(id, mailer);
  await assert.rejects(nl.startSending(id, 4), /deja trimis/);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "b@example.com", "c@example.com", "d@example.com"]);
});

test("sending needs a test of the final text and the confirmed count", async () => {
  await legacy("a@example.com");
  const d = await nl.saveDraft({ subject: "Salut", body: "Text" });
  await assert.rejects(nl.startSending(d.id, 1), /test/);
  assert.equal((await nl.sendTest(d.id, "eu@example.com", mailer)).tested, true);
  assert.equal((await nl.saveDraft({ id: d.id, subject: "Salut", body: "Alt text" })).tested, false);
  await assert.rejects(nl.startSending(d.id, 1), /test/);
  await nl.sendTest(d.id, "eu@example.com", mailer);
  await assert.rejects(nl.startSending(d.id, 2), /s-a schimbat/);
  await nl.startSending(d.id, 1);
  await assert.rejects(nl.saveDraft({ id: d.id, subject: "x", body: "y" }), /deja trimis/);
  await assert.rejects(nl.deleteDraft(d.id), /nu se poate/);
});

test("people who unsubscribe are left out, also after sending started", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  await nl.unsubscribeByAdmin("A@example.com");
  assert.equal((await nl.listSubscribers()).filter((s) => s.status === "active").length, 2);
  await nl.startSending(id, 2);
  await nl.unsubscribeByAdmin("b@example.com");
  const { issue } = await finish(id);
  assert.deepEqual(sent.map((m) => m.to), ["c@example.com"]);
  assert.equal(issue.progress!.skipped, 1);
});

test("the daily limit pauses; sending continues later without repeats", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  await nl.startSending(id, 3);
  fail = () => (sent.length >= 1 ? { code: "EMESSAGE", responseCode: 550, response: "550 5.4.5 Daily user sending limit exceeded" } : null);
  const first = await nl.sendBatch(id, mailer);
  assert.match(first.stopped!, /limita zilnică/);
  assert.equal(first.issue.progress!.pending, 2);
  fail = () => null;
  assert.equal((await finish(id)).issue.progress!.sent, 3);
  assert.equal(new Set(sent.map((m) => m.to)).size, 3);
  assert.equal(sent.length, 3);
});

test("one bad address does not stop the rest; a broken connection is not repeated", async () => {
  const id = await ready("a@example.com", "bad@example.com", "cut@example.com", "slow@example.com");
  await nl.startSending(id, 4);
  let slow = 0;
  fail = (m) => {
    if (m.to.startsWith("bad")) return { code: "EENVELOPE", responseCode: 550, response: "550 5.1.1 no such user" };
    if (m.to.startsWith("cut")) return { code: "ETIMEDOUT", command: "DATA" };
    if (m.to.startsWith("slow") && slow++ < 1) return { code: "EENVELOPE", responseCode: 450, response: "450 later" };
    return null;
  };
  const paused = await finish(id);
  assert.ok(paused.stopped);
  assert.equal(paused.issue.progress!.unknown, 1);
  const { issue } = await finish(id);
  assert.deepEqual(issue.progress, { pending: 0, sent: 2, failed: 1, unknown: 1, skipped: 0 });
});

test("a request that died after claiming is not sent again", async () => {
  const id = await ready("a@example.com", "b@example.com");
  await nl.startSending(id, 2);
  await db().collection("newsletter_test_issues").doc(id).collection("recipients").doc(nl.subscriberId("a@example.com"))
    .update({ state: "sending", claimedAt: Timestamp.fromMillis(Date.now() - 10 * 60_000) });
  const { issue } = await finish(id);
  assert.deepEqual(sent.map((m) => m.to), ["b@example.com"]);
  assert.equal(issue.progress!.unknown, 1);
});

test("text typed by the author can't break the email", () => {
  const { html } = renderIssue(
    { subject: `<b>"x"`, body: "Vezi https://a.ro/?x=1&y=2.\nrând\n\n<script>alert(1)</script>", posts: [] },
    "https://x.ro/u?id=1&t=2",
  );
  assert.ok(!html.includes("<script>") && !html.includes("<b>"));
  assert.ok(html.includes(`<a href="https://a.ro/?x=1&amp;y=2" style="color:#a01a50">https://a.ro/?x=1&amp;y=2</a>.<br>rând`));
});

test("failures before the email leaves are safe to retry", () => {
  assert.equal(classifyFailure({ code: "EAUTH", responseCode: 535 }), "stop");
  assert.equal(classifyFailure({ code: "ETIMEDOUT", timeoutType: "CONNECT_TIMEOUT" }), "stop");
  assert.equal(classifyFailure({ code: "ETIMEDOUT", command: "CONN", timeoutType: "SOCKET_TIMEOUT" }), "unknown");
  assert.equal(classifyFailure({ code: "ESOCKET" }), "unknown");
});
