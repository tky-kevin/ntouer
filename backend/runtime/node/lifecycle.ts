import type { Runtime } from '../ports.ts';
import { runScheduled } from '../../scheduled.ts';

export function startMaintenance(
  runtime: Runtime,
  monitor: boolean,
  options: {
    intervalMs?: number;
    now?: () => number;
    scheduled?: typeof runScheduled;
    report?: (event: string) => void;
  } = {},
) {
  const now = options.now ?? Date.now;
  const report = options.report ?? ((event) => console.error(JSON.stringify({ event })));
  let nextMonitor = 0,
    stopped = false;
  let active: Promise<void> | undefined;
  function tick(): Promise<void> {
    if (stopped) return Promise.resolve();
    if (active) return active;
    active = (async () => {
      try {
        if (monitor && now() >= nextMonitor) {
          nextMonitor = now() + 15 * 60 * 1000;
          await (options.scheduled ?? runScheduled)(runtime, { trigger: 'node-timer' });
        } else await runtime.sessions?.prune(Math.floor(now() / 1000));
      } catch {
        report('node_maintenance_failed');
      }
    })().finally(() => {
      active = undefined;
    });
    return active;
  }
  const timer = setInterval(() => {
    void tick();
  }, options.intervalMs ?? 60000);
  timer.unref();
  void tick();
  return {
    tick,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await active;
    },
  };
}
