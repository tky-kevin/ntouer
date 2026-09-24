import type { Runtime, SessionStore } from '../ports.ts';
import type { MonitorState } from '../../monitoring/health.ts';

export function memorySessions(): SessionStore {
  const rows = new Map<
    string,
    { payload: string; expires: number; busy: number; account?: string }
  >();
  return {
    async replaceAccount(account, hash, payload, expires) {
      for (const [id, row] of rows) if (row.account === account) rows.delete(id);
      rows.set(hash, { payload, expires, busy: 0, account });
    },
    async insert(hash, payload, expires) {
      if (rows.has(hash)) throw new Error('Duplicate session');
      rows.set(hash, { payload, expires, busy: 0 });
    },
    async get(hash, now) {
      const row = rows.get(hash);
      return row && row.expires > now ? { payload: row.payload, expiresAt: row.expires } : null;
    },
    async delete(hash) {
      rows.delete(hash);
    },
    async acquire(hash, now, until) {
      const row = rows.get(hash);
      if (!row || row.expires <= now || row.busy >= now) return false;
      row.busy = until;
      return true;
    },
    async update(hash, payload, now, until) {
      const row = rows.get(hash);
      if (!row || row.expires <= now || row.busy !== until || until <= now) return false;
      row.payload = payload;
      return true;
    },
    async release(hash, until) {
      const row = rows.get(hash);
      if (row?.busy === until) row.busy = 0;
    },
    async prune(now) {
      for (const [hash, row] of rows) if (row.expires <= now) rows.delete(hash);
    },
  };
}
export function memoryLimiter(now = Date.now): NonNullable<Runtime['LOGIN_LIMITER']> {
  const windows = new Map<string, { count: number; expires: number }>();
  return {
    async limit({ key }) {
      const time = now();
      for (const [id, row] of windows) if (row.expires <= time) windows.delete(id);
      const row = windows.get(key) || { count: 0, expires: time + 60000 };
      // Bounded memory; reject new keys when saturated.
      if (!windows.has(key) && windows.size >= 10000) return { success: false };
      windows.set(key, row);
      return { success: ++row.count <= 5 };
    },
  };
}
export function nodeRuntime(config: Partial<Runtime> = {}): Runtime {
  const monitor = new Map<string, string>();
  return {
    DATA_SOURCE: 'ntou',
    transport: (input, init) => fetch(input, init),
    ALLOWED_ORIGINS: '',
    NTOU_ENTRY_URL: '',
    NTOU_EXPECTED_MARKERS: '[]',
    DISCORD_WEBHOOK_URL: '',
    sessions: memorySessions(),
    LOGIN_LIMITER: memoryLimiter(),
    MONITOR: {
      async get(key) {
        const value = monitor.get(key);
        return value ? (JSON.parse(value) as MonitorState) : null;
      },
      async put(key, value) {
        monitor.set(key, value);
      },
    },
    ...config,
  };
}
