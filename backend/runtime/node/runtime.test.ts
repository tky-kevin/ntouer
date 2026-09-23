import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { memorySessions, memoryLimiter, nodeRuntime } from './index.ts';
import { createNodeServer } from './server.ts';
import { createSession, getSession, deleteSession, hash } from '../../auth/session.ts';
import { CookieJar } from 'tough-cookie';
import { runScheduled } from '../../scheduled.ts';
import { verifySessionCommit } from '../session-contract.ts';

test('memory sessions fence stale writes and lock releases', async () => {
  await verifySessionCommit(memorySessions());
});

test('session port preserves encryption, revocation, expiry and atomic locking', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const store = memorySessions();
  const secret = Buffer.alloc(32, 7).toString('base64');
  const payload = { username: 'SYNTHETIC', cookies: await new CookieJar().serialize() };
  const session = await createSession(store, secret, payload);
  const id = await hash(session.token),
    now = Math.floor(Date.now() / 1000);
  assert.deepEqual(await getSession(store, secret, session.token), {
    ...payload,
    expiresAt: now + 1800,
  });
  assert.ok(!(await store.get(id, now))!.payload.includes('SYNTHETIC'));
  assert.deepEqual(
    await Promise.all([store.acquire(id, now, now + 120), store.acquire(id, now, now + 120)]),
    [true, false],
  );
  await store.release(id, now + 120);
  assert.equal(await store.acquire(id, now, now + 120), true);
  await deleteSession(store, session.token);
  assert.equal(await getSession(store, secret, session.token), null);
  await store.update(id, 'late write', now, now + 120);
  assert.equal(await store.get(id, now), null);
  await store.insert('expired', 'encrypted', now);
  assert.equal(await store.get('expired', now), null);
  assert.equal(await store.acquire('expired', now, now + 120), false);
  await store.prune(now);
  assert.equal(await store.get('expired', now - 1), null);
});
test('node limiter is instance-local and resets after a minute', async () => {
  let now = 0;
  const limiter = memoryLimiter(() => now);
  for (let i = 0; i < 5; i++) assert.equal((await limiter.limit({ key: 'ip:a' })).success, true);
  assert.equal((await limiter.limit({ key: 'ip:a' })).success, false);
  assert.equal((await memoryLimiter().limit({ key: 'ip:a' })).success, true);
  now = 60000;
  assert.equal((await limiter.limit({ key: 'ip:a' })).success, true);
});
test('Node HTTP serves shared API, rejects oversized input and ignores spoofed IP/Host', async () => {
  const seen: string[] = [];
  const runtime = nodeRuntime({
    SESSION_ENCRYPTION_KEY: 'configured',
    solveCaptcha: async () => 'TEST',
    LOGIN_LIMITER: {
      async limit({ key }) {
        seen.push(key);
        return { success: true };
      },
    },
  });
  const server = createNodeServer(runtime, 'http://127.0.0.1');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const demo = await fetch(base + '/api/v1/demo');
    assert.equal(demo.status, 200);
    assert.equal(demo.headers.get('cache-control'), 'no-store');
    assert.equal(((await demo.json()) as { data: { source: string } }).data.source, 'demo');
    assert.equal((await fetch(base + '/api/v1/snapshot')).status, 401);
    const response = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': 'attacker',
        'X-Forwarded-For': 'attacker',
      },
      body: '{}',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(seen, ['ip:127.0.0.1']);
    const hostile = await fetch(base + '/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Host: 'evil.example',
        Origin: 'http://evil.example',
      },
      body: '{}',
    });
    assert.equal(hostile.status, 403);
    assert.equal(
      (await fetch(base + '/api/v1/auth/login', { method: 'POST', body: 'x'.repeat(4097) })).status,
      413,
    );
    const oversized = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      body: 'x'.repeat(4097),
    });
    const failure = (await oversized.json()) as { requestId: string; error: { code: string } };
    assert.equal(failure.error.code, 'INVALID_REQUEST');
    assert.equal(failure.requestId, oversized.headers.get('x-request-id'));
    for (const path of [
      '//evil.example/api/v1/auth/logout',
      '/\\evil.example/api/v1/auth/logout',
      'http://evil.example/api/v1/demo',
    ]) {
      const result = await new Promise<{ status?: number; body: string; cache?: string }>(
        (resolve, reject) => {
          const req = httpRequest(base, { path }, (res) => {
            let body = '';
            res.on('data', (chunk) => {
              body += chunk;
            });
            res.on('end', () =>
              resolve({ status: res.statusCode, body, cache: res.headers['cache-control'] }),
            );
          });
          req.on('error', reject);
          req.end();
        },
      );
      assert.equal(result.status, 400);
      assert.equal(result.cache, 'no-store');
      assert.ok(JSON.parse(result.body).requestId);
    }
    runtime.solveCaptcha = undefined;
    assert.equal(
      (
        await fetch(base + '/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
      503,
    );
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
  }
});
test('shared scheduled job writes monitor state and prunes expired sessions', async () => {
  const runtime = nodeRuntime();
  await runtime.sessions!.insert('old', 'opaque', 0);
  await runScheduled(runtime);
  assert.equal((await runtime.MONITOR.get('protocol:v1', 'json'))?.check.status, 'not_configured');
  assert.equal(await runtime.sessions!.get('old', -1), null);
});

test('HTTP admission rejects overload before processing while health and released slots remain available', async () => {
  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }
  const entered = deferred(),
    hold = deferred();
  let calls = 0;
  const runtime = nodeRuntime({
    MONITOR: {
      async get() {
        calls++;
        entered.resolve();
        await hold.promise;
        return null;
      },
      async put() {},
    },
  });
  const server = createNodeServer(runtime, 'https://school.example', { maxInFlight: 1 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;
  const first = fetch(base + '/api/v1/status');
  try {
    await entered.promise;
    const busy = await fetch(base + '/api/v1/status');
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get('retry-after'), '5');
    assert.equal(busy.headers.get('cache-control'), 'no-store');
    const body = (await busy.json()) as { error: { code: string }; requestId: string };
    assert.equal(body.error.code, 'SERVICE_BUSY');
    assert.equal(body.requestId, busy.headers.get('x-request-id'));
    assert.equal(calls, 1);
    assert.equal((await fetch(base + '/api/v1/health')).status, 200);
    hold.resolve();
    assert.equal((await first).status, 200);
    assert.equal((await fetch(base + '/api/v1/status')).status, 200);
  } finally {
    hold.resolve();
    await first;
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
  }
});

test('new same-account session atomically retires the old token without affecting another account', async () => {
  const store = memorySessions(),
    secret = Buffer.alloc(32, 7).toString('base64');
  const payload = { username: 'SYNTHETIC', cookies: await new CookieJar().serialize() };
  const old = await createSession(store, secret, payload);
  const other = await createSession(store, secret, { ...payload, username: 'OTHER' });
  const replacement = await createSession(store, secret, payload);
  assert.equal(await getSession(store, secret, old.token), null);
  assert.ok(await getSession(store, secret, replacement.token));
  assert.ok(await getSession(store, secret, other.token));
  await store.update(await hash(old.token), 'late write', 1, 121);
  assert.equal(await getSession(store, secret, old.token), null);
  const lastTwo = await Promise.all([
    createSession(store, secret, payload),
    createSession(store, secret, payload),
  ]);
  assert.equal(
    (await Promise.all(lastTwo.map((s) => getSession(store, secret, s.token)))).filter(Boolean)
      .length,
    1,
  );
});
