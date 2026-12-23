/** Needs the Firestore emulator (FIRESTORE_EMULATOR_HOST). No real email is ever sent. */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, test } from "node:test";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import * as nl from "@/lib/newsletter";
import * as people from "@/lib/newsletter-people";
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
process.env.FIRESTORE_NEWSLETTER_LISTS_COLLECTION = "newsletter_test_lists";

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
  await db().recursiveDelete(db().collection("newsletter_test_lists"));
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
/** Sends to the people the confirmation shows, as the page does. */
async function start(id: string) {
  return nl.startSending(id, (await nl.confirmRecipients(id)).key);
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
  assert.deepEqual((await people.listPeople()).map((s) => s.email), ["ion@example.com"]);
});

test("everyone gets one email with their own unsubscribe link", async () => {
  const emails = Array.from({ length: 25 }, (_, i) => `p${i}@example.com`);
  const id = await ready(...emails);
  await start(id);
  const { issue } = await finish(id);
  assert.equal(issue.status, "sent");
  assert.equal(issue.progress!.sent, 25);
  assert.deepEqual(sent.map((m) => m.to).sort(), [...emails].sort());
  assert.equal(new Set(sent.map((m) => m.unsubscribe)).size, 25);
  const doc = await subs().doc(people.subscriberId(sent[0].to)).get();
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
  const { key } = await nl.confirmRecipients(id);
  const starts = await Promise.allSettled([nl.startSending(id, key), nl.startSending(id, key)]);
  assert.ok(starts.some((s) => s.status === "fulfilled"));
  await Promise.all([nl.sendBatch(id, mailer), nl.sendBatch(id, mailer), nl.sendBatch(id, mailer)]);
  await finish(id);
  await nl.sendBatch(id, mailer);
  await assert.rejects(nl.startSending(id, key), /deja trimis/);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "b@example.com", "c@example.com", "d@example.com"]);
});

test("sending needs a test of the final text and the confirmed people", async () => {
  await legacy("a@example.com");
  const d = await nl.saveDraft({ subject: "Salut", body: "Text" });
  const { key } = await nl.confirmRecipients(d.id);
  await assert.rejects(nl.startSending(d.id, key), /test/);
  assert.equal((await nl.sendTest(d.id, "eu@example.com", mailer)).tested, true);
  assert.equal((await nl.saveDraft({ id: d.id, subject: "Salut", body: "Alt text" })).tested, false);
  await assert.rejects(nl.startSending(d.id, key), /test/);
  await nl.sendTest(d.id, "eu@example.com", mailer);
  await assert.rejects(nl.startSending(d.id, 1), /S-a schimbat/);
  await assert.rejects(nl.startSending(d.id, undefined), /S-a schimbat/);
  await nl.startSending(d.id, key);
  await assert.rejects(nl.saveDraft({ id: d.id, subject: "x", body: "y" }), /deja trimis/);
  await assert.rejects(nl.deleteDraft(d.id), /nu se poate/);
});

test("people who unsubscribe are left out, also after sending started", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  await people.unsubscribeByAdmin("A@example.com");
  assert.equal((await people.listPeople()).filter((s) => s.status === "active").length, 2);
  await start(id);
  await people.unsubscribeByAdmin("b@example.com");
  const { issue } = await finish(id);
  assert.deepEqual(sent.map((m) => m.to), ["c@example.com"]);
  assert.equal(issue.progress!.skipped, 1);
});

test("the daily limit pauses; sending continues later without repeats", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  await start(id);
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
  await start(id);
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
  await start(id);
  await db().collection("newsletter_test_issues").doc(id).collection("recipients").doc(people.subscriberId("a@example.com"))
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

/* ---------- Campaigns, lists and people ---------- */

const pid = (email: string) => people.subscriberId(email);
const lists = (...listIds: string[]) => ({ kind: "lists", listIds, personIds: [] });
const chosen = (...emails: string[]) => ({ kind: "people", listIds: [], personIds: emails.map(pid) });
async function list(name: string, ...emails: string[]) {
  const { id } = await people.saveList({ name });
  for (const e of emails) await people.setListMember(id, pid(e), true);
  return id;
}
const recipients = async (id: string) => (await nl.confirmRecipients(id)).recipients.map((p) => p.email).sort();

test("someone on several lists gets the campaign once; others get nothing", async () => {
  const id = await ready("a@example.com", "A@example.com", "b@example.com", "c@example.com", "d@example.com");
  const one = await list("Voluntari", "a@example.com", "b@example.com");
  const two = await list("Sponsori", "b@example.com", "c@example.com");
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: lists(one, two) });
  await start(id);
  const { issue } = await finish(id);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "b@example.com", "c@example.com"]);
  assert.equal(issue.sentTo, "Listele Sponsori, Voluntari");
  assert.deepEqual((await nl.campaignResult(id)).map((r) => [r.email, r.state]), [
    ["a@example.com", "sent"], ["b@example.com", "sent"], ["c@example.com", "sent"],
  ]);
});

