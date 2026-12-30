import fs from "node:fs";
import path from "node:path";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";

const repoRoot = process.cwd();

function readServiceAccount(): Record<string, unknown> | null {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inline) {
    try {
      return JSON.parse(inline) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  const p =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim() ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!p) return null;
  const abs = path.isAbsolute(p) ? p : path.join(repoRoot, p);
  try {
    return JSON.parse(fs.readFileSync(abs, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** On Firebase App Hosting the server signs in as itself, so there is no key to keep. */
function projectFromFirebase(): string | null {
  try {
    const id = JSON.parse(process.env.FIREBASE_CONFIG ?? "")?.projectId;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

export function isFirebaseConfigured(): boolean {
  if (projectFromFirebase()) return true;
  const sa = readServiceAccount();
  return Boolean(sa && typeof sa.project_id === "string" && sa.project_id.length > 0);
}

export function getFirebaseProjectId(): string {
  const fromApp = getApps()[0]?.options?.projectId;
  if (fromApp) return String(fromApp);
  const sa = readServiceAccount();
  const id = sa?.project_id;
  if (id && typeof id === "string") return id;
  const own = projectFromFirebase();
  if (own) return own;
  throw new Error("Could not determine Firebase project id.");
}

export function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const sa = readServiceAccount();
  const own = projectFromFirebase();
  if (!sa?.project_id && own) return initializeApp({ projectId: own });
  if (!sa?.project_id) {
    throw new Error(
      "Firebase Admin: set FIREBASE_SERVICE_ACCOUNT_JSON (JSON string) or FIREBASE_SERVICE_ACCOUNT_PATH / GOOGLE_APPLICATION_CREDENTIALS (path to JSON)."
    );
  }

  return initializeApp({
    credential: cert(sa as Parameters<typeof cert>[0]),
    projectId: String(sa.project_id),
  });
}
