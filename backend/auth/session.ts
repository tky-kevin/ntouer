import type { SessionStore } from '../runtime/ports.ts';
import type { SerializedCookieJar } from 'tough-cookie';

export const SESSION_COOKIE = '__Host-ntouer-session';
const TTL = 30 * 60;
export type SessionPayload = { username: string; cookies: SerializedCookieJar };
const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(''));
const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
export async function hash(value: string) {
  return encode(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
  );
}
async function key(secret: string) {
  return crypto.subtle.importKey('raw', decode(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(payload: SessionPayload, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(secret),
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  return `${encode(iv)}.${encode(new Uint8Array(ciphertext))}`;
}
export async function unseal(value: string, secret: string): Promise<SessionPayload> {
  const [iv, ciphertext] = value.split('.');
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(iv) },
    await key(secret),
    decode(ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}
export function readToken(request: Request): string | null {
  const token = request.headers
    .get('Cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(SESSION_COOKIE + '='))
    ?.slice(SESSION_COOKIE.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
export async function createSession(db: SessionStore, secret: string, payload: SessionPayload) {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  const expires = Math.floor(Date.now() / 1000) + TTL;
  await db.replaceAccount(
    await hash(`${secret}:${payload.username.toUpperCase()}`),
    await hash(token),
    await seal(payload, secret),
    expires,
  );
  return {
    token,
    cookie: `${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${TTL}`,
  };
}
export async function getSession(
  db: SessionStore,
  secret: string,
  token: string,
): Promise<(SessionPayload & { expiresAt: number }) | null> {
  const row = await db.get(await hash(token), Math.floor(Date.now() / 1000));
  if (!row) return null;
  try {
    return { ...(await unseal(row.payload, secret)), expiresAt: row.expiresAt };
  } catch {
    return null;
  }
}
export async function deleteSession(db: SessionStore, token: string) {
  await db.delete(await hash(token));
}
export const expiredCookie = `${SESSION_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