test("chosen people get it, and only them", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: chosen("a@example.com", "c@example.com") });
  await start(id);
  await finish(id);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "c@example.com"]);
});

test("changing recipients needs a new confirmation, also when the number stays the same", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  const l = await list("Voluntari", "a@example.com", "b@example.com");
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: lists(l) });
  const { key } = await nl.confirmRecipients(id);
  await people.setListMember(l, pid("b@example.com"), false);
  await people.setListMember(l, pid("c@example.com"), true);
  await assert.rejects(nl.startSending(id, key), /S-a schimbat/);
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: chosen("a@example.com", "b@example.com") });
  await nl.startSending(id, key);
  await finish(id);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "b@example.com"]);
});

test("changing recipients keeps the test; changing the text does not", async () => {
  const id = await ready("a@example.com");
  assert.equal((await nl.saveDraft({ id, name: "Alt nume", subject: "Salut", body: "Text", audience: chosen("a@example.com") })).tested, true);
  assert.equal((await nl.saveDraft({ id, subject: "Salut 2", body: "Text" })).tested, false);
});

test("a start cut off half way goes on with the confirmed people, not the changed list", async () => {
  const id = await ready("a@example.com", "b@example.com", "c@example.com");
  const l = await list("Voluntari", "a@example.com", "b@example.com");
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: lists(l) });
  await start(id);
  const ref = db().collection("newsletter_test_issues").doc(id);
  await ref.collection("recipients").doc(pid("b@example.com")).delete();
  await ref.update({ ready: false, recipientIds: ["a@example.com", "b@example.com"].map(pid) });
  await people.setListMember(l, pid("c@example.com"), true);
  const { issue } = await finish(id);
  assert.equal(issue.total, 2);
  assert.deepEqual(sent.map((m) => m.to).sort(), ["a@example.com", "b@example.com"]);
});

test("unsubscribing wins over lists, chosen people and adding by hand", async () => {
  const id = await ready("a@example.com", "b@example.com");
  const l = await list("Voluntari", "a@example.com", "b@example.com");
  await people.unsubscribeByAdmin("a@example.com");
  for (const audience of [lists(l), chosen("a@example.com", "b@example.com"), { kind: "all", listIds: [], personIds: [] }]) {
    await nl.saveDraft({ id, subject: "Salut", body: "Text", audience });
    const c = await nl.confirmRecipients(id);
    assert.deepEqual(c.recipients.map((p) => p.email), ["b@example.com"]);
    assert.deepEqual(c.unsubscribed.map((p) => p.email), ["a@example.com"]);
  }
  await assert.rejects(people.addPerson({ email: "A@example.com", note: "a spus la telefon" }), /dezabonat/);
  await people.renamePerson(pid("a@example.com"), "Ana");
  assert.equal((await people.listPeople()).find((p) => p.email === "a@example.com")!.status, "unsubscribed");
  await nl.saveDraft({ id, subject: "Salut", body: "Text", audience: chosen("a@example.com") });
  await assert.rejects(start(id), /Nimeni/);
});

