// Authorized live integration drill. Only staging; sends two real Discord messages.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

if (!process.argv.includes('--staging'))
  throw new Error('Use --staging; production drills are forbidden.');
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')).env.staging;
if (config.name !== 'api-staging') throw new Error('Unexpected staging target');
const health = await fetch(config.vars.PUBLIC_WEB_ORIGIN + '/api/v1/health').then((response) =>
  response.json(),
);
const release = health.data?.release;
const cli = (...args) =>
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const { token } = JSON.parse(cli('auth', 'token', '--json'));
const base = `https://api.cloudflare.com/client/v4/accounts/558c473a0afeb040dbb573dced160d50/storage/kv/namespaces/${config.kv_namespaces[0].id}/values/`;
async function state() {
  const response = await fetch(base + 'protocol:v1', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`KV read failed: ${response.status}`);
  return response.json();
}
const vars = readFileSync('.dev.vars', 'utf8');
const webhook = vars.match(/^DISCORD_WEBHOOK_URL\s*=\s*["']?([^\r\n"']+)/m)?.[1]?.trim();
if (!webhook) throw new Error('Local DISCORD_WEBHOOK_URL is required to verify receipts');
async function receipt(id, kind) {
  const response = await fetch(`${webhook}/messages/${id}`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Discord receipt read failed: ${response.status}`);
  const message = await response.json();
  if (
    message.id !== id ||
    !message.content.includes('[staging]') ||
    !message.content.includes(kind === 'incident' ? '異常' : '恢復') ||
    message.mention_everyone ||
    message.mentions?.length
  )
    throw new Error('Unexpected Discord receipt');
  return true;
}
let lastId;
const report = {
  environment: 'staging',
  worker: config.name,
  release,
  startedAt: new Date().toISOString(),
  scope: 'public-entry',
  steps: [],
};
async function waitFor(label, predicate, timeout = 8 * 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await state();
    if (value?.run?.id && value.run.id !== lastId) {
      lastId = value.run.id;
      console.log(
        JSON.stringify({
          phase: label,
          at: value.check.checkedAt,
          trigger: value.run.trigger,
          status: value.check.status,
          failures: value.failures,
        }),
      );
      if (value.run.trigger !== 'cloudflare-cron') throw new Error('Expected real Cloudflare Cron');
      if (value.run.release !== release) {
        if (label === 'baseline') {
          await sleep(15_000);
          continue;
        }
        throw new Error('Unexpected scheduled release; check legacy Cron retirement');
      }
      if (predicate(value)) {
        report.steps.push({
          phase: label,
          run: value.run,
          check: value.check,
          failures: value.failures,
          delivery: value.delivery,
        });
        return value;
      }
    }
    await sleep(15_000);
  }
  throw new Error(`Timed out: ${label}`);
}
const id = crypto.randomUUID();
let injected = false;
function renewFault() {
  cli(
    'kv',
    'key',
    'put',
    'monitor-drill:v1',
    JSON.stringify({ id, expiresAt: Date.now() + 10 * 60_000 }),
    '--binding',
    'MONITOR',
    '--env',
    'staging',
    '--remote',
    '--ttl',
    '600',
  );
}
try {
  await waitFor('baseline', (s) => s.check.status === 'healthy' && !s.incident, 18 * 60_000);
  renewFault();
  injected = true;
  const first = await waitFor('first-failure', (s) => s.failures >= 1);
  if (first.failures !== 1 || first.history.at(-1).alert !== null)
    throw new Error('First failure should not notify');
  renewFault(); // Five-minute Cron needs three runs; keep each lease bounded to ten minutes.
  const incident = await waitFor('incident', (s) => s.failures >= 2);
  if (
    incident.failures !== 2 ||
    incident.lastNotification?.kind !== 'incident' ||
    incident.delivery !== 'sent'
  )
    throw new Error('Second failure should notify');
  report.incidentReceiptVerified = await receipt(incident.lastNotification.messageId, 'incident');
  renewFault();
  const repeated = await waitFor('suppressed-repeat', (s) => s.failures >= 3);
  if (
    repeated.history.at(-1).alert !== null ||
    repeated.lastNotification.messageId !== incident.lastNotification.messageId
  )
    throw new Error('Duplicate notification not suppressed');
  cli(
    'kv',
    'key',
    'delete',
    'monitor-drill:v1',
    '--binding',
    'MONITOR',
    '--env',
    'staging',
    '--remote',
  );
  injected = false;
  const recovered = await waitFor('recovery', (s) => s.check.status === 'healthy' && !s.incident);
  if (
    recovered.lastNotification?.kind !== 'recovery' ||
    recovered.lastNotification.messageId === incident.lastNotification.messageId
  )
    throw new Error('Missing recovery notification');
  report.recoveryReceiptVerified = await receipt(recovered.lastNotification.messageId, 'recovery');
  const stable = await waitFor('stable', (s) => s.check.status === 'healthy');
  if (
    stable.history.at(-1).alert !== null ||
    stable.lastNotification.messageId !== recovered.lastNotification.messageId
  )
    throw new Error('Duplicate recovery');
  report.completedAt = new Date().toISOString();
  report.result = 'passed';
} finally {
  if (injected)
    cli(
      'kv',
      'key',
      'delete',
      'monitor-drill:v1',
      '--binding',
      'MONITOR',
      '--env',
      'staging',
      '--remote',
    );
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/monitoring-validation.json', JSON.stringify(report, null, 2) + '\n');
}
