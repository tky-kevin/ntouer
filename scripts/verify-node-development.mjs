import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes, X509Certificate } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

// Real Compose Watch, HTTPS, React state, SQLite and OCR; never edit the checkout
// or use the user's project, credentials, volumes or browser profile.
const execute = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), 'ntouer-dev-test-'));
const project = `ntouer-dev-test-${randomBytes(5).toString('hex')}`;
const sessionKey = randomBytes(32).toString('base64');
let watcher, browser;
let watchOutput = '';
const args = [
  'compose',
  '-p',
  project,
  '--env-file',
  join(root, 'test.env'),
  '-f',
  join(root, 'deploy/node/compose.yaml'),
  '-f',
  join(root, 'deploy/node/compose.dev.yaml'),
  '-f',
  join(root, 'test.json'),
];
async function docker(...command) {
  try {
    return (
      await execute('docker', command, {
        windowsHide: true,
        timeout: 150000,
        maxBuffer: 2 * 1024 * 1024,
      })
    ).stdout.trim();
  } catch (error) {
    // Startup diagnostics contain only this test project's generated config.
    // Never print exec output, which can include the synthetic session token.
    if (command.includes('up'))
      console.error(String(error.stderr || '').replaceAll(sessionKey, '[redacted]'));
    // An exec result can contain a synthetic session token; never dump it.
    throw Error(`Docker ${command[0]} failed`);
  }
}
const compose = (...command) => docker(...args, ...command);
async function until(check, label) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return;
    await delay(500);
  }
  throw Error(`Timed out: ${label}`);
}
const component = (label) => `import {useState} from 'react';
export default function Probe(){const [count,setCount]=useState(0);
return <button onClick={()=>setCount(count+1)}>${label} {count}</button>;}`;