test("adding by hand needs a note of how they agreed; the person can then unsubscribe", async () => {
  await assert.rejects(people.addPerson({ email: "a@example.com", note: "  " }), /cum a fost de acord/);
  await assert.rejects(people.addPerson({ email: "nu-e-adresa", note: "fișă" }), /adresă/);
  await people.addPerson({ email: " Ana@Example.com ", name: "  Ana   Pop ", note: "fișa de voluntar" });
  await assert.rejects(people.addPerson({ email: "ana@example.com", note: "fișa de voluntar" }), /deja/);
  const [p] = await people.listPeople();
  assert.deepEqual([p.email, p.name, p.note, p.status], ["ana@example.com", "Ana Pop", "fișa de voluntar", "active"]);
  const doc = await subs().doc(pid("ana@example.com")).get();
  assert.match(doc.get("token"), /^[0-9a-f]{48}$/);
  assert.equal(doc.get("source"), "admin");
  assert.ok(doc.get("consentAt") instanceof Timestamp);
});

test("naming an older sign-up keeps its date and never replaces a token", async () => {
  await subs().add({ email: "ion@example.com", source: "website", createdAt: Timestamp.fromMillis(1_700_000_000_000) });
  await people.renamePerson(pid("ion@example.com"), "Ion");
  const doc = await subs().doc(pid("ion@example.com")).get();
  await people.renamePerson(pid("ion@example.com"), "Ion Pop");
  const [p, ...more] = await people.listPeople();
  assert.equal(more.length, 0);
  assert.deepEqual([p.name, p.status, p.note, p.since], ["Ion Pop", "active", null, new Date(1_700_000_000_000).toISOString()]);
  assert.equal((await doc.ref.get()).get("token"), doc.get("token"));
  await assert.rejects(people.renamePerson(pid("nimeni@example.com"), "X"), /nu este în listă/);
});

test("lists: names are unique, renaming keeps members, deleting leaves the people", async () => {
  await legacy("a@example.com");
  const l = await list("Voluntari", "a@example.com");
  await assert.rejects(people.saveList({ name: " voluntari " }), /deja o listă/);
  await assert.rejects(people.saveList({ name: " " }), /nume/);
  await people.saveList({ id: l, name: "Echipa" });
  assert.deepEqual(await people.listLists(), [{ id: l, name: "Echipa", members: [pid("a@example.com")] }]);
  const d = await nl.saveDraft({ subject: "Salut", body: "Text", audience: lists(l) });
  assert.deepEqual(await recipients(d.id), ["a@example.com"]);
  await people.deleteList(l);
  assert.deepEqual(await recipients(d.id), []);
  assert.equal((await people.listPeople()).length, 1);
  await assert.rejects(people.setListMember(l, pid("a@example.com"), true), /nu mai există/);
  await assert.rejects(people.saveList({ id: l, name: "Din nou" }), /nu mai există/);
});

test("campaigns from before names and lists still open, and go to everyone", async () => {
  await legacy("a@example.com");
  await legacy("b@example.com");
  const ref = await db().collection("newsletter_test_issues").add({ subject: "Vechi", body: "Text", posts: [], status: "draft", updatedAt: Timestamp.now() });
  const [old] = await nl.listIssues();
  assert.deepEqual([old.name, old.audience.kind], ["", "all"]);
  assert.deepEqual(await recipients(ref.id), ["a@example.com", "b@example.com"]);
});

test("a page from before lists can't change who gets a campaign", async () => {
  await legacy("a@example.com");
  await legacy("b@example.com");
  const d = await nl.saveDraft({ name: "Intern", subject: "S", body: "T", audience: chosen("a@example.com") });
  await nl.saveDraft({ id: d.id, subject: "S", body: "T2" });
  assert.deepEqual(await recipients(d.id), ["a@example.com"]);
  await assert.rejects(nl.saveDraft({ id: d.id, subject: "S", body: "T", audience: { kind: "toti" } }), /cui trimiți/);
  await assert.rejects(nl.saveDraft({ id: d.id, subject: "S", body: "T", audience: { kind: "people", personIds: ["x"] } }), /cui trimiți/);
});

test("the campaign name and the lists never reach the email", async () => {
  const id = await ready("a@example.com");
  const l = await list("Lista-Secreta", "a@example.com");
  await nl.saveDraft({ id, name: "Nume-Privat", subject: "Salut", body: "Text", audience: lists(l) });
  await start(id);
  await finish(id);
  assert.equal(sent.length, 1);
  assert.equal(/Nume-Privat|Lista-Secreta/.test(JSON.stringify(sent[0]) + (await nl.previewIssue(id))), false);
  assert.equal(/abonat pe/.test(sent[0].html + sent[0].text), false);
});
