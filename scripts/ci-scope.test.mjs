import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyFiles, eventScope } from './ci-scope.mjs';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const full = { core: true, browser: true, node: true, nodeDev: true, cloudflare: true };
test('documentation changes avoid code, browser and container work', () => {
  assert.deepEqual(
    classifyFiles([
      'README.md',
      'AGENTS.md',
      'docs/QUALITY.md',
      '.github/pull_request_template.md',
    ]),
    {
      core: false,
      browser: false,
      node: false,
      nodeDev: false,
      cloudflare: false,
    },
  );
});
test('UI changes validate browser and deployed PWA without unrelated runtime integrations', () => {
  for (const file of ['src/App.tsx', 'src/platform/local-store.ts', 'public/sw.js', 'index.html']) {
    assert.deepEqual(classifyFiles([file]), {
      core: true,
      browser: true,
      node: true,
      nodeDev: false,
      cloudflare: false,
    });
  }
});
test('Node and Cloudflare runtime changes select their integrations', () => {
  assert.deepEqual(classifyFiles(['vite.config.ts']), { ...full, cloudflare: false });
  for (const file of [
    'backend/runtime/node/config.ts',
    'deploy/node/Dockerfile',
    'deploy/node/compose.dev.yaml',
  ]) {
    assert.deepEqual(classifyFiles([file]), {
      core: true,
      browser: false,
      node: true,
      nodeDev: true,
      cloudflare: false,
    });
  }
  for (const file of [
    'backend/runtime/cloudflare/index.ts',
    'backend/index.ts',
    'backend/worker-configuration.d.ts',
    'edge/index.ts',
    'wrangler.jsonc',
    'migrations/0001_sessions.sql',
  ]) {
    assert.deepEqual(classifyFiles([file]), {
      core: true,
      browser: false,
      node: false,
      nodeDev: false,
      cloudflare: true,
    });
  }
});
test('shared code, dependencies, pipeline changes and unknown paths conservatively run all targets', () => {
  for (const file of [
    'backend/api.ts',
    'backend/runtime/ports.ts',
    'backend/adapters/ntou/forms.ts',
    'packages/contracts/index.ts',
    'packages/api-client/index.ts',
    'package-lock.json',
    'package.json',
    'tsconfig.node.json',
    '.github/workflows/ci.yml',
    'scripts/ci-scope.mjs',
    'new-runtime/server.ts',
    'backend/fixture.md',
  ]) {
    assert.deepEqual(classifyFiles(['docs/QUALITY.md', file]), full, file);
  }
});
test('mixed changes combine targets and non-PR candidate runs always require everything', () => {
  assert.deepEqual(classifyFiles(['src/App.tsx', 'backend/runtime/cloudflare/index.ts']), {
    ...full,
    nodeDev: false,
  });
  for (const event of ['push', 'workflow_dispatch', 'merge_group']) {
    assert.deepEqual(
      eventScope(event, {}, () => assert.fail('candidate run must not depend on diff')),
      full,
    );
  }
});
test('PR comparison handles deleted/renamed paths and missing evidence fails instead of reporting no changes', () => {
  const base = 'a'.repeat(40);
  const event = { pull_request: { base: { sha: base } } };
  assert.deepEqual(
    eventScope('pull_request', event, (sha) => {
      assert.equal(sha, base);
      return 'backend/api.ts\0docs/renamed.md\0';
    }),
    full,
  );
  assert.throws(() => eventScope('pull_request', {}, () => ''), /base SHA/);
  assert.throws(
    () =>
      eventScope('pull_request', event, () => {
        throw Error('Git diff failed');
      }),
    /Git diff failed/,
  );
  assert.throws(() => eventScope('pull_request', event, () => undefined), /Invalid Git/);
});
test('both required jobs always run the classifier before conditional integration steps', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(workflow, /^\s+paths(?:-ignore)?:/m);
  assert.match(workflow, /workflow_dispatch:/);
  const jobs = workflow.split(/^  (?=(?:node-selfhost|check):)/m).slice(1);
  assert.equal(jobs.length, 2);
  for (const job of jobs) {
    const steps = job.slice(0, job.indexOf('    steps:'));
    assert.doesNotMatch(steps, /^\s+if:/m, 'required jobs cannot be skipped');
    assert.match(job, /fetch-depth: 0/);
    assert.match(job, /id: scope\s+run: node scripts\/ci-scope\.mjs/);
    assert.ok(job.indexOf('id: scope') < job.indexOf('if: steps.scope.outputs.'));
  }
  assert.doesNotMatch(workflow, /continue-on-error:/);
  assert.match(workflow, /if: steps.scope.outputs.cloudflare == 'true'\s+run: npm run dry-run/);
  assert.match(workflow, /if: steps.scope.outputs.nodeDev == 'true'\s+run: npm run test:node-dev/);
  assert.match(
    workflow,
    /if: steps.scope.outputs.browser == 'true'\s+run: npm run test:browser:built/,
  );
});

test('CLI reads real Git changes including code renamed into docs and fails closed for missing history', () => {
  const tempRoot = resolve(tmpdir());
  const dir = mkdtempSync(join(tempRoot, 'ntouer-ci-scope-'));
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  const eventPath = join(dir, 'event.json');
  const outputPath = join(dir, 'outputs');
  const cli = fileURLToPath(new URL('./ci-scope.mjs', import.meta.url));
  const run = (base, eventName = 'pull_request') => {
    writeFileSync(eventPath, JSON.stringify({ pull_request: { base: { sha: base } } }));
    writeFileSync(outputPath, '');
    return spawnSync(process.execPath, [cli], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: eventName,
        GITHUB_EVENT_PATH: eventPath,
        GITHUB_OUTPUT: outputPath,
      },
    });
  };
  try {
    git('init');
    git('config', 'user.email', 'ci-scope@example.invalid');
    git('config', 'user.name', 'CI scope test');
    mkdirSync(join(dir, 'backend'));
    mkdirSync(join(dir, 'docs'));
    writeFileSync(join(dir, 'backend', 'api.ts'), 'export const value = 1;\n');
    writeFileSync(join(dir, 'docs', 'guide.md'), '# Guide\n');
    git('add', 'backend', 'docs');
    git('-c', 'commit.gpgsign=false', 'commit', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    writeFileSync(join(dir, 'docs', 'guide.md'), '# Updated guide\n');
    git('add', 'docs');
    git('-c', 'commit.gpgsign=false', 'commit', '-m', 'docs');
    const docs = run(base);
    assert.equal(docs.status, 0, docs.stderr);
    assert.equal(JSON.parse(docs.stdout).core, false);
    assert.match(readFileSync(outputPath, 'utf8'), /^core=false$/m);
    git('mv', 'backend/api.ts', 'docs/renamed.md');
    git('-c', 'commit.gpgsign=false', 'commit', '-m', 'rename code');
    const renamed = run(base);
    assert.equal(renamed.status, 0, renamed.stderr);
    assert.deepEqual(JSON.parse(renamed.stdout), full);
    assert.match(readFileSync(outputPath, 'utf8'), /^nodeDev=true$/m);
    assert.notEqual(run('b'.repeat(40)).status, 0);
    assert.equal(readFileSync(outputPath, 'utf8'), '', 'failure must not publish skip outputs');
    assert.deepEqual(JSON.parse(run(undefined, 'push').stdout), full);
  } finally {
    assert.equal(dirname(resolve(dir)), tempRoot);
    rmSync(dir, { recursive: true, force: true });
  }
});
