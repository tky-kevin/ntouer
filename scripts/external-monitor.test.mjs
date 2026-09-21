import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('./external-monitor.mjs', import.meta.url));
const secret = 'synthetic_secret_never_log';
const preloadSource = `
import { appendFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { isAbsolute } from 'node:path';
registerHooks({ resolve(specifier, context, nextResolve) {
  if (!specifier.startsWith('node:') && !specifier.startsWith('file:') && !specifier.startsWith('.') && !isAbsolute(specifier)) {
    throw new Error('External monitoring must run without installed packages');
  }
  return nextResolve(specifier, context);
} });
let lastMessage;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname === 'discord.com') {
    if (init.method !== 'POST') return Response.json({ id: '123456789', content: lastMessage, mention_everyone: false, mentions: [] });
    lastMessage = JSON.parse(init.body).content;
    appendFileSync('deliveries.jsonl', JSON.stringify(JSON.parse(init.body).content) + '\\n');
    if (process.env.TEST_DELIVERY_FAILURE === 'true') throw new Error(process.env.EXTERNAL_MONITOR_WEBHOOK_URL);
    return Response.json({ id: '123456789' });
  }
  if (!['staging', 'api-staging', 'ntouer-web', 'ntouer-api'].some(id => url.hostname === id + '.ntouer.workers.dev')) {
    throw new Error('Unexpected destination');
  }
  if (process.env.TEST_UNHEALTHY === 'true') return new Response('', { status: 503 });
  const stamp = new Date().toISOString();
  const data = url.pathname.endsWith('/health')
    ? { status: 'ok', service: 'ntouer-api', channel: 'staging' }
    : { channel: 'staging', stale: false, protocol: { status: 'healthy', scope: 'public-entry', checkedAt: stamp }, lastRun: { trigger: 'cloudflare-cron', completedAt: stamp } };
  return Response.json({ requestId: 'synthetic', data });
};
`;

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'ntouer-external-monitor-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const preload = join(directory, 'transport.mjs');
  await writeFile(preload, preloadSource);
  const statePath = join(directory, 'artifacts/external-monitor-state.json');
  return {
    statePath,
    async state() {
      return JSON.parse(await readFile(statePath, 'utf8'));
    },
    async deliveries() {
      try {
        return (await readFile(join(directory, 'deliveries.jsonl'), 'utf8'))
          .trim()
          .split('\n')
          .map(JSON.parse);
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
    },
    async seed(value) {
      await mkdir(join(directory, 'artifacts'), { recursive: true });
      await writeFile(statePath, JSON.stringify(value));
    },
    run(mode, config = {}) {
      const result = spawnSync(
        process.execPath,
        ['--import', pathToFileURL(preload).href, script, mode],
        {
          cwd: directory,
          encoding: 'utf8',
          env: {
            ...process.env,
            EXTERNAL_MONITOR_WEBHOOK_URL: `https://discord.com/api/webhooks/123/${secret}`,
            ...config,
          },
          timeout: 10000,
        },
      );
      assert.ifError(result.error);
      assert.ok(!result.stdout.includes(secret) && !result.stderr.includes(secret));
      return result;
    },
  };
}

test('monitor CLI persists incident, suppresses repeat and recovers once across processes', async (t) => {
  const f = await fixture(t);
  assert.equal(f.run('monitor', { TEST_UNHEALTHY: 'true' }).status, 1);
  assert.equal((await f.state()).lastNotification.kind, 'incident');
  assert.equal(f.run('monitor', { TEST_UNHEALTHY: 'true' }).status, 1);
  assert.equal((await f.deliveries()).length, 1);
  assert.equal(f.run('monitor').status, 0);
  assert.equal((await f.state()).lastNotification.kind, 'recovery');
  assert.equal(f.run('monitor').status, 0);
  assert.equal((await f.deliveries()).length, 2);
});

test('CLI saves failed delivery as pending and retries both incident and recovery', async (t) => {
  const f = await fixture(t);
  assert.equal(
    f.run('monitor', { TEST_UNHEALTHY: 'true', TEST_DELIVERY_FAILURE: 'true' }).status,
    1,
  );
  assert.equal((await f.state()).lastNotification, null);
  assert.equal(f.run('monitor', { TEST_UNHEALTHY: 'true' }).status, 1);
  assert.equal((await f.state()).lastNotification.kind, 'incident');
  assert.equal(f.run('monitor', { TEST_DELIVERY_FAILURE: 'true' }).status, 1);
  assert.equal((await f.state()).lastNotification.kind, 'incident');
  assert.equal(f.run('monitor').status, 0);
  assert.equal((await f.state()).lastNotification.kind, 'recovery');
  assert.equal((await f.deliveries()).length, 4);
});

test('drill sends labeled synthetic incident/recovery without changing operational state', async (t) => {
  const f = await fixture(t);
  const state = {
    version: 1,
    lastNotification: { kind: 'incident', at: new Date().toISOString() },
  };
  await f.seed(state);
  assert.equal(f.run('drill').status, 0);
  assert.deepEqual(await f.state(), state);
  const deliveries = await f.deliveries();
  assert.equal(deliveries.length, 2);
  assert.ok(deliveries.every((message) => message.includes('演練／synthetic')));
  assert.match(deliveries[0], /incident/);
  assert.match(deliveries[1], /recovery/);
});

test('check needs no secret and neither sends nor creates alert state; sending modes require a secret', async (t) => {
  const f = await fixture(t);
  assert.equal(f.run('check', { EXTERNAL_MONITOR_WEBHOOK_URL: '' }).status, 0);
  assert.equal(f.run('check', { TEST_UNHEALTHY: 'true' }).status, 1);
  assert.deepEqual(await f.deliveries(), []);
  await assert.rejects(readFile(f.statePath), { code: 'ENOENT' });
  for (const mode of ['monitor', 'drill']) {
    const result = f.run(mode, { EXTERNAL_MONITOR_WEBHOOK_URL: '' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /WEBHOOK_REQUIRED/);
  }
});

test('corrupt stored state fails closed with a fixed error and no notification', async (t) => {
  const f = await fixture(t);
  await f.seed({ private: secret });
  const result = f.run('monitor', { TEST_UNHEALTHY: 'true' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /INVALID_ALERT_STATE/);
  assert.deepEqual(await f.deliveries(), []);
});