try {
  for (const path of [
    'deploy/node',
    'backend',
    'packages',
    'src',
    'public',
    'package.json',
    'package-lock.json',
    'index.html',
    'vite.config.ts',
    'tsconfig.json',
    '.dockerignore',
  ]) {
    await cp(path, join(root, path), {
      recursive: true,
      filter: (source) =>
        !/(?:^|[\\/])(?:\.env[^\\/]*|\.dev\.vars[^\\/]*|__pycache__)$/.test(source),
    });
  }
  await writeFile(
    join(root, 'test.env'),
    `SITE_ADDRESS=https://localhost\nAPI_ORIGIN=https://localhost\nSESSION_ENCRYPTION_KEY=${sessionKey}\n`,
    { mode: 0o600 },
  );
  // The only published endpoint is an ephemeral loopback port; API cannot egress.
  // Reset inherited ports before applying the dynamic test binding.
  const override = join(root, 'deploy/node/compose.dev.yaml');
  await writeFile(
    override,
    (await readFile(override, 'utf8')).replace(
      "- '127.0.0.1:80:80'\n      - '127.0.0.1:443:443'",
      "- '127.0.0.1::443'",
    ),
  );
  await writeFile(
    join(root, 'test.json'),
    JSON.stringify({
      networks: { default: { internal: true }, ingress: {} },
      services: { web: { networks: ['default', 'ingress'] } },
    }),
  );
  await writeFile(join(root, 'src/DevProbe.tsx'), component('Before'));
  await writeFile(join(root, 'src/dev-probe.css'), 'button { color: rgb(1, 2, 3); }');
  await writeFile(
    join(root, 'src/main.tsx'),
    "import {createRoot} from 'react-dom/client'; import Probe from './DevProbe'; import './dev-probe.css'; createRoot(document.getElementById('root')!).render(<Probe/>);",
  );
  await compose('up', '-d', '--no-build', '--wait', '--wait-timeout', '90');
  // Images contain the real app. Seed only the three synthetic UI fixtures as
  // the service user before watching, without relying on newer initial_sync.
  const fixtures = {};
  for (const file of ['DevProbe.tsx', 'dev-probe.css', 'main.tsx'])
    fixtures[file] = await readFile(join(root, 'src', file), 'utf8');
  await compose(
    'exec',
    '-T',
    'vite',
    'node',
    '--input-type=module',
    '-e',
    `import {writeFileSync} from 'node:fs';
     for (const [file, content] of Object.entries(${JSON.stringify(fixtures)}))
       writeFileSync('/app/src/' + file, content);`,
  );
  watcher = spawn('docker', [...args, 'watch', '--no-up'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  for (const stream of [watcher.stdout, watcher.stderr])
    stream.on('data', (chunk) => {
      watchOutput = (watchOutput + chunk).slice(-10000);
    });
  await until(() => /Watch enabled/i.test(watchOutput), 'watch startup');
  const address = await compose('port', 'web', '443');
  const origin = `https://localhost:${address.split(':').at(-1)}`;
  // Trust only this throwaway gateway's issuing key, including worker fetches.
  // Playwright ignoreHTTPSErrors alone does not cover service worker installation.
  const issuer = new X509Certificate(
    await compose('exec', '-T', 'web', 'cat', '/data/caddy/pki/authorities/local/intermediate.crt'),
  );
  const pin = createHash('sha256')
    .update(issuer.publicKey.export({ type: 'spki', format: 'der' }))
    .digest('base64');
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    args: [`--ignore-certificate-errors-spki-list=${pin}`],
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  // Synthetic page only: record browser errors without response bodies/cookies.
  page.on('pageerror', (error) => console.error('Development page error:', error.message));
  page.on('requestfailed', (request) =>
    console.error(
      'Development request failed:',
      new URL(request.url()).pathname,
      request.failure()?.errorText,
    ),
  );
  page.on('response', (response) => {
    if (response.status() >= 400)
      console.error('Development response:', response.status(), new URL(response.url()).pathname);
  });
  const document = await page.goto(origin);
  assert.equal(document.status(), 200, 'Development gateway must wait for Vite');
  await page.getByRole('button', { name: 'Before 0' }).click();
  await page.evaluate(() => {
    window.devProbe = 'same-document';
  });
  await writeFile(join(root, 'src/DevProbe.tsx'), component('After'));
  await page.getByRole('button', { name: 'After 1' }).waitFor();
  assert.equal(await page.evaluate(() => window.devProbe), 'same-document');
  await writeFile(join(root, 'src/dev-probe.css'), 'button { color: rgb(4, 5, 6); }');
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('button')).color === 'rgb(4, 5, 6)',
  );
  assert.equal(await page.evaluate(() => window.devProbe), 'same-document');

  const token = await compose(
    'exec',
    '-T',
    'api',
    'node',
    '--input-type=module',
    '-e',
    `import {openNodeStorage} from './backend/runtime/node/sqlite.ts';
     import {createSession} from './backend/auth/session.ts';
     import {CookieJar} from 'tough-cookie';
     const s=openNodeStorage(process.env.NODE_DATABASE_PATH);
     const c=await createSession(s.sessions,process.env.SESSION_ENCRYPTION_KEY,{username:'SYNTHETIC',cookies:await new CookieJar().serialize()});
     console.log(c.token);s.close();`,
  );
  const session = async () => {
    const response = await context.request.get(`${origin}/api/v1/auth/session`, {
      headers: { Cookie: `__Host-ntouer-session=${token}` },
    });
    return response.ok() && (await response.json()).data.authenticated === true;
  };
  assert.ok(await session());
  for (const file of ['backend/runtime/node/main.ts', 'backend/runtime/node/ocr/worker.py']) {
    const started = await compose('ps', '-q', 'api').then((id) =>
      docker('inspect', '--format', '{{.State.StartedAt}}', id),
    );
    const path = join(root, file);
    const marker = file.endsWith('.py')
      ? '\n# development restart probe\n'
      : '\n// development restart probe\n';
    await writeFile(path, (await readFile(path, 'utf8')) + marker);
    await until(async () => {
      const id = await compose('ps', '-a', '-q', 'api');
      return (await docker('inspect', '--format', '{{.State.StartedAt}}', id)) !== started;
    }, `restart ${file}`);
    await until(async () => session().catch(() => false), 'persistent session after restart');
  }
  const logs = await compose('logs', '--no-color', 'api');
  assert.ok((logs.match(/node_stopped/g) || []).length >= 2);
  const ocr = JSON.parse(
    await compose('exec', '-T', 'api', '/opt/ocr/bin/python', 'backend/runtime/node/ocr/smoke.py'),
  );
  assert.equal(ocr.matched, ocr.samples);

  // The development worker retires registration without deleting local data.
  await page.evaluate(async () => {
    localStorage.setItem('dev-test-preference', 'preserved');
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('dev-test-data', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('data').put('kept', 'key');
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = reject;
    });
    await navigator.serviceWorker.register('/sw.js');
  });
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistrations()).length === 0,
  );
  assert.equal(await page.evaluate(() => localStorage.getItem('dev-test-preference')), 'preserved');
  assert.equal(
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('dev-test-data');
          request.onsuccess = () => {
            const read = request.result.transaction('data').objectStore('data').get('key');
            read.onsuccess = () => {
              request.result.close();
              resolve(read.result);
            };
            read.onerror = reject;
          };
          request.onerror = reject;
        }),
    ),
    'kept',
  );
  for (const path of ['/.env', '/@fs/app/.env', '/backend/runtime/node/main.ts']) {
    const result = await context.request.get(`${origin}${path}`);
    const body = await result.text();
    assert.doesNotMatch(body, /SESSION_ENCRYPTION_KEY|openNodeStorage/);
  }
  console.log(
    JSON.stringify({
      event: 'node_development_verified',
      https: true,
      reactStatePreserved: true,
      cssHmr: true,
      backendWatch: true,
      pythonWatch: true,
      sessionPreserved: true,
      gracefulShutdown: true,
      ocrOffline: ocr,
      serviceWorkerRetired: true,
      localDataPreserved: true,
      externalRequests: false,
    }),
  );
} finally {
  await browser?.close();
  if (watcher?.exitCode === null) {
    if (process.platform === 'win32') {
      // Docker starts Compose as a child process on Windows; stop the whole
      // specific watcher tree before removing its source directory.
      await execute('taskkill', ['/PID', String(watcher.pid), '/T', '/F'], {
        windowsHide: true,
      }).catch(() => {});
    } else watcher.kill();
  }
  // Only this randomly named test project owns these volumes; never use the user's .env.
  await compose('down', '-v', '--remove-orphans').catch(() => {});
  assert.ok(resolve(root).startsWith(join(resolve(tmpdir()), 'ntouer-dev-test-')));
  await rm(root, { recursive: true, force: true });
}
