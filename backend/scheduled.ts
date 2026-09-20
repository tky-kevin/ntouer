import type { Runtime } from './runtime/ports.ts';
import { runMonitor, type MonitorRun } from './monitoring/health.ts';
export async function runScheduled(runtime: Runtime, run: MonitorRun = { trigger: 'manual' }) {
  try {
    const result = await runMonitor(runtime, run);
    if (!result.persisted)
      throw new Error(`MONITOR_STORAGE_${result.operation.toUpperCase()}_FAILED`);
  } catch (failure) {
    console.error(
      JSON.stringify({
        event: 'scheduled_monitor_failed',
        errorType: failure instanceof Error ? failure.name : 'unknown',
      }),
    );
    throw new Error('SCHEDULED_MONITOR_FAILED');
  } finally {
    await runtime.sessions?.prune(Math.floor(Date.now() / 1000));
  }
}
