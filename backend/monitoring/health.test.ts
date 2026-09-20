import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkProtocol, transition, runMonitor, type MonitorState } from './health.ts';
import type { ProtocolCheck } from '../../packages/contracts/index.ts';
import { sendDiscord } from './discord.ts';
import { runScheduled } from '../scheduled.ts';
import { nodeRuntime } from '../runtime/node/index.ts';

test('scheduled storage failures reject after session cleanup; success resolves', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('<form>', { headers: { 'Content-Type': 'text/html' } });
  try {
    for (const failure of ['get', 'put', 'none']) {
      const runtime = nodeRuntime({
        NTOU_ENTRY_URL: 'https://example.ntou.edu.tw',
        NTOU_EXPECTED_MARKERS: '["form"]',
      });
      let pruned = false;
      runtime.sessions!.prune = async () => {
        pruned = true;
      };
      runtime.MONITOR = {
        get: async () => {
          if (failure === 'get') throw new Error('private provider detail');
          return null;
        },
        put: async () => {
          if (failure === 'put') throw new Error('private provider detail');
        },
      };
      if (failure === 'none') await runScheduled(runtime);
      else await assert.rejects(runScheduled(runtime), /^Error: SCHEDULED_MONITOR_FAILED$/);
      assert.equal(pruned, true);
    }
  } finally {
    globalThis.fetch = original;
  }
});

const check = (status: ProtocolCheck['status'], minutes = 0): ProtocolCheck => ({
  status,
  code: status,
  scope: 'public-entry',
  checkedAt: new Date(Date.UTC(2026, 8, 7, 0, minutes)).toISOString(),
});
test('Discord rejects redirects and requires a bounded valid receipt', async () => {
  const webhook = 'https://discord.com/api/webhooks/123/redacted';
  await assert.rejects(
    sendDiscord(webhook, 'test', async (_url, init) => {
      assert.equal(init?.redirect, 'manual');
      return new Response(null, { status: 302, headers: { Location: 'https://example.com' } });
    }),
    /WEBHOOK_HTTP_302/,
  );
  for (const response of [
    new Response(null, { status: 204 }),
    Response.json(null),
    Response.json({ id: 123 }),
    new Response('x'.repeat(16385)),
  ]) {
    await assert.rejects(
      sendDiscord(webhook, 'test', async () => response),
      /WEBHOOK_RECEIPT_INVALID/,
    );
  }
  await assert.rejects(
    sendDiscord('https://example.com', 'test', async () => {
      throw new Error('must not call');
    }),
    /INVALID_WEBHOOK/,
  );
});
test('alert after two failures; suppress duplicates; recover; remind after six hours', () => {
  const first = transition(null, check('unhealthy'));
  assert.equal(first.alert, null);
  const second = transition(first.state, check('unhealthy', 15));
  assert.equal(second.alert, 'incident');
  const sent: MonitorState = {
    ...second.state,
    delivery: 'sent',
    notifiedAt: check('unhealthy', 15).checkedAt,
  };
  assert.equal(transition(sent, check('unhealthy', 30)).alert, null);
  assert.equal(transition(sent, check('unhealthy', 375)).alert, 'incident');
  assert.equal(transition(sent, check('healthy', 30)).alert, 'recovery');
  assert.equal(transition(sent, check('not_configured', 30)).alert, null);
});
test('probe detects structural changes, redirects, wrong content type and oversized responses', async () => {
  const probe = (response: Response) =>
    checkProtocol('https://example.ntou.edu.tw/login', '["login-form"]', async () => response);
  assert.equal(
    (
      await probe(
        new Response('<form id="login-form">', { headers: { 'Content-Type': 'text/html' } }),
      )
    ).status,
    'healthy',
  );
  assert.equal(
    (await probe(new Response('maintenance', { headers: { 'Content-Type': 'text/html' } }))).code,
    'PROTOCOL_MARKERS_CHANGED',
  );
  assert.equal((await probe(new Response(null, { status: 302 }))).code, 'HTTP_302');
  assert.equal((await probe(new Response('{}'))).code, 'CONTENT_TYPE_CHANGED');
  assert.equal(
    (
      await probe(
        new Response('x'.repeat(512 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } }),
      )
    ).code,
    'RESPONSE_TOO_LARGE',
  );
  assert.equal(
    (
      await checkProtocol('https://evil.example/login', '["form"]', async () => {
        throw new Error('must not fetch');
      })
    ).status,
    'not_configured',
  );
  assert.equal((await checkProtocol('', '[]')).status, 'not_configured');
  assert.equal(
    (
      await checkProtocol('https://example.ntou.edu.tw', '["form"]', async () => {
        throw new Error('timeout');
      })
    ).code,
    'NETWORK_OR_TIMEOUT',
  );
});
test('Discord failure persists pending incident and retries recovery', async () => {
  let state: MonitorState | null = {
    check: check('unhealthy'),
    failures: 2,
    incident: true,
    delivery: 'sent',
    notifiedAt: check('unhealthy').checkedAt,
  };
  const env = {
    DATA_SOURCE: 'demo',
    ALLOWED_ORIGINS: '',
    NTOU_USERNAME: '',
    NTOU_PASSWORD: '',
    NTOU_ENTRY_URL: 'https://example.ntou.edu.tw',
    NTOU_EXPECTED_MARKERS: '["form"]',
    DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/redacted',
    MONITOR: {
      get: async () => state,
      put: async (_key: string, value: string) => {
        state = JSON.parse(value);
      },
    },
  };
  const original = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('discord.com')) {
      attempts++;
      return attempts === 1 ? new Response(null, { status: 500 }) : Response.json({ id: '123456' });
    }
    return new Response('<form>', { headers: { 'Content-Type': 'text/html' } });
  };
  try {
    await runMonitor(env);
    assert.equal(state?.delivery, 'pending');
    assert.equal(state?.incident, true);
    await runMonitor(env);
    assert.equal(state?.incident, false);
    assert.equal(state?.delivery, 'sent');
    assert.equal(attempts, 2);
  } finally {
    globalThis.fetch = original;
  }
});

