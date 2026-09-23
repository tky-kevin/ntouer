import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

const execute = promisify(execFile);
const id = `ntouer-smoke-${randomBytes(5).toString('hex')}`;
const api = `${id}-api`,
  web = `${id}-web`,
  volume = `${id}-state`;
const key = randomBytes(32).toString('base64');
async function docker(...args) {
  try {
    const result = await execute('docker', args, {
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 1024 * 1024,
    });
    return result.stdout.trim();
  } catch {
    // Commands can contain synthetic session tokens; do not dump arguments or output.
    throw new Error(`Docker ${args[0]} failed`);
  }
}
async function get(path, options = {}) {
  // Probe HTTPS entirely inside the isolated network; no host ports or external egress.
  // The local test CA is accepted only by this throwaway probe, never by the API.
  const config = {
    hostname: 'web',
    port: 443,
    servername: 'localhost',
    path,
    rejectUnauthorized: false,
    headers: { Host: 'localhost', ...options.headers },
    method: options.method || 'GET',
  };
  const result = await docker(
    'exec',
    api,
    'node',
    '--input-type=module',
    '-e',
    `
    import {request} from 'node:https';
    const req=request(${JSON.stringify(config)}, res=>{
      let body='';res.setEncoding('utf8');res.on('data',chunk=>{body+=chunk});
      res.on('end',()=>console.log(JSON.stringify({status:res.statusCode,headers:res.headers,body})));
    });
    req.setTimeout(5000,()=>req.destroy());req.on('error',()=>{process.exitCode=1});
    req.end(${JSON.stringify(options.body)});`,
  );
  return JSON.parse(result);
}
async function waitHealthy() {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    try {
      if ((await get('/api/v1/health')).status === 200) return;
    } catch {
      /* startup */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Deployment did not become healthy');
}
try {
  // No egress: this verifies packaged OCR needs neither a cloud provider nor downloads.
  await docker('network', 'create', '--internal', id);
  await docker('volume', 'create', volume);
  await docker(
    'run',
    '-d',
    '--name',
    api,
    '--init',
    '--network',
    id,
    '--network-alias',
    'api',
    '--read-only',
    '--tmpfs',
    '/tmp',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '-v',
    `${volume}:/app/data`,
    '-e',
    'API_ORIGIN=https://localhost',
    '-e',
    'PUBLIC_WEB_ORIGIN=https://localhost',
    '-e',
    `SESSION_ENCRYPTION_KEY=${key}`,
    'ntouer-node-api:local',
  );
  await docker(
    'run',
    '-d',
    '--name',
    web,
    '--network',
    id,
    '--network-alias',
    'web',
    '-e',
    'SITE_ADDRESS=https://localhost',
    'ntouer-node-web:local',
  );
  await waitHealthy();
  const shell = await get('/');
  assert.equal(shell.status, 200);
  assert.match(shell.body, /<html/);
  assert.equal(shell.headers['cache-control'], 'no-cache');
  const missingApi = await get('/api/v1/nonexistent');
  assert.equal(missingApi.status, 404);
  assert.equal(missingApi.headers['cache-control'], 'no-store');
  assert.ok(JSON.parse(missingApi.body).requestId);
  const status = JSON.parse((await get('/api/v1/status')).body);
  assert.equal(status.data.stale, true);
  assert.equal(status.data.protocol.status, 'not_configured');
  assert.equal((await get('/api/v1/snapshot')).status, 401);
  assert.equal(
    (
      await get('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://localhost' },
        body: '{}',
      })
    ).status,
    400,
  );
  const ocr = JSON.parse(
    await docker('exec', api, '/opt/ocr/bin/python', 'backend/runtime/node/ocr/smoke.py'),
  );
  assert.equal(ocr.matched, ocr.samples);
  assert.equal(ocr.invalidImageRejected, true);
  // Seed only a synthetic encrypted session; never contact the school.
  const token = await docker(
    'exec',
    api,
    'node',
    '--input-type=module',
    '-e',
    `
    import {openNodeStorage} from './backend/runtime/node/sqlite.ts';
    import {createSession} from './backend/auth/session.ts';
    import {CookieJar} from 'tough-cookie';
    const s=openNodeStorage(process.env.NODE_DATABASE_PATH);
    const c=await createSession(s.sessions,process.env.SESSION_ENCRYPTION_KEY,{username:'SYNTHETIC',cookies:await new CookieJar().serialize()});
    console.log(c.token);s.close();`,
  );
  const headers = { Cookie: `__Host-ntouer-session=${token}` };
  assert.equal(
    JSON.parse((await get('/api/v1/auth/session', { headers })).body).data.authenticated,
    true,
  );
  await docker('stop', '-t', '110', api);
  assert.equal(await docker('inspect', '--format', '{{.State.ExitCode}}', api), '0');
  await docker('start', api);
  await waitHealthy();
  assert.equal(
    JSON.parse((await get('/api/v1/auth/session', { headers })).body).data.authenticated,
    true,
  );
  assert.equal(
    (
      await get('/api/v1/auth/logout', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', Origin: 'https://localhost' },
        body: '{}',
      })
    ).status,
    200,
  );
  assert.equal(
    JSON.parse((await get('/api/v1/auth/session', { headers })).body).data.authenticated,
    false,
  );
  console.log(
    JSON.stringify({
      event: 'node_deployment_verified',
      https: true,
      persistentSession: true,
      revocation: true,
      gracefulShutdown: true,
      ocrOffline: ocr,
      externalRequests: false,
    }),
  );
} finally {
  // Only randomly named test resources created above are removed.
  await docker('rm', '-f', '-v', web, api).catch(() => {});
  await docker('volume', 'rm', volume).catch(() => {});
  await docker('network', 'rm', id).catch(() => {});
}
