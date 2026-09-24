import { memorySessions } from './runtime/node/index.ts';
import { createSession, getSession, hash } from './auth/session.ts';
import { ProtocolError } from './adapters/ntou/http.ts';
import { CookieJar } from 'tough-cookie';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from './api.ts';
import { createApiClient } from '../packages/api-client/index.ts';
import type { MonitorState } from './monitoring/health.ts';

type MonitorStatusResponse = {
  data: {
    stale: boolean;
    protocol: { status: string };
    incident: boolean;
    consecutiveFailures: number;
    notification: { delivery: string };
  };
};

const env = {
  transport: async () => {
    throw Error('Unexpected test traffic');
  },
  DATA_SOURCE: 'demo',
  ALLOWED_ORIGINS: 'capacitor://localhost',
  NTOU_ENTRY_URL: '',
  NTOU_EXPECTED_MARKERS: '[]',
  DISCORD_WEBHOOK_URL: '',
  NTOU_USERNAME: '',
  NTOU_PASSWORD: '',
  MONITOR: { get: async () => null, put: async () => {} },
};

test('successful login returns the identity of that credential submission for later session comparison', async () => {
  const pages = [
    { url: 'https://ais.ntou.edu.tw/DefaultQ.aspx', html: "location.href='Default.aspx';" },
    {
      url: 'https://ais.ntou.edu.tw/Default.aspx',
      html: readFileSync('backend/fixtures/ntou-login.html', 'utf8'),
    },
    { url: 'https://ais.ntou.edu.tw/Default.aspx', html: '<script>doLogin();</script>' },
    { url: 'https://ais.ntou.edu.tw/MainFrame.aspx', html: '<iframe src="menu.aspx"></iframe>' },
  ];
  const transport: typeof fetch = async (input) => {
    if (String(input).includes('Captcha'))
      return new Response(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } });
    const page = pages.shift();
    assert.ok(page);
    assert.equal(String(input), page.url);
    return new Response(page.html, { headers: { 'Content-Type': 'text/html' } });
  };
  const response = await handleRequest(
    new Request('https://api.example/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'synthetic', password: 'synthetic' }),
    }),
    {
      ...env,
      transport,
      sessions: memorySessions(),
      SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      solveCaptcha: async () => 'AB12',
      LOGIN_LIMITER: { limit: async () => ({ success: true }) },
    },
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as { data: { authenticated: boolean; profileId: string } };
  assert.equal(body.data.authenticated, true);
  assert.equal(body.data.profileId, await hash('SYNTHETIC'));
  assert.ok(response.headers.get('Set-Cookie'));
});

for (const revoke of [false, true]) {
  test(`sync ${revoke ? 'rejects revocation at commit' : 'returns the authenticated identity'}`, async () => {
    const sessions = memorySessions();
    const secret = Buffer.alloc(32, 7).toString('base64');
    const session = await createSession(sessions, secret, {
      username: 'SYNTHETIC',
      cookies: await new CookieJar().serialize(),
    });
    const pages = [
      '<form></form><script>tree.lastIndex = 0</script><a title="教務系統" href="/grades.aspx">Grades</a>',
      '<form></form>',
      `<table id="DataGrid"><tr><td onclick="doEdit1_2(this, 'STNO|SYNTHETIC')"></td></tr></table><script>viewpage = '/detail.aspx'</script>`,
      '<form><span id="M_STNO">SYNTHETIC</span><a id="ReQuery">Query</a></form>',
      readFileSync('backend/fixtures/ntou-grades.html', 'utf8'),
    ];
    const transport: typeof fetch = async () => {
      const html = pages.shift();
      assert.ok(html, 'unexpected upstream request');
      return new Response(html, { headers: { 'Content-Type': 'text/html' } });
    };
    const commit = sessions.update;
    let commits = 0;
    sessions.update = async (...args) => {
      commits++;
      // Revocation occurs after all reads/encryption, just before the atomic write.
      if (revoke) await sessions.delete(args[0]);
      return commit(...args);
    };
    const response = await handleRequest(
      new Request('https://api.example/api/v1/sync?section=grades', {
        headers: { Cookie: `__Host-ntouer-session=${session.token}` },
      }),
      { ...env, transport, sessions, SESSION_ENCRYPTION_KEY: secret },
    );
    const result = (await response.json()) as {
      data?: { profileId: string };
      error?: { code: string };
    };
    assert.equal(pages.length, 0);
    assert.equal(commits, 1);
    assert.equal(response.status, revoke ? 401 : 200);
    if (revoke) {
      assert.equal(result.error?.code, 'UNAUTHORIZED');
      assert.equal(result.data, undefined);
      assert.equal(response.headers.get('Set-Cookie'), null);
      assert.equal(await getSession(sessions, secret, session.token), null);
    } else {
      assert.equal(result.data?.profileId, await hash('SYNTHETIC'));
      const now = Math.floor(Date.now() / 1000);
      assert.equal(await sessions.acquire(await hash(session.token), now, now + 120), true);
    }
  });
}

