// Signed admin session cookie. Works in both the Edge middleware and Node API
// routes (both expose Web Crypto as globalThis.crypto).
//
// Cookie value: v1.<expiresAtSeconds>.<base64url HMAC-SHA256 of "v1.<expiresAtSeconds>">
// Only the server knows ADMIN_SESSION_SECRET, so a client cannot forge a value.
// Changing the secret logs everyone out.

export const SESSION_COOKIE = "admin_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;

const VERSION = "v1";
const MIN_SECRET_LENGTH = 32;

function sessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export function sessionConfigured(): boolean {
  return sessionSecret() !== null;
}

function base64url(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Returns a signed cookie value, or null when no secret is configured. */
export async function createSessionValue(now = Date.now()): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiresAt = Math.floor(now / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${VERSION}.${expiresAt}`;
  return `${payload}.${await sign(payload, secret)}`;
}

export async function verifySessionValue(value: string | undefined, now = Date.now()): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret || !value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION || !/^\d+$/.test(parts[1])) return false;
  if (Number(parts[1]) * 1000 <= now) return false;
  const expected = await sign(`${parts[0]}.${parts[1]}`, secret);
  return constantTimeEqual(parts[2], expected);
}

export function sessionCookieHeader(value: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; HttpOnly; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}
