/** Signed session cookie (HMAC-SHA256). Web Crypto, works in the proxy and route handlers. Contains only uid + expiry; role is read from the DB. */
import { env } from "../env";

export const SESSION_COOKIE = "mendeez_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function secret(): string {
  const s = env("SESSION_SECRET");
  if (s) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set");
  return "dev-only-session-secret-change-me"; // local development only
}
async function hmac(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return { key, sig: await crypto.subtle.sign("HMAC", key, enc.encode(data)) };
}

export interface SessionPayload {
  uid: string;
  exp: number; // unix seconds
  /** user's session_version at sign-in; a password change/reset bumps it, which invalidates every older cookie */
  v?: number;
}

export async function signSession(uid: string, v = 0): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS, v } satisfies SessionPayload)));
  return `${body}.${b64url((await hmac(body)).sig)}`;
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const { key } = await hmac(body);
    const ok = await crypto.subtle.verify("HMAC", key, unb64url(sig) as BufferSource, enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64url(body))) as SessionPayload;
    return p.uid && p.exp > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string, maxAge = SESSION_TTL_SECONDS): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
export const clearedSessionCookie = () => sessionCookie("", 0);

export function readCookie(header: string | null, name = SESSION_COOKIE): string | undefined {
  return header
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(name + "="))
    ?.slice(name.length + 1);
}
