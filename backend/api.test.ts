import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from './api.ts';
import { createApiClient } from '../packages/api-client/index.ts';

const env = { DATA_SOURCE: 'demo', ALLOWED_ORIGINS: 'capacitor://localhost', NTOU_ENTRY_URL: '', NTOU_EXPECTED_MARKERS: '[]', DISCORD_WEBHOOK_URL: '', NTOU_USERNAME: '', NTOU_PASSWORD: '', MONITOR: { get: async () => null, put: async () => {} } };
test('API client consumes demo snapshot through HTTP contract', async () => {
  const client = createApiClient('https://api.example', async (input, init) => handleRequest(new Request(input, init), env));
  const snapshot = await client.getSnapshot();
  assert.equal(snapshot.source, 'demo');
  assert.equal(snapshot.courses.length, 7);
});
test('unknown route and invalid method return JSON and never cache; CORS is exact', async () => {
  const missing = await handleRequest(new Request('https://api.example/api/v9/missing', { headers: { Origin: 'https://evil.example' } }), env);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), 'no-store');
  assert.equal(missing.headers.get('Access-Control-Allow-Origin'), null);
  const denied = await handleRequest(new Request('https://api.example/api/v1/snapshot', { method: 'POST' }), env);
  assert.equal(denied.status, 405);
  const preflight = await handleRequest(new Request('https://api.example/api/v1/snapshot', { method: 'OPTIONS', headers: { Origin: 'capacitor://localhost' } }), env);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'capacitor://localhost');
});
test('real mode cannot fall back to demo; monitor starts unconfigured', async () => {
  const real = await handleRequest(new Request('https://api.example/api/v1/snapshot'), { ...env, DATA_SOURCE: 'ntou' });
  assert.equal(real.status, 401);
  const response = await handleRequest(new Request('https://api.example/api/v1/status'), env);
  const result = await response.json() as { data: { stale: boolean; protocol: { status: string } } };
  assert.equal(result.data.stale, true);
  assert.equal(result.data.protocol.status, 'not_configured');
});
test('monitor storage failure is explicit and not reported as healthy', async () => {
  const response = await handleRequest(new Request('https://api.example/api/v1/status'), {
    ...env,
    MONITOR: { get: async () => { throw new Error('KV unavailable'); }, put: async () => {} },
  });
  assert.equal(response.status, 503);
  const result = await response.json() as { error: { code: string }; requestId: string };
  assert.equal(result.error.code, 'UPSTREAM_UNAVAILABLE');
  assert.match(result.requestId, /^[0-9a-f-]{36}$/);
});
test('browser cross-origin and non-JSON login/logout are rejected before touching credentials', async () => {
  for (const path of ['login', 'logout']) {
    const response = await handleRequest(new Request(`https://api.example/api/v1/auth/${path}`, { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' }), env);
    assert.equal(response.status, 403);
    const form = await handleRequest(new Request(`https://api.example/api/v1/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=x' }), env);
    assert.equal(form.status, 403);
  }
});

test('API client preserves error request ID for support without exposing response internals', async () => {
  const client = createApiClient('', async () => Response.json({ error: { code: 'UPSTREAM_UNAVAILABLE', message: '暫時無法回應' }, requestId: 'synthetic-request' }, { status: 503 }));
  await assert.rejects(client.login('synthetic', 'synthetic'), (error: unknown) => {
    assert.equal((error as { requestId: string }).requestId, 'synthetic-request');
    return true;
  });
});

test('timetable API rejects invalid semester before transport and requires an authenticated session',async()=>{
 const invalid=await handleRequest(new Request('https://api.example/api/v1/timetable?term=114-5'),{...env,DATA_SOURCE:'ntou'});assert.equal(invalid.status,400);
 const denied=await handleRequest(new Request('https://api.example/api/v1/timetable?term=114-1'),{...env,DATA_SOURCE:'ntou'});assert.equal(denied.status,401);
});
