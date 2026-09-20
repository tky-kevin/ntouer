import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isValidSmokeReport } from './release-evidence.mjs';

const sha = 'a'.repeat(40);
const target = 'https://staging.example';
const now = Date.parse('2026-09-21T12:00:00.000Z');
const validReport = {
  target,
  sha,
  passed: true,
  requireComplete: true,
  checkedAt: '2026-09-21T11:00:00.000Z',
};
const source = readFileSync(new URL('./prepare-release.mjs', import.meta.url), 'utf8').replace(
  /^import .*;\r?\n/gm,
  '',
);

// Exercise the CLI's blockers and exit status with all external checks passing.
// No Git, gh, Wrangler, credentials or live HTTP calls run in this sandbox.
async function prepare(smokeJson) {
  const process = { execPath: 'node', exitCode: undefined };
  let plan;
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  await runInNewContext(`(async () => { ${source} })()`, {
    Date: Clock,
    process,
    isValidSmokeReport,
    console: { log() {} },
    execFileSync(command, args) {
      if (command === 'git') {
        if (args[0] === 'rev-parse') return sha;
        if (args[0] === 'status' || args[0] === 'fetch') return '';
        if (args[0] === 'branch') return 'main';
        if (args[0] === 'log') return 'aaaaaaa candidate';
      }
      if (command === 'gh')
        return JSON.stringify({ check_runs: [{ name: 'check', conclusion: 'success' }] });
      if (command === 'node')
        return JSON.stringify([{ created_on: validReport.checkedAt, versions: ['previous'] }]);
      throw Error('Unexpected command');
    },
    readFileSync(file) {
      if (file === 'wrangler.jsonc')
        return JSON.stringify({ env: { staging: { vars: { PUBLIC_WEB_ORIGIN: target } } } });
      if (file === 'artifacts/smoke-auth.json') {
        if (smokeJson === undefined) throw Error('Missing report');
        return smokeJson;
      }
      throw Error('Unexpected file read');
    },
    async fetch(url) {
      let body;
      if (url === target + '/api/v1/health') body = { data: { release: sha } };
      else if (url === target + '/api/v1/status')
        body = {
          data: {
            stale: false,
            protocol: { status: 'healthy' },
            incident: false,
            lastRun: { trigger: 'cloudflare-cron' },
          },
        };
      else if (url === target + '/release.json?candidate=' + sha)
        body = { sha, channel: 'staging' };
      else throw Error('Unexpected HTTP request');
      return { json: async () => body };
    },
    mkdirSync() {},
    writeFileSync(file, value) {
      assert.equal(file, 'artifacts/release-plan.json');
      plan = JSON.parse(value);
    },
  });
  return { plan, exitCode: process.exitCode ?? 0 };
}

test('valid candidate evidence produces a plan without smoke blockers', async () => {
  const { plan, exitCode } = await prepare(JSON.stringify(validReport));
  assert.equal(exitCode, 0);
  assert.deepEqual(plan.blockers, []);
  assert.equal(plan.sha, sha);
  assert.equal(plan.state, 'awaiting-user-confirmation');
});

test('invalid smoke evidence blocks the CLI even when every external check is green', async () => {
  const reports = [
    undefined,
    '{invalid json',
    'null',
    ...[
      { checkedAt: undefined },
      { checkedAt: 'not-a-date' },
      { checkedAt: '2026-09-21T12:00:00.001Z' },
      { checkedAt: '2026-09-20T11:59:59.999Z' },
      { sha: 'b'.repeat(40) },
      { target: 'https://production.example' },
      { passed: false },
      { passed: 'false' },
      { requireComplete: false },
      { requireComplete: 'true' },
    ].map((change) => JSON.stringify({ ...validReport, ...change })),
  ];
  for (const report of reports) {
    const { plan, exitCode } = await prepare(report);
    assert.equal(exitCode, 1, report);
    assert.equal(plan.blockers.length, 1);
    assert.match(plan.blockers[0], /smoke/);
  }
});
