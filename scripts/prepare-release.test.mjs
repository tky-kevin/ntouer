import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  isValidSmokeReport,
  successfulCandidateChecks,
  REQUIRED_CI_CHECKS,
} from './release-evidence.mjs';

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
async function prepare(smokeJson, options = {}) {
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
    successfulCandidateChecks,
    AbortSignal,
    console: { log() {} },
    execFileSync(command, args) {
      if (command === 'git') {
        if (args[0] === 'rev-parse') return sha;
        if (args[0] === 'status' || args[0] === 'fetch') return '';
        if (args[0] === 'branch') return 'main';
        if (args[0] === 'log') return 'aaaaaaa candidate';
      }
      if (command === 'gh') {
        const check_runs =
          options.checks ??
          ['check', 'node-selfhost'].map((name) => ({
            name,
            conclusion: 'success',
            status: 'completed',
            head_sha: sha,
            app: { slug: 'github-actions' },
          }));
        return JSON.stringify(args.includes('--slurp') ? [{ check_runs }] : { check_runs });
      }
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
      if (options.networkFailure) throw Error('Synthetic timeout');
      let body;
      if (url === target + '/api/v1/health') body = { data: { release: sha } };
      else if (url === target + '/api/v1/status')
        body = {
          data: {
            stale: false,
            protocol: { status: 'healthy' },
            incident: false,
            lastRun: { trigger: 'cloudflare-cron' },
            ...options.monitor,
          },
        };
      else if (url === target + '/release.json?candidate=' + sha)
        body = { sha, channel: 'staging' };
      else throw Error('Unexpected HTTP request');
      return {
        ok: !options.httpFailure,
        headers: new Headers({ 'content-type': options.contentType ?? 'application/json' }),
        json: async () => {
          if (options.malformedJson) throw new SyntaxError('Synthetic malformed JSON');
          return body;
        },
      };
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

test('release required jobs stay aligned with the validation workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const jobs = [...workflow.split(/^jobs:\s*$/m)[1].matchAll(/^  ([a-z][a-z0-9-]*):\s*$/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(jobs.sort(), [...REQUIRED_CI_CHECKS].sort());
});

test('every required CI job must be completed successfully for this exact SHA', async () => {
  const good = (name) => ({
    name,
    status: 'completed',
    conclusion: 'success',
    head_sha: sha,
    app: { slug: 'github-actions' },
  });
  for (const checks of [
    [good('check')],
    [good('check'), { ...good('node-selfhost'), conclusion: 'failure' }],
    [good('check'), { ...good('node-selfhost'), conclusion: null, status: 'in_progress' }],
    [good('check'), { ...good('node-selfhost'), head_sha: 'b'.repeat(40) }],
    [good('check'), { ...good('node-selfhost'), app: { slug: 'other-app' } }],
  ]) {
    const { plan, exitCode } = await prepare(JSON.stringify(validReport), { checks });
    assert.equal(exitCode, 1);
    assert.ok(plan.blockers.some((item) => /GitHub/.test(item)));
  }
});

test('CI evidence supports paginated results and rejects incomplete or conflicting results', () => {
  const pages = REQUIRED_CI_CHECKS.map((name) => ({
    check_runs: [
      {
        name,
        status: 'completed',
        conclusion: 'success',
        head_sha: sha,
        app: { slug: 'github-actions' },
      },
    ],
  }));
  assert.equal(successfulCandidateChecks(pages, sha), true);
  for (const invalid of [
    null,
    [],
    [{}],
    [...pages, {}],
    [...pages, { check_runs: [{ ...pages[1].check_runs[0], conclusion: 'failure' }] }],
  ]) {
    assert.equal(successfulCandidateChecks(invalid, sha), false);
  }
});

test('unavailable or malformed HTTP evidence produces blockers rather than approval', async () => {
  for (const options of [
    { networkFailure: true },
    { malformedJson: true },
    { contentType: 'text/html' },
  ]) {
    const { plan, exitCode } = await prepare(JSON.stringify(validReport), options);
    assert.equal(exitCode, 1);
    assert.ok(plan.blockers.some((item) => /Staging Web/.test(item)));
    assert.ok(plan.blockers.some((item) => /Cron/.test(item)));
  }
});

test('missing or nonboolean monitor flags and HTTP errors cannot become healthy evidence', async () => {
  for (const monitor of [
    { stale: undefined },
    { incident: undefined },
    { stale: null },
    { incident: 0 },
    { stale: true },
    { incident: true },
  ]) {
    const { plan, exitCode } = await prepare(JSON.stringify(validReport), { monitor });
    assert.equal(exitCode, 1);
    assert.ok(plan.blockers.some((item) => /Cron/.test(item)));
  }
  const { plan, exitCode } = await prepare(JSON.stringify(validReport), { httpFailure: true });
  assert.equal(exitCode, 1);
  assert.ok(plan.blockers.length > 0);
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
