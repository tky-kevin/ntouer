import type { SessionStore, Runtime } from '../ports.ts';
import { cloudflareOcr } from './ocr.ts';
export function d1Sessions(db: D1Database): SessionStore {
  return {
    async replaceAccount(account, hash, payload, expires) {
      await db.batch([
        db.prepare('DELETE FROM sessions WHERE account_hash = ?').bind(account),
        db
          .prepare(
            'INSERT INTO sessions (token_hash,payload,expires_at,account_hash) VALUES (?,?,?,?)',
          )
          .bind(hash, payload, expires, account),
      ]);
    },
    async insert(hash, payload, expires) {
      await db
        .prepare('INSERT INTO sessions (token_hash, payload, expires_at) VALUES (?, ?, ?)')
        .bind(hash, payload, expires)
        .run();
    },
    get: (hash, now) =>
      db
        .prepare(
          'SELECT payload, expires_at AS expiresAt FROM sessions WHERE token_hash = ? AND expires_at > ?',
        )
        .bind(hash, now)
        .first<{ payload: string; expiresAt: number }>(),
    async delete(hash) {
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    },
    async acquire(hash, now, until) {
      return !!(await db
        .prepare(
          'UPDATE sessions SET busy_until = ? WHERE token_hash = ? AND busy_until < ? AND expires_at > ? RETURNING token_hash',
        )
        .bind(until, hash, now, now)
        .first());
    },
    async update(hash, payload, now, until) {
      return !!(await db
        .prepare(
          'UPDATE sessions SET payload = ? WHERE token_hash = ? AND expires_at > ? AND busy_until = ? AND busy_until > ? RETURNING token_hash',
        )
        .bind(payload, hash, now, until, now)
        .first());
    },
    async release(hash, until) {
      await db
        .prepare('UPDATE sessions SET busy_until = 0 WHERE token_hash = ? AND busy_until = ?')
        .bind(hash, until)
        .run();
    },
    async prune(now) {
      await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
    },
  };
}
export function cloudflareRuntime(
  env: ApiEnv,
  transport: typeof fetch = (input, init) => fetch(input, init),
): Runtime {
  return { ...env, transport, sessions: d1Sessions(env.DB), solveCaptcha: cloudflareOcr(env.AI) };
}

export async function scheduledRuntime(env: ApiEnv, transport?: typeof fetch): Promise<Runtime> {
  const runtime = cloudflareRuntime(env, transport);
  if (env.RELEASE_CHANNEL !== 'staging') return runtime;
  let drill: { id: string; expiresAt: number } | null;
  try {
    drill = await env.MONITOR.get<{ id: string; expiresAt: number }>('monitor-drill:v1', 'json');
  } catch {
    console.error(JSON.stringify({ event: 'monitor_storage_failed', operation: 'get-drill' }));
    throw new Error('MONITOR_DRILL_STORAGE_FAILED');
  }
  const now = Date.now();
  if (
    drill &&
    /^[a-z0-9-]{1,64}$/.test(drill.id) &&
    drill.expiresAt > now &&
    drill.expiresAt - now <= 15 * 60 * 1000
  ) {
    let markers: unknown;
    try {
      markers = JSON.parse(env.NTOU_EXPECTED_MARKERS);
    } catch {
      return runtime;
    }
    if (!Array.isArray(markers) || !markers.every((marker) => typeof marker === 'string'))
      return runtime;
    runtime.DRILL_ID = drill.id;
    runtime.NTOU_EXPECTED_MARKERS = JSON.stringify([...markers, `__NTOUER_DRILL_${drill.id}__`]);
  }
  return runtime;
}
