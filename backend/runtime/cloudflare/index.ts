import type { SessionStore, Runtime } from '../ports.ts';
import { cloudflareOcr } from './ocr.ts';
export function d1Sessions(db: D1Database): SessionStore {
  return {
    async insert(hash, payload, expires) { await db.prepare('INSERT INTO sessions (token_hash, payload, expires_at) VALUES (?, ?, ?)').bind(hash, payload, expires).run(); },
    get: (hash, now) => db.prepare('SELECT payload, expires_at AS expiresAt FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(hash, now).first<{ payload: string; expiresAt: number }>(),
    async delete(hash) { await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run(); },
    async acquire(hash, now, until) { return !!await db.prepare('UPDATE sessions SET busy_until = ? WHERE token_hash = ? AND busy_until < ? AND expires_at > ? RETURNING token_hash').bind(until, hash, now, now).first(); },
    async update(hash, payload) { await db.prepare('UPDATE sessions SET payload = ? WHERE token_hash = ?').bind(payload, hash).run(); },
    async release(hash) { await db.prepare('UPDATE sessions SET busy_until = 0 WHERE token_hash = ?').bind(hash).run(); },
    async prune(now) { await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run(); },
  };
}
export function cloudflareRuntime(env: ApiEnv): Runtime {
  return { ...env, sessions: d1Sessions(env.DB), solveCaptcha: cloudflareOcr(env.AI) };
}