test('monitor storage failures are returned without throwing from the monitor core', async () => {
  const base = {
    NTOU_ENTRY_URL: 'https://example.ntou.edu.tw',
    NTOU_EXPECTED_MARKERS: '["form"]',
    DISCORD_WEBHOOK_URL: '',
  };
  const getFailure = await runMonitor({
    ...base,
    MONITOR: {
      get: async () => {
        throw new Error('KV unavailable');
      },
      put: async () => {},
    },
  });
  assert.deepEqual(getFailure, { persisted: false, operation: 'get', errorType: 'Error' });

  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('<form>', { headers: { 'Content-Type': 'text/html' } });
  try {
    const putFailure = await runMonitor({
      ...base,
      MONITOR: {
        get: async () => null,
        put: async () => {
          throw new Error('KV unavailable');
        },
      },
    });
    assert.deepEqual(putFailure, { persisted: false, operation: 'put', errorType: 'Error' });
  } finally {
    globalThis.fetch = original;
  }
});

test('Cron state records real receipt and suppresses repeat incident and recovery with fake providers', async () => {
  let saved: MonitorState | null = null;
  let healthy = false,
    messages = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('discord.com')) {
      messages++;
      assert.deepEqual(JSON.parse(String(init?.body)).allowed_mentions, { parse: [] });
      return Response.json({ id: String(messages) });
    }
    return new Response(healthy ? '<form>' : 'maintenance', {
      headers: { 'Content-Type': 'text/html' },
    });
  };
  const env = {
    NTOU_ENTRY_URL: 'https://example.ntou.edu.tw',
    NTOU_EXPECTED_MARKERS: '["form"]',
    DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/redacted',
    RELEASE_CHANNEL: 'staging',
    MONITOR: {
      get: async () => saved,
      put: async (_key: string, value: string) => {
        saved = JSON.parse(value);
      },
    },
  };
  const run = () =>
    runMonitor(env, {
      trigger: 'cloudflare-cron',
      cron: '* * * * *',
      scheduledAt: new Date().toISOString(),
    });
  const state = () => saved as unknown as MonitorState;
  try {
    await run();
    assert.equal(messages, 0);
    await run();
    assert.equal(messages, 1);
    assert.equal(state().lastNotification?.messageId, '1');
    await run();
    assert.equal(messages, 1);
    healthy = true;
    await run();
    assert.equal(messages, 2);
    assert.equal(state().lastNotification?.kind, 'recovery');
    await run();
    assert.equal(messages, 2);
    assert.equal(state().run?.trigger, 'cloudflare-cron');
    assert.equal(state().history?.length, 5);
    assert.equal(new Set(state().history?.map((item) => item.runId)).size, 5);
  } finally {
    globalThis.fetch = original;
  }
});
