// Loopback only: real HTTP / SQLite / parsers / client synchronization, synthetic school.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { cpus, totalmem, platform } from 'node:os';
import { createNodeServer } from '../backend/runtime/node/server.ts';
import { nodeRuntime } from '../backend/runtime/node/index.ts';
import { openNodeStorage } from '../backend/runtime/node/sqlite.ts';
import { localOcrPool } from '../backend/runtime/node/ocr-pool.ts';
import { nodeConfig } from '../backend/runtime/node/config.ts';
import { startMaintenance } from '../backend/runtime/node/lifecycle.ts';
import { createApiClient } from '../packages/api-client/index.ts';
import { runSync } from '../src/lib/sync-run.ts';
import { localSnapshot } from '../src/lib/sync.ts';
import { emptyWorkspace, validateWorkspace } from '../src/platform/workspace-model.ts';
import { syntheticSchool } from './node-load-school.mjs';

function integer(name, fallback, min, max) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < min || value > max)
    throw Error(`${name} must be ${min}..${max}`);
  return value;
}
const defaults = nodeConfig({});
const seconds = integer('LOAD_SECONDS', 15, 1, 86400),
  rate = integer('LOAD_LOGINS_PER_SECOND', 5, 1, 50);
const delayMs = integer('LOAD_SCHOOL_DELAY_MS', 20, 0, 5000),
  workers = integer('OCR_WORKERS', defaults.ocrWorkers, 1, 8);
const ipLimit = integer('NODE_LOGIN_IP_LIMIT', defaults.loginIpLimit, 1, 6000),
  maximum = integer('NODE_MAX_IN_FLIGHT', defaults.maxInFlight, 1, 256);
const realOcr = process.env.LOAD_OCR === 'real';
if (process.env.LOAD_OCR && !['real', 'fake'].includes(process.env.LOAD_OCR))
  throw Error('LOAD_OCR must be real or fake');
const python =
  process.env.OCR_PYTHON ||
  (platform() === 'win32' ? '.venv-ocr/Scripts/python.exe' : '/opt/ocr/bin/python');
mkdirSync('output', { recursive: true });
const directory = mkdtempSync(join('output', 'node-load-'));
const images = realOcr
  ? JSON.parse(
      execFileSync(python, ['-I', 'scripts/node-load-images.py'], {
        windowsHide: true,
        timeout: 30000,
        encoding: 'utf8',
      }),
    ).map((s) => ({ ...s, bytes: Buffer.from(s.image, 'base64') }))
  : [{ expected: 'AB12', bytes: new Uint8Array([1]) }];
const pool = realOcr ? localOcrPool({ python, workers }) : undefined;
const startup = performance.now();
await pool?.check();
const startupMs = performance.now() - startup;
const school = syntheticSchool({ images, delayMs });
const storage = openNodeStorage(join(directory, 'synthetic.sqlite'), Date.now, ipLimit);
const timings = { login: [], sync: [], flow: [], ocr: [] };
const statuses = {},
  failures = {},
  stages = {};
let ocrAttempts = 0,
  ocrMatched = 0,
  ocrBusy = 0;
