/**
 * Browser side of the site refresh. Autosave fires every second or two while
 * someone types, and each refresh makes the public site rebuild several pages,
 * so we wait until the saving has been quiet for a while and send one request
 * per edited item. "Salvează acum" sends at once. Leaving the page sends
 * whatever is still waiting.
 *
 * The server answers 502 when the site did not rebuild a page. While the page
 * is open we try once more, so a single failed rebuild does not leave the site
 * showing old text for hours.
 */

type Kind = "post" | "project" | "member" | "sponsor-partner";

const QUIET_MS = 8_000;
const RETRY_MS = 4_000;
const ENDPOINT = "/api/site-refresh";
const pending = new Map<string, { kind: Kind; id: number; timer: ReturnType<typeof setTimeout> }>();
let listening = false;

function post(body: string) {
  return fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  });
}

function send(kind: Kind, id?: number) {
  const body = JSON.stringify({ kind, id });
  void post(body)
    .then((r) => {
      if (!r.ok) throw new Error(`site refresh answered ${r.status}`);
    })
    .catch(() => {
      setTimeout(() => {
        void post(body).catch(() => {});
      }, RETRY_MS);
    });
}

/** For a page that is going away: the browser finishes a beacon after the page is gone. */
function sendOnLeave(kind: Kind, id: number) {
  const body = JSON.stringify({ kind, id });
  const blob = new Blob([body], { type: "application/json" });
  if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(ENDPOINT, blob)) return;
  void post(body).catch(() => {});
}

function flushAll() {
  const waiting = Array.from(pending.values());
  pending.clear();
  waiting.forEach((p) => {
    clearTimeout(p.timer);
    sendOnLeave(p.kind, p.id);
  });
}

function listenForLeave() {
  if (listening) return;
  listening = true;
  window.addEventListener("pagehide", flushAll);
}

export function scheduleSiteRefresh(kind: Kind, id: number) {
  if (typeof window === "undefined" || !Number.isInteger(id) || id <= 0) return;
  listenForLeave();
  const key = `${kind}:${id}`;
  const old = pending.get(key);
  if (old) clearTimeout(old.timer);
  const timer = setTimeout(() => {
    pending.delete(key);
    send(kind, id);
  }, QUIET_MS);
  pending.set(key, { kind, id, timer });
}

/** After "Salvează acum": refresh this item now instead of after the quiet period. */
export function refreshSiteNowFor(kind: Kind, id: number) {
  if (typeof window === "undefined" || !Number.isInteger(id) || id <= 0) return;
  const key = `${kind}:${id}`;
  const old = pending.get(key);
  if (old) clearTimeout(old.timer);
  pending.delete(key);
  send(kind, id);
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
