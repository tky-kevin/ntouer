import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startMaintenance } from './lifecycle.ts';
import { nodeRuntime } from './index.ts';

test('session cleanup runs with monitor disabled and stops on shutdown', async () => {
  const runtime = nodeRuntime();
  await runtime.sessions!.insert('expired', 'ciphertext', 1);
  let monitorRuns = 0;
  const jobs = startMaintenance(runtime, false, {
    now: () => 2000,
    scheduled: async () => {
      monitorRuns++;
    },
  });
  await jobs.tick();
  assert.equal(await runtime.sessions!.get('expired', 0), null);
  assert.equal(monitorRuns, 0);
  await jobs.stop();
  await runtime.sessions!.insert('retained', 'ciphertext', 1);
  await jobs.tick();
  assert.ok(await runtime.sessions!.get('retained', 0));
});
test('monitor jobs do not overlap; shutdown drains active work and failures do not stop future runs', async () => {
  let release!: () => void,
    calls = 0,
    now = 0;
  const events: string[] = [];
  const jobs = startMaintenance(nodeRuntime(), true, {
    now: () => now,
    report: (e) => events.push(e),
    scheduled: async () => {
      calls++;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      throw new Error('private upstream failure');
    },
  });
  const first = jobs.tick();
  assert.equal(first, jobs.tick());
  assert.equal(calls, 1);
  release();
  await first;
  now = 15 * 60 * 1000;
  const second = jobs.tick();
  assert.equal(calls, 2);
  let stopped = false;
  const stop = jobs.stop().then(() => {
    stopped = true;
  });
  await Promise.resolve();
  assert.equal(stopped, false);
  release();
  await second;
  await stop;
  assert.deepEqual(events, ['node_maintenance_failed', 'node_maintenance_failed']);
});
