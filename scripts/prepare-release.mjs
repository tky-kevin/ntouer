// Read-only release preparation. This command never deploys, tags, or migrates production.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { isValidSmokeReport, successfulCandidateChecks } from './release-evidence.mjs';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sha = git('rev-parse', 'HEAD');
const blockers = [];
if (git('status', '--porcelain')) blockers.push('Working tree is not clean');
if (git('branch', '--show-current') !== 'main') blockers.push('Candidate must be on main');
git('fetch', 'origin', 'main');
if (git('rev-parse', 'origin/main') !== sha) blockers.push('Candidate differs from origin/main');
const origin = JSON.parse(readFileSync('wrangler.jsonc', 'utf8')).env.staging.vars
  .PUBLIC_WEB_ORIGIN;
async function evidence(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
      return undefined;
    return await response.json();
  } catch {
    return undefined; // Missing, failed or malformed evidence is never success.
  }
}
const health = await evidence(origin + '/api/v1/health');
const status = await evidence(origin + '/api/v1/status');
const web = await evidence(origin + '/release.json?candidate=' + sha);
if (health?.data?.release !== sha) blockers.push('Staging does not run candidate SHA');
if (web?.sha !== sha || web?.channel !== 'staging')
  blockers.push('Staging Web does not run candidate SHA');
if (
  status?.data?.stale !== false ||
  status?.data?.protocol?.status !== 'healthy' ||
  status?.data?.incident !== false ||
  status?.data?.lastRun?.trigger !== 'cloudflare-cron'
)
  blockers.push('Staging Cron is not fresh and healthy');
try {
  const smoke = JSON.parse(readFileSync('artifacts/smoke-auth.json', 'utf8'));
  if (!isValidSmokeReport(smoke, { target: origin, sha, now: Date.now() }))
    blockers.push('Complete authorized staging data smoke has not passed for candidate');
} catch {
  blockers.push('Missing authorized staging data smoke report');
}
try {
  const checks = JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '--paginate',
        '--slurp',
        `repos/tky-kevin/ntouer/commits/${sha}/check-runs?per_page=100&filter=latest`,
      ],
      {
        encoding: 'utf8',
      },
    ),
  );
  if (!successfulCandidateChecks(checks, sha))
    blockers.push('Required GitHub checks have not passed for candidate');
} catch {
  blockers.push('Could not verify GitHub check');
}
function previousDeployment(name) {
  try {
    const deployments = JSON.parse(
      execFileSync(
        process.execPath,
        ['node_modules/wrangler/bin/wrangler.js', 'deployments', 'list', '--name', name, '--json'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    );
    const latest = deployments
      .sort((a, b) => Date.parse(a.created_on) - Date.parse(b.created_on))
      .at(-1);
    if (!latest) throw new Error('No previous deployment');
    return { name, createdAt: latest.created_on, versions: latest.versions };
  } catch {
    blockers.push(`Could not verify rollback Worker ${name}`);
    return { name };
  }
}
const legacyWeb = previousDeployment('ntouer-web'),
  legacyApi = previousDeployment('ntouer-api');
const plan = {
  state: 'awaiting-user-confirmation',
  sha,
  preparedAt: new Date().toISOString(),
  production: 'https://app.ntouer.workers.dev',
  productionApi: 'https://api.ntouer.workers.dev',
  staging: origin,
  stagingApi: 'https://api-staging.ntouer.workers.dev',
  blockers,
  requiredBeforeApproval: [
    'Green check and node-selfhost GitHub jobs for this SHA',
    'Review migration impact and rollback in docs/RELEASES.md',
    'Verify approved ntouer account subdomain and app/api workers.dev targets',
  ],
  changes: git('log', '-5', '--format=%h %s').split('\n'),
  storage:
    'Apply migrations/0002_session_accounts.sql: add account_hash and a unique index, and expire legacy sessions that cannot be safely backfilled. Users must sign in again; local courses, grades, events, notes and settings remain intact. Adopt published preferences v1 without transformation; domain changes do not transfer origin-scoped preferences.',
  releaseProcedure: 'Follow docs/RELEASES.md only after explicit user approval for this SHA.',
  secretsRequiredAfterApproval: ['api: DISCORD_WEBHOOK_URL', 'api: SESSION_ENCRYPTION_KEY'],
  rollback: {
    legacyWeb,
    legacyApi,
    url: 'https://ntouer-web.ntouer.workers.dev',
    steps: [
      'Keep legacy Workers intact; app/api are first deployments with no previous version.',
      'On rollback stop new api Cron and restore legacy ntouer-api Cron (*/15 * * * *).',
      'Use legacy Web URL, or approved legacy assets with app service binding pointed to ntouer-api.',
      'Do not revert account subdomain or drop client/server data.',
    ],
  },
};
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/release-plan.json', JSON.stringify(plan, null, 2) + '\n');
console.log(JSON.stringify(plan, null, 2));
if (blockers.length) process.exitCode = 1;
