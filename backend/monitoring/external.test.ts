import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleRequest } from '../api.ts';
import { nodeRuntime } from '../runtime/node/index.ts';
import { verifyDiscordReceipt } from './discord.ts';
import {
  externalTargets,
  notifyExternal,
  parseAlertState,
  probeExternal,
  type AlertState,
  type ExternalReport,
} from './external.ts';

const time = Date.parse('2026-09-22T00:00:00.000Z');

test('drill readback validates exact message, disables redirects and sanitizes failed reads', async () => {
  const webhook = 'https://discord.com/api/webhooks/123/synthetic';
  const expected = { id: '456', content: 'synthetic drill', mention_everyone: false, mentions: [] };
  const transport: typeof fetch = async (input, init) => {
    assert.equal(String(input), `${webhook}/messages/456`);
    assert.equal(init?.redirect, 'manual');
    assert.ok(init?.signal instanceof AbortSignal);
    return Response.json(expected);
  };
  assert.equal(await verifyDiscordReceipt(webhook, '456', expected.content, transport), true);
  for (const body of [
    { ...expected, id: '789' },
    { ...expected, content: 'other' },
    { ...expected, mention_everyone: true },
    { ...expected, mentions: [{}] },
  ]) {
    assert.equal(
      await verifyDiscordReceipt(webhook, '456', expected.content, async () => Response.json(body)),
      false,
    );
  }
  assert.equal(
    await verifyDiscordReceipt(webhook, '456', expected.content, async () => {
      throw new Error('private webhook');
    }),
    false,
  );
  assert.equal(
    await verifyDiscordReceipt(webhook, '../secret', expected.content, async () => {
      assert.fail('invalid ID must never fetch');
    }),
    false,
  );
  assert.equal(
    await verifyDiscordReceipt(
      webhook,
      '456',
      expected.content,
      async () => new Response('', { status: 302 }),
    ),
    false,
  );
});
const iso = (offset = 0) => new Date(time + offset).toISOString();
const empty: AlertState = { version: 1, lastNotification: null };
const status = () => ({
  channel: 'staging',
  stale: false,
  protocol: { status: 'healthy', scope: 'public-entry', checkedAt: iso() },
  lastRun: { trigger: 'cloudflare-cron', completedAt: iso() },
});
function transport(statusBody: unknown = status()): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    assert.ok(externalTargets.some(({ origin }) => origin === url.origin));
    assert.equal(url.search, '');
    assert.equal(init?.redirect, 'manual');
    assert.equal(init?.cache, 'no-store');
    assert.ok(init?.signal instanceof AbortSignal);
    assert.deepEqual(init?.headers, { Accept: 'application/json' });
    return Response.json({
      requestId: 'synthetic',
      data: url.pathname.endsWith('/health')
        ? { status: 'ok', service: 'ntouer-api', channel: 'staging' }
        : statusBody,
    });
  };
}
const report = (code: 'OK' | 'STALE', offset = 0): ExternalReport => ({
  checkedAt: iso(offset),
  results: externalTargets.map(({ id }) => ({ target: id, code })),
});

test('external probes only public allowlisted endpoints and accepts current healthy data', async () => {
  const result = await probeExternal(transport(), () => time);
  assert.deepEqual(result, report('OK'));
});

test('public API producer and external consumer agree on the response envelope and stale behavior', async () => {
  const runtime = nodeRuntime({ RELEASE_CHANNEL: 'staging' });
  const now = Date.now();
  const stamp = new Date(now).toISOString();
  const stored = {
    check: { status: 'healthy', scope: 'public-entry', checkedAt: stamp },
    run: { trigger: 'cloudflare-cron', completedAt: stamp },
  };
  await runtime.MONITOR.put('protocol:v1', JSON.stringify(stored));
  const fetcher: typeof fetch = async (input, init) =>
    handleRequest(new Request(input, init), runtime);
  const healthy = await probeExternal(fetcher, () => now);
  assert.ok(healthy.results.every(({ code }) => code === 'OK'));
  stored.check.checkedAt = new Date(now - 46 * 60000).toISOString();
  await runtime.MONITOR.put('protocol:v1', JSON.stringify(stored));
  const stale = await probeExternal(fetcher, () => now);
  assert.ok(stale.results.every(({ code }) => code === 'STALE'));
});

