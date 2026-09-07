import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkProtocol, transition, runMonitor, type MonitorState } from './health.ts';
import type { ProtocolCheck } from '../../packages/contracts/index.ts';

const check = (status: ProtocolCheck['status'], minutes = 0): ProtocolCheck => ({ status, code: status, scope: 'public-entry', checkedAt: new Date(Date.UTC(2026, 8, 7, 0, minutes)).toISOString() });
test('alert after two failures; suppress duplicates; recover; remind after six hours', () => {
  const first = transition(null, check('unhealthy'));
  assert.equal(first.alert, null);
  const second = transition(first.state, check('unhealthy', 15));
  assert.equal(second.alert, 'incident');
  const sent: MonitorState = { ...second.state, delivery: 'sent', notifiedAt: check('unhealthy', 15).checkedAt };
  assert.equal(transition(sent, check('unhealthy', 30)).alert, null);
  assert.equal(transition(sent, check('unhealthy', 375)).alert, 'incident');
  assert.equal(transition(sent, check('healthy', 30)).alert, 'recovery');
  assert.equal(transition(sent, check('not_configured', 30)).alert, null);
});
test('probe detects structural changes, redirects, wrong content type and oversized responses', async () => {
  const probe = (response: Response) => checkProtocol('https://example.ntou.edu.tw/login', '["login-form"]', async () => response);
  assert.equal((await probe(new Response('<form id="login-form">', { headers: { 'Content-Type': 'text/html' } }))).status, 'healthy');
  assert.equal((await probe(new Response('maintenance', { headers: { 'Content-Type': 'text/html' } }))).code, 'PROTOCOL_MARKERS_CHANGED');
  assert.equal((await probe(new Response(null, { status: 302 }))).code, 'HTTP_302');
  assert.equal((await probe(new Response('{}'))).code, 'CONTENT_TYPE_CHANGED');
  assert.equal((await probe(new Response('x'.repeat(512 * 1024 + 1), { headers: { 'Content-Type': 'text/html' } }))).code, 'RESPONSE_TOO_LARGE');
  assert.equal((await checkProtocol('https://evil.example/login', '["form"]', async () => { throw new Error('must not fetch'); })).status, 'not_configured');
  assert.equal((await checkProtocol('', '[]')).status, 'not_configured');
  assert.equal((await checkProtocol('https://example.ntou.edu.tw', '["form"]', async () => { throw new Error('timeout'); })).code, 'NETWORK_OR_TIMEOUT');
});
test('Discord failure persists pending incident and retries recovery', async () => {
  let state: MonitorState | null = { check: check('unhealthy'), failures: 2, incident: true, delivery: 'sent', notifiedAt: check('unhealthy').checkedAt };
  const env = {
    DATA_SOURCE: 'demo', ALLOWED_ORIGINS: '', NTOU_USERNAME: '', NTOU_PASSWORD: '',
    NTOU_ENTRY_URL: 'https://example.ntou.edu.tw', NTOU_EXPECTED_MARKERS: '["form"]',
    DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/test/redacted',
    MONITOR: { get: async () => state, put: async (_key: string, value: string) => { state = JSON.parse(value); } },
  };
  const original = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async url => {
    if (String(url).includes('discord.com')) { attempts++; return new Response(null, { status: attempts === 1 ? 500 : 204 }); }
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
  } finally { globalThis.fetch = original; }
});