test('a late upstream expiry cannot clear or revoke a replacement login', async () => {
  const sessions = memorySessions();
  const secret = Buffer.alloc(32, 7).toString('base64');
  const payload = { username: 'SYNTHETIC', cookies: await new CookieJar().serialize() };
  const old = await createSession(sessions, secret, payload);
  let replacement: Awaited<ReturnType<typeof createSession>> | undefined;
  const transport: typeof fetch = async () => {
    replacement = await createSession(sessions, secret, payload);
    return new Response(readFileSync('backend/fixtures/ntou-session-expired.html', 'utf8'), {
      headers: { 'Content-Type': 'text/html' },
    });
  };
  const request = () =>
    new Request('https://api.example/api/v1/sync?section=grades', {
      headers: { Cookie: `__Host-ntouer-session=${old.token}` },
    });
  const runtime = { ...env, transport, sessions, SESSION_ENCRYPTION_KEY: secret };
  for (const response of [
    await handleRequest(request(), runtime),
    await handleRequest(request(), runtime),
  ]) {
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
  assert.ok(replacement);
  assert.ok(await getSession(sessions, secret, replacement.token));
});
test('API client consumes demo snapshot through HTTP contract', async () => {
  const client = createApiClient('https://api.example', async (input, init) =>
    handleRequest(new Request(input, init), env),
  );
  const snapshot = await client.getSnapshot();
  assert.equal(snapshot.source, 'demo');
  assert.equal(snapshot.courses.length, 7);
});
test('unknown route and invalid method return JSON and never cache; CORS is exact', async () => {
  const missing = await handleRequest(
    new Request('https://api.example/api/v9/missing', {
      headers: { Origin: 'https://evil.example' },
    }),
    env,
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), 'no-store');
  assert.equal(missing.headers.get('Access-Control-Allow-Origin'), null);
  const denied = await handleRequest(
    new Request('https://api.example/api/v1/snapshot', { method: 'POST' }),
    env,
  );
  assert.equal(denied.status, 405);
  const preflight = await handleRequest(
    new Request('https://api.example/api/v1/snapshot', {
      method: 'OPTIONS',
      headers: { Origin: 'capacitor://localhost' },
    }),
    env,
  );
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost');
});
test('real mode cannot fall back to demo; monitor starts unconfigured', async () => {
  const real = await handleRequest(new Request('https://api.example/api/v1/snapshot'), {
    ...env,
    DATA_SOURCE: 'ntou',
  });
  assert.equal(real.status, 401);
  const response = await handleRequest(new Request('https://api.example/api/v1/status'), env);
  const result = (await response.json()) as {
    data: { stale: boolean; protocol: { status: string } };
  };
  assert.equal(result.data.stale, true);
  assert.equal(result.data.protocol.status, 'not_configured');
});

for (const [label, checkedAt, stale] of [
  ['current', '2026-03-01T00:00:00.000Z', false],
  ['within limit', '2026-02-28T23:15:00.001Z', false],
  ['exactly 45 minutes', '2026-02-28T23:15:00.000Z', false],
  ['expired by one millisecond', '2026-02-28T23:14:59.999Z', true],
  ['future by one millisecond', '2026-03-01T00:00:00.001Z', true],
  ['far future', '2099-01-01T00:00:00.000Z', true],
  ['invalid', 'invalid', true],
  ['missing', undefined, true],
  ['null', null, true],
  ['empty', '', true],
  ['numeric', 1772323200000, true],
  ['array', ['2026-03-01T00:00:00.000Z'], true],
  ['object', {}, true],
  ['date overflow', '2026-02-29T00:00:00.000Z', true],
  ['date only', '2026-03-01', true],
  ['no timezone', '2026-03-01T00:00:00.000', true],
  ['noncanonical timezone', '2026-03-01T08:00:00.000+08:00', true],
] as const) {
  test(`monitor freshness: ${label}`, async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 2, 1) });
    // Storage is an untrusted JSON boundary, including values outside its static type.
    const state = {
      check: { checkedAt, status: 'degraded', scope: 'public-entry', code: 'MARKERS_MISSING' },
      failures: 2,
      incident: true,
      notifiedAt: null,
      delivery: 'pending',
    } as unknown as MonitorState;
    const response = await handleRequest(new Request('https://api.example/api/v1/status'), {
      ...env,
      MONITOR: { get: async () => state, put: async () => {} },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const { data } = (await response.json()) as MonitorStatusResponse;
    assert.equal(data.stale, stale);
    assert.equal(data.protocol.status, 'degraded');
    assert.equal(data.incident, true);
    assert.equal(data.consecutiveFailures, 2);
    assert.equal(data.notification.delivery, 'pending');
  });
}

