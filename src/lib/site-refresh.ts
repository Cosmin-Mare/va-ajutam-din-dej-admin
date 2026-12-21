import { randomBytes } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";

/**
 * The public site rebuilds its pages from Firestore only every 6 hours. After a
 * save here we ask it to rebuild the pages that show the changed item.
 *
 * The site trusts the request because of a one-time token we write to the
 * database both apps share (`siteRefreshTokens/<token>`); it deletes the token
 * when it uses it.
 */

export type RefreshKind = "post" | "project" | "member" | "sponsor-partner";

const SITE_URL = (process.env.PUBLIC_SITE_URL || "https://vaajutamdindej.ro").replace(/\/+$/, "");
const TOKEN_TTL_MS = 2 * 60 * 1000;

export function isRefreshKind(v: unknown): v is RefreshKind {
  return v === "post" || v === "project" || v === "member" || v === "sponsor-partner";
}

export function pathsFor(kind: RefreshKind, id?: number): string[] {
  const hasId = typeof id === "number" && Number.isInteger(id) && id > 0;
  switch (kind) {
    case "post":
      return ["/", "/noutati", ...(hasId ? [`/noutate/${id}`] : [])];
    case "project":
      return ["/", "/proiecte", ...(hasId ? [`/proiect/${id}`] : [])];
    case "member":
      return ["/", "/despre-noi"];
    case "sponsor-partner":
      // The homepage shows partner logos too.
      return ["/", "/parteneri"];
  }
}

/** Never throws: a failed refresh must not fail the save that triggered it. */
export async function refreshSite(kind: RefreshKind, id?: number): Promise<boolean> {
  try {
    const token = randomBytes(24).toString("hex");
    await getFirestore(getAdminApp())
      .collection("siteRefreshTokens")
      .doc(token)
      .set({ expiresAt: Date.now() + TOKEN_TTL_MS });
    const r = await fetch(`${SITE_URL}/api/revalidate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, paths: pathsFor(kind, id) }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) {
      console.error("[site-refresh]", kind, id, "site answered", r.status);
      return false;
    }
    // The site reports each page separately; a page it could not rebuild keeps its old copy.
    const data = (await r.json().catch(() => null)) as { results?: { path: string; ok: boolean }[] } | null;
    const failed = (data?.results ?? []).filter((x) => !x.ok).map((x) => x.path);
    if (failed.length > 0) console.error("[site-refresh]", kind, id, "not rebuilt:", failed.join(", "));
    return failed.length === 0 && Array.isArray(data?.results);
  } catch (e) {
    console.error("[site-refresh]", kind, id, e instanceof Error ? e.message : e);
    return false;
  }
}
