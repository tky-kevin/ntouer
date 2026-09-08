import type { Runtime } from './runtime/ports.ts';
import { runMonitor } from './monitoring/health.ts';
export async function runScheduled(runtime: Runtime) {
  try { await runMonitor(runtime); }
  finally { await runtime.sessions?.prune(Math.floor(Date.now() / 1000)); }
}
