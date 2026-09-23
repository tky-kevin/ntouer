// Loopback-only synthetic login/session/logout workload. Never accepts a remote target.
import { once } from 'node:events';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { cpus, totalmem, platform } from 'node:os';
import { createNodeServer } from '../backend/runtime/node/server.ts';
import { nodeRuntime } from '../backend/runtime/node/index.ts';
import { openNodeStorage } from '../backend/runtime/node/sqlite.ts';
import { AisSession } from '../backend/adapters/ntou/http.ts';

const seconds = Number(process.env.LOAD_SECONDS || 15);
const rate = Number(process.env.LOAD_LOGINS_PER_SECOND || 5);
if (
  !Number.isInteger(seconds) ||
  seconds < 1 ||
  seconds > 300 ||
  !Number.isInteger(rate) ||
  rate < 1 ||
  rate > 50
)
  throw Error('Use LOAD_SECONDS=1..300 and LOAD_LOGINS_PER_SECOND=1..50');
mkdirSync('output', { recursive: true });
const directory = mkdtempSync(join('output', 'node-load-'));
const fixture = readFileSync(
  new URL('../backend/fixtures/ntou-login.html', import.meta.url),
  'utf8',
);
// Exercise shared login parsing and session crypto, without the school or real OCR.
AisSession.prototype.page = async function (path, fields) {
  await delay(20);
  const html =
    path === '/DefaultQ.aspx'
      ? "location.href='Default.aspx';"
      : path === '/MainFrame.aspx'
        ? '<iframe src="MenuTree.aspx"></iframe>'
        : fields
          ? '<script>doLogin();</script>'
          : fixture;
  return { url: new URL(path, 'https://ais.ntou.edu.tw').href, html };
};
AisSession.prototype.request = async function () {
  return { url: 'https://ais.ntou.edu.tw/captcha', bytes: new Uint8Array([1]), type: 'image/png' };
};
const storage = openNodeStorage(join(directory, 'synthetic.sqlite'), Date.now, 300);
const server = createNodeServer(
  nodeRuntime({
    ...storage,
    SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    solveCaptcha: async () => {
      await delay(25);
      return 'AB12';
    },
  }),
  'https://load.invalid',
  { maxInFlight: 64 },
);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
const transport = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (new URL(url).origin !== base) throw Error('External traffic is forbidden in this workload');
  return transport(url, options);
};
const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();
const cpuStart = process.cpuUsage(),
  started = performance.now();
const durations = [],
  statuses = {};
let completed = 0,
  failed = 0,
  peakRss = process.memoryUsage().rss,
  active = 0,
  peakActive = 0,
  shed = 0;
const sample = setInterval(() => {
  peakRss = Math.max(peakRss, process.memoryUsage().rss);
}, 100);
async function flow(index) {
  const start = performance.now();
  active++;
  peakActive = Math.max(peakActive, active);
  try {
    const login = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: `synthetic${index}`, password: 'synthetic-only' }),
      signal: AbortSignal.timeout(10000),
    });
    statuses[login.status] = (statuses[login.status] || 0) + 1;
    await login.json();
    if (login.status !== 200) {
      failed++;
      return;
    }
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const session = await fetch(base + '/api/v1/auth/session', {
      headers: { Cookie: cookie },
      signal: AbortSignal.timeout(10000),
    });
    if (session.status !== 200 || !(await session.json()).data.authenticated)
      throw Error('session');
    const logout = await fetch(base + '/api/v1/auth/logout', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(10000),
    });
    await logout.json();
    if (logout.status !== 200) throw Error('logout');
    completed++;
  } catch {
    failed++;
  } finally {
    durations.push(performance.now() - start);
    active--;
  }
}
try {
  const pending = new Set();
  for (let i = 0; i < seconds * rate; i++) {
    await delay(Math.max(0, started + (i * 1000) / rate - performance.now()));
    if (active >= 256) {
      shed++;
      continue;
    }
    const work = flow(i).finally(() => pending.delete(work));
    pending.add(work);
  }
  await Promise.all(pending);
  durations.sort((a, b) => a - b);
  const cpu = process.cpuUsage(cpuStart);
  const report = {
    kind: 'synthetic-node-http',
    checkedAt: new Date().toISOString(),
    host: { platform: platform(), logicalCpus: cpus().length, memoryGiB: totalmem() / 1024 ** 3 },
    workload: {
      seconds,
      loginsPerSecond: rate,
      accounts: seconds * rate,
      fakeSchoolDelayMs: 20,
      fakeOcrDelayMs: 25,
      ipLimitPerMinute: 300,
      maxInFlight: 64,
    },
    completed,
    failed,
    generatorShed: shed,
    loginStatuses: statuses,
    peakActive,
    p50Ms: durations[Math.floor(durations.length * 0.5)] ?? null,
    p95Ms: durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] ?? null,
    elapsedMs: performance.now() - started,
    cpuMs: (cpu.user + cpu.system) / 1000,
    peakRssMiB: peakRss / 1024 ** 2,
    eventLoopP99Ms: loop.percentile(99) / 1e6,
    limitations: [
      'No TLS, Caddy, real OCR or school traffic',
      'Not full timetable/grade synchronization',
      'Not target-server capacity approval',
    ],
  };
  writeFileSync(join(directory, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, reportPath: join(directory, 'report.json') }, null, 2));
  if (failed || shed) process.exitCode = 1;
} finally {
  clearInterval(sample);
  loop.disable();
  globalThis.fetch = transport;
  server.close();
  server.closeAllConnections();
  await once(server, 'close');
  storage.close();
}
