/** Needs the Firestore emulator (FIRESTORE_EMULATOR_HOST). All the people here are made up. */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { beforeEach, test } from "node:test";
import type { NextApiRequest, NextApiResponse } from "next";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";
import handler from "@/pages/api/form230/delete";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Start the Firestore emulator first: these tests delete data.");
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  project_id: "local-test",
  client_email: "test@local-test.invalid",
  private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }),
});
process.env.FIRESTORE_FORM230_COLLECTION = "form230_test_delete";

const forms = () => getFirestore(getAdminApp()).collection("form230_test_delete");
const names = async () => (await forms().get()).docs.map((d) => d.data().nume).sort();

async function call(method: string, query: NextApiRequest["query"], body?: unknown) {
  const out = { status: 0, body: {} as { message?: string } };
  const res = {
    status(code: number) {
      out.status = code;
      return res;
    },
    json(body: { message?: string }) {
      out.body = body;
      return res;
    },
  };
  await handler({ method, query, body } as NextApiRequest, res as unknown as NextApiResponse);
  return out;
}

const ids: Record<string, string> = {};
beforeEach(async () => {
  await getFirestore(getAdminApp()).recursiveDelete(forms());
  for (const nume of ["Unu", "Doi", "Trei"]) {
    ids[nume] = (await forms().add({ nume, cnp: "3000101120011", taxYear: 2026, createdAt: Timestamp.now() })).id;
  }
});

test("deletes the chosen form and leaves the others", async () => {
  assert.equal((await call("DELETE", { id: ids.Unu })).status, 200);
  assert.deepEqual(await names(), ["Doi", "Trei"]);
});

test("says so when the form is no longer there", async () => {
  await call("DELETE", { id: ids.Unu });
  const again = await call("DELETE", { id: ids.Unu });
  assert.equal(again.status, 404);
  assert.equal(again.body.message, "Formularul nu mai există.");
  assert.deepEqual(await names(), ["Doi", "Trei"]);
});

test("deletes nothing without an id or when the page is only opened", async () => {
  assert.equal((await call("DELETE", {})).status, 400);
  assert.equal((await call("DELETE", { id: [ids.Unu!, ids.Doi!] })).status, 400);
  assert.equal((await call("GET", { id: ids.Unu })).status, 405);
  assert.deepEqual(await names(), ["Doi", "Trei", "Unu"]);
});

test("deletes all the ticked forms and leaves the others", async () => {
  assert.equal((await call("DELETE", {}, { ids: [ids.Unu, ids.Trei] })).status, 200);
  assert.deepEqual(await names(), ["Doi"]);
});

test("still deletes the rest when a ticked form is already gone", async () => {
  await call("DELETE", { id: ids.Unu });
  assert.equal((await call("DELETE", {}, { ids: [ids.Unu, ids.Trei] })).status, 200);
  assert.deepEqual(await names(), ["Doi"]);
});

test("deletes nothing when the ticked list is empty or damaged", async () => {
  for (const bad of [[], [""], [ids.Unu, 5], [ids.Unu, ""], ids.Unu]) {
    assert.equal((await call("DELETE", {}, { ids: bad })).status, 400);
  }
  assert.equal((await call("POST", {}, { ids: [ids.Unu] })).status, 405);
  assert.deepEqual(await names(), ["Doi", "Trei", "Unu"]);
});
