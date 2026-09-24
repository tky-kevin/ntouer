import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scheduledRuntime } from './index.ts';
import { runMonitor, type MonitorState } from '../../monitoring/health.ts';

test('drill storage failure rejects with sanitized error before monitoring', async () => {
  const env = {
    RELEASE_CHANNEL: 'staging',
    MONITOR: {
      get: async () => {
        throw new Error('private provider detail');
      },
    },
  } as unknown as ApiEnv;
  await assert.rejects(scheduledRuntime(env), /^Error: MONITOR_DRILL_STORAGE_FAILED$/);
});

test('fault injection is staging-only, bounded, and leaves original bindings unchanged', async () => {
  let reads = 0;
  const record = { id: 'test-drill', expiresAt: Date.now() + 60_000 };
  const env = {
    RELEASE_CHANNEL: 'production',
    NTOU_EXPECTED_MARKERS: '["login"]',
    MONITOR: {
      get: async () => {
        reads++;
        return record;
      },
    },
  } as unknown as ApiEnv;
  assert.equal((await scheduledRuntime(env)).NTOU_EXPECTED_MARKERS, '["login"]');
  assert.equal(reads, 0);
  env.RELEASE_CHANNEL = 'staging';
  assert.match((await scheduledRuntime(env)).NTOU_EXPECTED_MARKERS, /__NTOUER_DRILL_test-drill__/);
  assert.equal(env.NTOU_EXPECTED_MARKERS, '["login"]');
  record.expiresAt = Date.now() - 1;
  assert.equal((await scheduledRuntime(env)).DRILL_ID, undefined);
  record.expiresAt = Date.now() + 20 * 60_000;
  assert.equal((await scheduledRuntime(env)).DRILL_ID, undefined);
  record.expiresAt = Date.now() + 60_000;
  env.NTOU_EXPECTED_MARKERS = 'invalid-json';
  assert.equal((await scheduledRuntime(env)).NTOU_EXPECTED_MARKERS, 'invalid-json');

  let probes = 0;
  const runtime = await scheduledRuntime(env, async (input) => {
    assert.equal(String(input), 'https://example.ntou.edu.tw/');
    probes++;
    return new Response('<form>', { headers: { 'Content-Type': 'text/html' } });
  });
  runtime.NTOU_ENTRY_URL = 'https://example.ntou.edu.tw';
  runtime.NTOU_EXPECTED_MARKERS = '["form"]';
  let saved: MonitorState | undefined;
  runtime.MONITOR = {
    get: async () => null,
    put: async (_key, value) => {
      saved = JSON.parse(value);
    },
  };
  assert.deepEqual(await runMonitor(runtime), { persisted: true });
  assert.equal(saved?.check.status, 'healthy');
  assert.equal(probes, 1);
});
