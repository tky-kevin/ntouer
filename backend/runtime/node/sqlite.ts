import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Runtime, SessionStore } from '../ports.ts';
import type { MonitorState } from '../../monitoring/health.ts';

// Node owns its schema version. Workers/D1 migrations remain independent.
export function openNodeStorage(filename: string, clock = Date.now, ipLimit = 5) {
  if (!Number.isInteger(ipLimit) || ipLimit < 1 || ipLimit > 6000)
    throw Error('INVALID_NODE_LOGIN_IP_LIMIT');
  const path = filename === ':memory:' ? filename : resolve(filename);
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    if (path !== ':memory:') chmodSync(path, 0o600);
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    db.exec('BEGIN IMMEDIATE');
    try {
      const version = db.prepare('PRAGMA user_version').get()!.user_version;
      if (version !== 0 && version !== 1) throw new Error('UNSUPPORTED_NODE_SCHEMA');
      if (version === 0) {
        db.exec(`
          CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY, payload TEXT NOT NULL,
            expires_at INTEGER NOT NULL, busy_until INTEGER NOT NULL DEFAULT 0,
            account_hash TEXT UNIQUE
          );
          CREATE INDEX sessions_expiry ON sessions(expires_at);
          CREATE TABLE monitor (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
          CREATE INDEX limits_expiry ON limits(expires);
          PRAGMA user_version = 1;
        `);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } catch (error) {
    db.close();
    throw error;
  }
  function transaction<T>(action: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const sessions: SessionStore = {
    async replaceAccount(account, hash, payload, expires) {
      transaction(() => {
        db.prepare('DELETE FROM sessions WHERE account_hash = ?').run(account);
        db.prepare(
          'INSERT INTO sessions (token_hash,payload,expires_at,account_hash) VALUES (?,?,?,?)',
        ).run(hash, payload, expires, account);
      });
    },
    async insert(hash, payload, expires) {
      db.prepare('INSERT INTO sessions (token_hash,payload,expires_at) VALUES (?,?,?)').run(
        hash,
        payload,
        expires,
      );
    },
    async get(hash, now) {
      return (
        (db
          .prepare(
            'SELECT payload, expires_at AS expiresAt FROM sessions WHERE token_hash = ? AND expires_at > ?',
          )
          .get(hash, now) as { payload: string; expiresAt: number } | undefined) ?? null
      );
    },
    async delete(hash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    },
    async acquire(hash, now, until) {
      return (
        db
          .prepare(
            'UPDATE sessions SET busy_until = ? WHERE token_hash = ? AND busy_until < ? AND expires_at > ?',
          )
          .run(until, hash, now, now).changes === 1
      );
    },
    async update(hash, payload, now, until) {
      return (
        db
          .prepare(
            'UPDATE sessions SET payload = ? WHERE token_hash = ? AND expires_at > ? AND busy_until = ? AND busy_until > ?',
          )
          .run(payload, hash, now, until, now).changes === 1
      );
    },
    async release(hash, until) {
      db.prepare('UPDATE sessions SET busy_until = 0 WHERE token_hash = ? AND busy_until = ?').run(
        hash,
        until,
      );
    },
    async prune(now) {
      transaction(() => {
        db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
        db.prepare('DELETE FROM limits WHERE expires <= ?').run(clock());
      });
    },
  };
  const MONITOR: Runtime['MONITOR'] = {
    async get(key) {
      const row = db.prepare('SELECT value FROM monitor WHERE key = ?').get(key);
      return row ? (JSON.parse(row.value as string) as MonitorState) : null;
    },
    async put(key, value) {
      db.prepare(
        'INSERT INTO monitor VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      ).run(key, value);
    },
  };
  const LOGIN_LIMITER: NonNullable<Runtime['LOGIN_LIMITER']> = {
    async limit({ key }) {
      return transaction(() => {
        const now = clock();
        db.prepare('DELETE FROM limits WHERE expires <= ?').run(now);
        const row = db.prepare('SELECT count FROM limits WHERE key = ?').get(key);
        if (!row) {
          if (Number(db.prepare('SELECT COUNT(*) AS size FROM limits').get()!.size) >= 10000)
            return { success: false };
          db.prepare('INSERT INTO limits VALUES (?,1,?)').run(key, now + 60000);
          return { success: true };
        }
        if (Number(row.count) >= (key.startsWith('ip:') ? ipLimit : 5)) return { success: false };
        db.prepare('UPDATE limits SET count = count + 1 WHERE key = ?').run(key);
        return { success: true };
      });
    },
  };
  return { sessions, MONITOR, LOGIN_LIMITER, close: () => db.close() };
}
