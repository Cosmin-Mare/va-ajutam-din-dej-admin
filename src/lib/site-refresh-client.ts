/**
 * Browser side of the site refresh. Autosave fires every second or two while
 * someone types, and each refresh makes the public site rebuild several pages,
 * so we wait until the saving has been quiet for a while and send one request
 * per edited item. Leaving the page sends whatever is still waiting.
 */

type Kind = "post" | "project" | "member" | "sponsor-partner";

const QUIET_MS = 8_000;
const pending = new Map<string, { kind: Kind; id: number; timer: ReturnType<typeof setTimeout> }>();
let listening = false;

function send(kind: Kind, id?: number) {
  void fetch("/api/site-refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, id }),
    keepalive: true,
  }).catch(() => {});
}

function flushAll() {
  const waiting = Array.from(pending.values());
  pending.clear();
  waiting.forEach((p) => {
    clearTimeout(p.timer);
    send(p.kind, p.id);
  });
}

export function scheduleSiteRefresh(kind: Kind, id: number) {
  if (typeof window === "undefined" || !Number.isInteger(id) || id <= 0) return;
  if (!listening) {
    listening = true;
    window.addEventListener("pagehide", flushAll);
  }
  const key = `${kind}:${id}`;
  const old = pending.get(key);
  if (old) clearTimeout(old.timer);
  const timer = setTimeout(() => {
    pending.delete(key);
    send(kind, id);
  }, QUIET_MS);
  pending.set(key, { kind, id, timer });
}

/** "/api/sponsor-partner/edit" -> "sponsor-partner"; "sponsor_partner" -> "sponsor-partner". */
export function refreshKindFrom(value: string): Kind | null {
  const m = /^\/api\/([a-z-]+)\//.exec(value);
  const raw = (m ? m[1] : value).replace("_", "-");
  return raw === "post" || raw === "project" || raw === "member" || raw === "sponsor-partner" ? raw : null;
}

/** For changes that touch many items at once, such as a Facebook import. */
export function refreshSiteNow(kind: Kind) {
  if (typeof window !== "undefined") send(kind);
}