test('monitor state without a check is stale and unconfigured', async () => {
  for (const state of [{}, { check: null }]) {
    const response = await handleRequest(new Request('https://api.example/api/v1/status'), {
      ...env,
      MONITOR: { get: async () => state as unknown as MonitorState, put: async () => {} },
    });
    assert.equal(response.status, 200);
    const { data } = (await response.json()) as MonitorStatusResponse;
    assert.equal(data.stale, true);
    assert.equal(data.protocol.status, 'not_configured');
  }
});

test('monitor storage failure is explicit and not reported as healthy', async () => {
  const response = await handleRequest(new Request('https://api.example/api/v1/status'), {
    ...env,
    MONITOR: {
      get: async () => {
        throw new Error('KV unavailable');
      },
      put: async () => {},
    },
  });
  assert.equal(response.status, 503);
  const result = (await response.json()) as { error: { code: string }; requestId: string };
  assert.equal(result.error.code, 'UPSTREAM_UNAVAILABLE');
  assert.match(result.requestId, /^[0-9a-f-]{36}$/);
});
test('browser cross-origin and non-JSON login/logout are rejected before touching credentials', async () => {
  for (const path of ['login', 'logout']) {
    const response = await handleRequest(
      new Request(`https://api.example/api/v1/auth/${path}`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: '{}',
      }),
      env,
    );
    assert.equal(response.status, 403);
    const form = await handleRequest(
      new Request(`https://api.example/api/v1/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'username=x',
      }),
      env,
    );
    assert.equal(form.status, 403);
  }
});

test('API client preserves error request ID for support without exposing response internals', async () => {
  const client = createApiClient('', async () =>
    Response.json(
      {
        error: { code: 'UPSTREAM_UNAVAILABLE', message: '暫時無法回應' },
        requestId: 'synthetic-request',
      },
      { status: 503 },
    ),
  );
  await assert.rejects(client.login('synthetic', 'synthetic'), (error: unknown) => {
    assert.equal((error as { requestId: string }).requestId, 'synthetic-request');
    return true;
  });
});

test('timetable API rejects invalid semester before transport and requires an authenticated session', async () => {
  const invalid = await handleRequest(
    new Request('https://api.example/api/v1/timetable?term=114-5'),
    { ...env, DATA_SOURCE: 'ntou' },
  );
  assert.equal(invalid.status, 400);
  const denied = await handleRequest(
    new Request('https://api.example/api/v1/timetable?term=114-1'),
    { ...env, DATA_SOURCE: 'ntou' },
  );
  assert.equal(denied.status, 401);
});

test('anonymous session discovery is public while school sections require login', async () => {
  const real = { ...env, DATA_SOURCE: 'ntou' };
  const r = await handleRequest(new Request('https://api.example/api/v1/auth/session'), real);
  assert.equal(r.status, 200);
  assert.equal(
    ((await r.json()) as { data: { authenticated: boolean } }).data.authenticated,
    false,
  );
  for (const section of ['courses', 'grades'])
    assert.equal(
      (await handleRequest(new Request('https://api.example/api/v1/sync?section=' + section), real))
        .status,
      401,
    );
  assert.equal(
    (await handleRequest(new Request('https://api.example/api/v1/calendar?term=invalid'), real))
      .status,
    400,
  );
});

test('invalid login cannot revoke an existing account session', async () => {
  const sessions = memorySessions(),
    secret = Buffer.alloc(32, 7).toString('base64');
  const previous = await createSession(sessions, secret, {
    username: 'SYNTHETIC',
    cookies: await new CookieJar().serialize(),
  });
  const fixture = readFileSync('backend/fixtures/ntou-login.html', 'utf8');
  const transport: typeof fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path === '/DefaultQ.aspx')
      return new Response("location.href='Default.aspx';", {
        headers: { 'Content-Type': 'text/html' },
      });
    if (path.includes('Captcha'))
      return new Response('synthetic-image', { headers: { 'Content-Type': 'image/png' } });
    return new Response(
      init?.method === 'POST' ? '<script>alert("Invalid login");</script>' : fixture,
      { headers: { 'Content-Type': 'text/html' } },
    );
  };
  const response = await handleRequest(
    new Request('https://api.example/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'synthetic', password: 'wrong' }),
    }),
    {
      ...env,
      DATA_SOURCE: 'ntou',
      transport,
      sessions,
      SESSION_ENCRYPTION_KEY: secret,
      solveCaptcha: async () => 'AB12',
      LOGIN_LIMITER: { limit: async () => ({ success: true }) },
    },
  );
  assert.equal(response.status, 401);
  assert.ok(await getSession(sessions, secret, previous.token));
});

test('school transport failure exposes a fixed diagnostic code without response internals', async () => {
  const transport: typeof fetch = async () => {
    throw Error('sensitive upstream internals');
  };
  const response = await handleRequest(
    new Request('https://api.example/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'synthetic', password: 'synthetic' }),
    }),
    {
      ...env,
      DATA_SOURCE: 'ntou',
      transport,
      sessions: memorySessions(),
      SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      solveCaptcha: async () => 'AB12',
      LOGIN_LIMITER: { limit: async () => ({ success: true }) },
    },
  );
  const result = (await response.json()) as {
    error: { code: string; diagnosticCode: string };
    requestId: string;
  };
  assert.equal(response.status, 503);
  assert.equal(result.error.code, 'UPSTREAM_UNAVAILABLE');
  assert.equal(result.error.diagnosticCode, 'UPSTREAM_NETWORK_ERROR');
  assert.ok(result.requestId);
  assert.equal(JSON.stringify(result).includes('sensitive'), false);
});

test('IP and account login limits stop before school traffic with distinct safe diagnostics', async () => {
  const transport: typeof fetch = async () => {
    assert.fail('limited login must not reach school');
  };
  for (const scope of ['ip', 'account']) {
    const calls: string[] = [];
    const response = await handleRequest(
      new Request('https://api.example/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'synthetic', password: 'synthetic' }),
      }),
      {
        ...env,
        DATA_SOURCE: 'ntou',
        transport,
        sessions: memorySessions(),
        SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
        solveCaptcha: async () => 'AB12',
        LOGIN_LIMITER: {
          limit: async ({ key }) => {
            calls.push(key);
            return { success: !key.startsWith(scope + ':') };
          },
        },
      },
    );
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '60');
    const result = (await response.json()) as { error: { diagnosticCode: string } };
    assert.equal(
      result.error.diagnosticCode,
      scope === 'ip' ? 'LOGIN_IP_RATE_LIMIT' : 'LOGIN_ACCOUNT_RATE_LIMIT',
    );
    assert.equal(calls.length, scope === 'ip' ? 1 : 2);
  }
});
test('sync lock collision is distinguished from login throttling', async () => {
  const sessions = memorySessions(),
    secret = Buffer.alloc(32, 7).toString('base64');
  const previous = await createSession(sessions, secret, {
    username: 'SYNTHETIC',
    cookies: await new CookieJar().serialize(),
  });
  const response = await handleRequest(
    new Request('https://api.example/api/v1/sync?section=courses', {
      headers: { Cookie: previous.cookie.split(';')[0] },
    }),
    {
      ...env,
      DATA_SOURCE: 'ntou',
      sessions: { ...sessions, acquire: async () => false },
      SESSION_ENCRYPTION_KEY: secret,
    },
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '5');
  const result = (await response.json()) as { error: { diagnosticCode: string } };
  assert.equal(result.error.diagnosticCode, 'SYNC_ALREADY_RUNNING');
});

test('OCR saturation is retryable busy service, not wrong credentials or automatic retry', async () => {
  let calls = 0;
  const fixture = readFileSync('backend/fixtures/ntou-login.html', 'utf8');
  const transport: typeof fetch = async (input, init) => {
    assert.equal(init?.method, 'GET', 'busy OCR must never submit credentials');
    if (String(input).includes('Captcha'))
      return new Response(new Uint8Array([1]), { headers: { 'Content-Type': 'image/png' } });
    return new Response(
      new URL(String(input)).pathname === '/DefaultQ.aspx'
        ? "location.href='Default.aspx';"
        : fixture,
      { headers: { 'Content-Type': 'text/html' } },
    );
  };
  const response = await handleRequest(
    new Request('https://api.example/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'synthetic', password: 'synthetic' }),
    }),
    {
      ...env,
      DATA_SOURCE: 'ntou',
      transport,
      sessions: memorySessions(),
      SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      LOGIN_LIMITER: { limit: async () => ({ success: true }) },
      solveCaptcha: async () => {
        calls++;
        throw new ProtocolError('SERVICE_BUSY');
      },
    },
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '5');
  const result = (await response.json()) as { error: { code: string }; requestId: string };
  assert.equal(result.error.code, 'SERVICE_BUSY');
  assert.ok(result.requestId);
  assert.equal(calls, 1);
});
