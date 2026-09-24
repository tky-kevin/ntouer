import type { CaptchaSolver } from '../adapters/ntou/login.ts';
import type { MonitorEnvironment } from '../monitoring/health.ts';

// Storage sees encrypted payloads and token hashes only. Lock acquisition must be atomic.
export interface SessionStore {
  replaceAccount(account: string, hash: string, payload: string, expiresAt: number): Promise<void>;
  insert(hash: string, payload: string, expiresAt: number): Promise<void>;
  get(hash: string, now: number): Promise<{ payload: string; expiresAt: number } | null>;
  delete(hash: string): Promise<void>;
  acquire(hash: string, now: number, until: number): Promise<boolean>;
  // Commit only while the session and this exact lease remain valid, atomically.
  update(hash: string, payload: string, now: number, until: number): Promise<boolean>;
  release(hash: string, until: number): Promise<void>;
  prune(now: number): Promise<void>;
}
// MonitorEnvironment supplies the same outbound transport used by API and school flows.
// Each composition root owns its transport; protocol policies stay in shared adapters.
export type Runtime = MonitorEnvironment & {
  RELEASE_SHA?: string;
  DATA_SOURCE: string;
  ALLOWED_ORIGINS: string;
  PUBLIC_WEB_ORIGIN?: string;
  SESSION_ENCRYPTION_KEY?: string;
  sessions?: SessionStore;
  solveCaptcha?: CaptchaSolver;
  LOGIN_LIMITER?: { limit(input: { key: string }): Promise<{ success: boolean }> };
};
