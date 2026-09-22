import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openNodeStorage } from './sqlite.ts';
import { nodeRuntime } from './index.ts';
import { createNodeServer } from './server.ts';
import { AisSession } from '../../adapters/ntou/http.ts';

test('Node HTTP login, restart, identity, CSRF, logout and revocation use the persistent shared contract', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ntouer-http-'));
  const file = join(dir, 'api.sqlite');
  const secret = Buffer.alloc(32, 7).toString('base64');
  const fixture = readFileSync(new URL('../../fixtures/ntou-login.html', import.meta.url), 'utf8');
  let posts = 0,
    ocrCalls = 0;
  t.mock.method(AisSession.prototype, 'page', async (path: string, fields?: URLSearchParams) => {
    const url = new URL(path, 'https://ais.ntou.edu.tw');
    let html: string;
    if (url.pathname === '/DefaultQ.aspx') html = "location.href='Default.aspx';";
    else if (url.pathname === '/MainFrame.aspx')
      html = '<frameset><frame src="MenuTree.aspx"></frameset>';
    else if (fields) {
      posts++;
      assert.equal(fields.get('M_PORTAL_LOGIN_ACNT'), 'SYNTHETIC');
      assert.equal(fields.get('LoginPWD'), 'synthetic-password');
      assert.equal(fields.get('M_PW2'), 'AB12');
      html = "<script>location.href='MainFrame.aspx';</script>";
    } else html = fixture;
    return { url: url.href, html };
  });
  t.mock.method(AisSession.prototype, 'request', async () => ({
    url: 'https://ais.ntou.edu.tw/Temp/Captcha/synthetic.png',
    type: 'image/png',
    bytes: new Uint8Array([1, 2, 3]),
  }));
  let storage = openNodeStorage(file);
  const runtime = () =>
    nodeRuntime({
      ...storage,
      SESSION_ENCRYPTION_KEY: secret,
      solveCaptcha: async (bytes, type) => {
        ocrCalls++;
        assert.deepEqual(bytes, new Uint8Array([1, 2, 3]));
        assert.equal(type, 'image/png');
        return 'AB12';
      },
    });
  let server = createNodeServer(runtime(), 'https://school.example');
  async function start() {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    return `http://127.0.0.1:${address.port}`;
  }
  async function stop() {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  try {
    let base = await start();
    const response = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://school.example' },
      body: JSON.stringify({ username: 'synthetic', password: 'synthetic-password' }),
    });
    assert.equal(response.status, 200);
    assert.equal(posts, 1);
    assert.equal(ocrCalls, 1);
    const cookie = response.headers.get('set-cookie')!;
    assert.match(cookie, /Secure; HttpOnly; SameSite=Lax; Max-Age=1800/);
    const headers = { Cookie: cookie.split(';')[0] };
    await stop();
    storage.close();
    storage = openNodeStorage(file);
    server = createNodeServer(runtime(), 'https://school.example');
    base = await start();
    const session = await fetch(base + '/api/v1/auth/session', { headers });
    const body = (await session.json()) as { data: { authenticated: boolean; profileId: string } };
    assert.equal(body.data.authenticated, true);
    assert.ok(body.data.profileId);
    const hostile = await fetch(base + '/api/v1/auth/logout', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: '{}',
    });
    assert.equal(hostile.status, 403);
    const logout = await fetch(base + '/api/v1/auth/logout', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Origin: 'https://school.example' },
      body: '{}',
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/);
    assert.equal((await fetch(base + '/api/v1/snapshot', { headers })).status, 401);
    await stop();
    storage.close();
    storage = openNodeStorage(file);
    server = createNodeServer(runtime(), 'https://school.example');
    base = await start();
    assert.equal((await fetch(base + '/api/v1/snapshot', { headers })).status, 401);
  } finally {
    await stop();
    storage.close();
    rmSync(dir, { recursive: true });
  }
});