test('bare data and error envelopes are rejected even with HTTP 200', async () => {
  for (const body of [
    status(),
    { data: status() },
    { requestId: 'synthetic', error: { code: 'UPSTREAM_UNAVAILABLE' } },
  ]) {
    const result = await probeExternal(
      async () => Response.json(body),
      () => time,
    );
    assert.ok(result.results.every(({ code }) => code === 'INVALID_RESPONSE'));
  }
});

test('legacy service does not require metadata introduced after its deployment', async () => {
  const body = status();
  const legacy = { stale: body.stale, protocol: body.protocol };
  const fetcher = transport(legacy);
  const result = await probeExternal(fetcher, () => time);
  assert.deepEqual(
    result.results.map(({ code }) => code),
    ['INVALID_RESPONSE', 'INVALID_RESPONSE', 'OK', 'OK'],
  );
});

for (const [name, checkedAt, expected] of [
  ['45 minute boundary', iso(-45 * 60000), 'OK'],
  ['one millisecond expired', iso(-45 * 60000 - 1), 'STALE'],
  ['future timestamp', iso(1), 'STALE'],
  ['normalized invalid date', '2026-02-30T00:00:00.000Z', 'STALE'],
  ['missing timestamp', undefined, 'STALE'],
  ['noncanonical timestamp', '2026-09-22T00:00:00Z', 'STALE'],
] as const) {
  test(`external timestamp validation: ${name}`, async () => {
    const body = status();
    const changed = { ...body, protocol: { ...body.protocol, checkedAt } };
    const result = await probeExternal(transport(changed), () => time);
    assert.ok(result.results.every(({ code }) => code === expected));
  });
}

test('stale flag, protocol health and scope are independently required', async () => {
  for (const body of [
    { ...status(), stale: true },
    { ...status(), stale: 'false' },
    { ...status(), protocol: { ...status().protocol, status: 'unhealthy' } },
    { ...status(), protocol: { ...status().protocol, scope: 'login' } },
    {},
  ]) {
    const result = await probeExternal(transport(body), () => time);
    assert.ok(result.results.every(({ code }) => code !== 'OK'));
  }
});

test('staging requires a fresh real Cron completion', async () => {
  for (const lastRun of [
    null,
    { trigger: 'manual', completedAt: iso() },
    { trigger: 'cloudflare-cron', completedAt: iso(-46 * 60000) },
  ]) {
    const result = await probeExternal(transport({ ...status(), lastRun }), () => time);
    assert.deepEqual(
      result.results.map(({ code }) => code),
      ['CRON_MISSING', 'CRON_MISSING', 'OK', 'OK'],
    );
  }
});

test('health 200 with wrong service or unhealthy body cannot pass', async () => {
  for (const body of [
    { service: 'other', status: 'ok', channel: 'staging' },
    { service: 'ntouer-api', status: 'failed', channel: 'staging' },
  ]) {
    const result = await probeExternal(
      async () => Response.json({ requestId: 'synthetic', data: body }),
      () => time,
    );
    assert.ok(result.results.every(({ code }) => code === 'UNHEALTHY'));
  }
});

test('failed endpoints retry exactly once and recovery within the retry passes', async () => {
  const calls = new Map<string, number>();
  const healthy = transport();
  const result = await probeExternal(
    async (input, init) => {
      const url = String(input);
      const count = (calls.get(url) ?? 0) + 1;
      calls.set(url, count);
      if (count === 1) throw new Error('private transport data');
      return healthy(input, init);
    },
    () => time,
  );
  assert.deepEqual(result, report('OK'));
  assert.equal(calls.size, 8);
  assert.ok([...calls.values()].every((count) => count === 2));
});

test('network timeouts and redirects fail with sanitized codes and bounded attempts', async () => {
  for (const failure of ['network', 'redirect']) {
    let calls = 0;
    const result = await probeExternal(
      async (_input, init) => {
        calls++;
        assert.equal(init?.redirect, 'manual');
        if (failure === 'network') throw new DOMException('secret upstream URL', 'TimeoutError');
        return new Response('private upstream data', {
          status: 302,
          headers: { Location: 'https://untrusted.example/' },
        });
      },
      () => time,
    );
    assert.equal(calls, 8);
    assert.ok(
      result.results.every(
        ({ code }) => code === (failure === 'network' ? 'UNREACHABLE' : 'HTTP_ERROR'),
      ),
    );
    assert.ok(!JSON.stringify(result).includes('private'));
    assert.ok(!JSON.stringify(result).includes('secret'));
  }
});

