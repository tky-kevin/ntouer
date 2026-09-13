import type { Runtime } from './runtime/ports.ts';
import { runMonitor, type MonitorRun } from './monitoring/health.ts';
export async function runScheduled(runtime: Runtime, run: MonitorRun = { trigger: 'manual' }) {
  try { await runMonitor(runtime, run); }
  catch (failure) {
    console.error(JSON.stringify({ event: 'scheduled_monitor_failed', errorType: failure instanceof Error ? failure.name : 'unknown' }));
  }
  finally { await runtime.sessions?.prune(Math.floor(Date.now() / 1000)); }
}