const runtime = nodeRuntime({
  ...storage,
  SESSION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  solveCaptcha: async (image, type) => {
    const started = performance.now();
    ocrAttempts++;
    try {
      const code = pool ? await pool.solve(image, type) : (await delay(25), 'AB12');
      if (code === images.find((s) => s.bytes === image)?.expected) ocrMatched++;
      return code;
    } catch (error) {
      if (error.code === 'SERVICE_BUSY') ocrBusy++;
      throw error;
    } finally {
      timings.ocr.push(performance.now() - started);
    }
  },
});
const server = createNodeServer(runtime, 'https://load.invalid', { maxInFlight: maximum });
const maintenance = startMaintenance(runtime, false);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}`;
const transport = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input);
  if (url.origin === base) return transport(input, options);
  return school.calendar(url.href);
};
const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();
function cgroupCpu() {
  try {
    return Object.fromEntries(
      readFileSync('/sys/fs/cgroup/cpu.stat', 'utf8')
        .trim()
        .split('\n')
        .map((line) => {
          const [key, value] = line.split(' ');
          return [key, Number(value)];
        }),
    );
  } catch {
    return null;
  }
}
const containerCpuStart = cgroupCpu();
const cpuStart = process.cpuUsage(),
  started = performance.now();
let completed = 0,
  failed = 0,
  peakRss = 0,
  peakTreeRss = 0,
  active = 0,
  peakActive = 0,
  shed = 0;
// Linux /proc includes Node and Python children; Windows reports Node RSS separately.
function treeRss(pid = process.pid) {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const children = readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return (
      Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] || 0) * 1024 +
      children.reduce((sum, p) => sum + treeRss(p), 0)
    );
  } catch {
    return 0;
  }
}
const sample = setInterval(() => {
  peakRss = Math.max(peakRss, process.memoryUsage().rss);
  peakTreeRss = Math.max(peakTreeRss, treeRss());
}, 250);
async function flow(index) {
  const begin = performance.now();
  active++;
  peakActive = Math.max(peakActive, active);
  let cookie = '',
    stage = 'login';
  const api = createApiClient(base, async (url, options) => {
    const response = await fetch(url, {
      ...options,
      headers: { ...options.headers, ...(cookie ? { Cookie: cookie } : {}) },
    });
    const key = new URL(url).pathname + ':' + response.status;
    statuses[key] = (statuses[key] || 0) + 1;
    const value = response.headers.get('set-cookie');
    if (value) cookie = value.split(';')[0];
    return response;
  });
  try {
    const login = await api.login(`synthetic${index}`, 'synthetic-only');
    timings.login.push(performance.now() - begin);
    stage = 'session';
    const session = await api.session();
    assert.equal(session.profileId, login.profileId);
    stage = 'sync';
    const syncStart = performance.now();
    let workspace = emptyWorkspace(login.profileId),
      snapshot = { ...localSnapshot(), term: { id: '115-1', start: null, end: null } };
    const result = await runSync({
      api,
      owner: login.profileId,
      authenticated: true,
      signal: AbortSignal.timeout(120000),
      active: () => true,
      view: () => (index % 3 === 0 ? 'grades' : index % 3 === 1 ? 'calendar' : 'home'),
      read: () => ({ workspace, snapshot }),
      publish: (w, s) => {
        workspace = w;
        snapshot = s;
      },
      save: async (w) => {
        validateWorkspace(structuredClone(w));
      },
      progress: () => {},
    });
    if (result.errors.length) throw result.errors[0];
    stage = 'verify-courses';
    assert.equal(snapshot.courses.length, 2);
    stage = 'verify-grades';
    assert.equal(snapshot.gradesStatus, 'available');
    stage = 'verify-calendar';
    assert.equal(snapshot.calendar.delivery, 'live');
    assert.ok(snapshot.calendarEvents.length > 0);
    stage = 'verify-history';
    assert.deepEqual(
      Object.keys(workspace.timetables)
        .filter((term) => term !== snapshot.term.id)
        .sort(),
      ['114-2', '114-3'],
    );
    timings.sync.push(performance.now() - syncStart);
    stage = 'logout';
    await api.logout();
    assert.equal((await api.session()).authenticated, false);
    completed++;
  } catch (error) {
    failed++;
    stages[stage] = (stages[stage] || 0) + 1;
    const code = error.diagnosticCode || error.code || error.name || 'unknown';
    failures[code] = (failures[code] || 0) + 1;
  } finally {
    timings.flow.push(performance.now() - begin);
    active--;
  }
}
function distribution(values) {
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    p50Ms: values[Math.floor(values.length * 0.5)] ?? null,
    p95Ms: values[Math.floor(values.length * 0.95)] ?? null,
    p99Ms: values[Math.floor(values.length * 0.99)] ?? null,
  };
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
  const cpu = process.cpuUsage(cpuStart);
  const containerCpuEnd = cgroupCpu();
  const report = {
    kind: 'full-synthetic-sync',
    checkedAt: new Date().toISOString(),
    host: { platform: platform(), logicalCpus: cpus().length, memoryGiB: totalmem() / 1024 ** 3 },
    workload: {
      seconds,
      loginsPerSecond: rate,
      accounts: seconds * rate,
      fakeSchoolDelayMs: delayMs,
      ocr: realOcr ? 'real-local-model' : 'fake-25ms',
      ocrWorkers: workers,
      ipLimitPerMinute: ipLimit,
      maxInFlight: maximum,
    },
    completed,
    failed,
    generatorShed: shed,
    errorRate: (failed + shed) / (seconds * rate),
    httpStatuses: statuses,
    failureCodes: failures,
    failureStages: stages,
    peakActive,
    timings: Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, distribution(v)])),
    ocr: {
      startupMs,
      attempts: ocrAttempts,
      matched: ocrMatched,
      busy: ocrBusy,
      syntheticImageCount: images.length,
    },
    upstream: school.stats(),
    elapsedMs: performance.now() - started,
    nodeCpuMs: (cpu.user + cpu.system) / 1000,
    containerCpu:
      containerCpuStart && containerCpuEnd
        ? Object.fromEntries(
            Object.entries(containerCpuEnd).map(([key, value]) => [
              key,
              value - containerCpuStart[key],
            ]),
          )
        : null,
    peakNodeRssMiB: peakRss / 1024 ** 2,
    peakProcessTreeRssMiB: peakTreeRss ? peakTreeRss / 1024 ** 2 : null,
    eventLoopP99Ms: loop.percentile(99) / 1e6,
    limitations: [
      'Synthetic school HTML with fixed latency; no school traffic',
      'Synthetic images measure local OCR throughput, not school CAPTCHA accuracy',
      'Loopback HTTP without Caddy/TLS; local save validates workspace but does not run IndexedDB',
      'Not target-server capacity approval; Node CPU excludes Python workers',
    ],
  };
  writeFileSync(join(directory, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, reportPath: join(directory, 'report.json') }, null, 2));
  if (failed || shed) process.exitCode = 1;
} finally {
  clearInterval(sample);
  await maintenance.stop();
  loop.disable();
  globalThis.fetch = transport;
  server.close();
  server.closeAllConnections();
  await once(server, 'close');
  storage.close();
  school.close();
  await pool?.close();
}