test('malformed, oversized and HTML responses cannot become healthy', async () => {
  for (const response of [
    () => new Response('secret non-json', { headers: { 'Content-Type': 'application/json' } }),
    () => Response.json({ payload: 'secret'.repeat(6000) }),
    () => new Response('<html>OK</html>', { headers: { 'Content-Type': 'text/html' } }),
  ]) {
    const result = await probeExternal(
      async () => response(),
      () => time,
    );
    assert.ok(result.results.every(({ code }) => code === 'INVALID_RESPONSE'));
    assert.ok(!JSON.stringify(result).includes('secret'));
  }
});

test('healthy initialization never announces recovery; incidents remind only at six hours', async () => {
  const messages: string[] = [];
  const send = async (message: string) => {
    messages.push(message);
    return '123';
  };
  assert.equal((await notifyExternal(report('OK'), empty, send)).delivery, 'none');
  const incident = await notifyExternal(report('STALE'), empty, send);
  assert.equal(incident.delivery, 'sent');
  assert.equal(
    (await notifyExternal(report('STALE', 6 * 3600000 - 1), incident.state, send)).delivery,
    'none',
  );
  assert.equal(
    (await notifyExternal(report('STALE', 6 * 3600000), incident.state, send)).delivery,
    'sent',
  );
  const recovery = await notifyExternal(report('OK', 7 * 3600000), incident.state, send);
  assert.equal(recovery.delivery, 'sent');
  assert.equal(
    (await notifyExternal(report('OK', 8 * 3600000), recovery.state, send)).delivery,
    'none',
  );
  assert.equal(messages.length, 3);
});

test('failed incident retries and cannot create a false recovery', async () => {
  const failure = await notifyExternal(report('STALE'), empty, async () => {
    throw new Error('secret webhook');
  });
  assert.deepEqual(failure, { state: empty, delivery: 'failed' });
  assert.equal(
    (
      await notifyExternal(report('OK'), failure.state, async () => {
        assert.fail('no recovery before incident receipt');
      })
    ).delivery,
    'none',
  );
  assert.equal(
    (await notifyExternal(report('STALE'), failure.state, async () => '123')).delivery,
    'sent',
  );
});

test('failed recovery retains the incident so a later healthy run retries', async () => {
  const incident = (await notifyExternal(report('STALE'), empty, async () => '123')).state;
  const failed = await notifyExternal(report('OK', 1), incident, async () => 'not-a-receipt');
  assert.deepEqual(failed, { state: incident, delivery: 'failed' });
  assert.equal(
    (await notifyExternal(report('OK', 2), failed.state, async () => '456')).delivery,
    'sent',
  );
});

test('one remaining failed target suppresses recovery and drill messages are clearly synthetic', async () => {
  const incident = (await notifyExternal(report('STALE'), empty, async () => '123')).state;
  const partial = report('OK', 1);
  partial.results[0].code = 'STALE';
  assert.equal(
    (
      await notifyExternal(partial, incident, async () => {
        assert.fail('still unhealthy');
      })
    ).delivery,
    'none',
  );
  await notifyExternal(
    report('STALE'),
    empty,
    async (message) => {
      assert.match(message, /演練／synthetic/);
      return '123';
    },
    true,
  );
});

test('alert state rejects corruption and future dates; old valid state remains usable', () => {
  for (const value of [
    null,
    {},
    { version: 2, lastNotification: null },
    { version: 1 },
    { version: 1, lastNotification: { kind: 'other', at: iso() } },
    { version: 1, lastNotification: { kind: 'incident', at: iso(1) } },
    { version: 1, lastNotification: { kind: 'incident', at: '2026-02-30T00:00:00.000Z' } },
  ])
    assert.throws(() => parseAlertState(value, time), /INVALID_ALERT_STATE/);
  assert.deepEqual(parseAlertState(empty, time), empty);
  const old = { version: 1, lastNotification: { kind: 'incident', at: iso(-30 * 86400000) } };
  assert.deepEqual(parseAlertState(old, time), old);
});
