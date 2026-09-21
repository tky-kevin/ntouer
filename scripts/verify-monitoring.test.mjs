import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('live drill completes three failures and recovery with five-minute fake Cron', async () => {
  const source = readFileSync(new URL('./verify-monitoring.mjs', import.meta.url), 'utf8').replace(
    /^import .*;\r?\n/gm,
    '',
  );
  let now = Date.UTC(2026, 8, 15),
    fault,
    saved,
    report,
    tick = -1,
    failures = 0,
    notice,
    writes = 0;
  const start = now;
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  const config = {
    env: {
      staging: {
        name: 'api-staging',
        vars: { PUBLIC_WEB_ORIGIN: 'https://staging.example' },
        kv_namespaces: [{ id: 'fake' }],
      },
    },
  };
  await runInNewContext(`(async () => { ${source} })()`, {
    Date: Clock,
    JSON,
    Error,
    AbortSignal,
    crypto,
    console: { log() {} },
    process: { argv: ['--staging'], execPath: 'node' },
    readFileSync: (path) =>
      path === 'wrangler.jsonc'
        ? JSON.stringify(config)
        : 'DISCORD_WEBHOOK_URL=https://discord.example/webhook',
    mkdirSync() {},
    writeFileSync: (_path, value) => {
      report = JSON.parse(value);
    },
    sleep: async (ms) => {
      now += ms;
    },
    execFileSync: (_exec, args) => {
      if (args[1] === 'auth') return '{"token":"fake"}';
      if (args[3] === 'put') {
        fault = JSON.parse(args[5]);
        writes++;
      }
      if (args[3] === 'delete') fault = undefined;
      return '';
    },
    fetch: async (url) => {
      if (url.endsWith('/health'))
        return { json: async () => ({ data: { release: 'candidate' } }) };
      if (url.includes('/messages/'))
        return {
          ok: true,
          json: async () => ({
            id: notice.messageId,
            content: `[staging] ${notice.kind === 'incident' ? '異常' : '恢復'}`,
          }),
        };
      const current = Math.floor((now - start) / 300_000);
      if (current !== tick) {
        tick = current;
        const unhealthy = fault && fault.expiresAt > now;
        const wasFailing = failures > 0;
        failures = unhealthy ? failures + 1 : 0;
        const alert = failures === 2 ? 'incident' : !unhealthy && wasFailing ? 'recovery' : null;
        if (alert) notice = { kind: alert, messageId: `message-${tick}` };
        saved = {
          run: { id: String(tick), trigger: 'cloudflare-cron', release: 'candidate' },
          check: {
            status: unhealthy ? 'unhealthy' : 'healthy',
            checkedAt: new Clock().toISOString(),
          },
          incident: failures >= 2,
          failures,
          history: [{ alert }],
          lastNotification: notice,
          delivery: 'sent',
        };
      }
      return { status: 200, ok: true, json: async () => saved };
    },
  });
  assert.equal(report.result, 'passed');
  assert.deepEqual(
    report.steps.map((step) => step.failures),
    [0, 1, 2, 3, 0, 0],
  );
  assert.equal(writes, 3);
  assert.equal(fault, undefined);
  assert.ok(now - start >= 25 * 60_000);
});
