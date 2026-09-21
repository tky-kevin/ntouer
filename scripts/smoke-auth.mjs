import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseEnv } from 'node:util';
const base = process.argv[2];
if (
  !base ||
  ![
    'http://127.0.0.1:8787',
    'https://ntouer-api.ntouer.workers.dev',
    'https://ntouer-web.ntouer.workers.dev',
    'https://app.ntouer.workers.dev',
    'https://api.ntouer.workers.dev',
    'https://staging.ntouer.workers.dev',
    'https://api-staging.ntouer.workers.dev',
  ].includes(base)
)
  throw new Error('Unapproved test destination');
const health = await fetch(base + '/api/v1/health').then((r) => r.json());
const report = {
  target: base,
  sha: health.data?.release ?? null,
  checkedAt: new Date().toISOString(),
  requireComplete: process.argv.includes('--require-complete'),
  passed: false,
  checks: [],
};
const record = (value) => {
  report.checks.push(value);
  console.log(JSON.stringify(value));
};
const save = async () => {
  await mkdir('artifacts', { recursive: true });
  await writeFile('artifacts/smoke-auth.json', JSON.stringify(report, null, 2) + '\n');
};
await save(); // A failed new attempt must not leave an older passing report behind.
const vars = parseEnv(await readFile('.dev.vars', 'utf8'));
const login = await fetch(base + '/api/v1/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: vars.NTOU_USERNAME, password: vars.NTOU_PASSWORD }),
  signal: AbortSignal.timeout(180000),
});
const result = await login.json();
record({
  step: 'login',
  status: login.status,
  code: result.error?.code,
  authenticated: result.data?.authenticated,
});
if (!login.ok) {
  await save();
  process.exit(1);
}
const cookie = login.headers.get('Set-Cookie')?.split(';')[0];
try {
  const snapshot = await fetch(base + '/api/v1/snapshot', {
    headers: { Cookie: cookie },
    signal: AbortSignal.timeout(120000),
  });
  const data = await snapshot.json();
  record({
    step: 'snapshot',
    status: snapshot.status,
    code: data.error?.code,
    source: data.data?.source,
    enrolledCourses: data.data?.enrolledCourses?.length,
    timetable: data.data?.timetable,
    meetings: data.data?.courses?.length,
    slots: data.data?.scheduleSlots?.length,
    gradesStatus: data.data?.gradesStatus,
    gradeTerms: Object.keys(data.data?.gradeTerms || {}),
    calendarStatus: data.data?.calendar?.status,
    calendarEvents: data.data?.calendarEvents?.length,
    calendarDelivery: data.data?.calendar?.delivery,
    hasSessionExpiry: Boolean(data.data?.sessionExpiresAt),
    profileMatchesAccount:
      data.data?.profileId ===
      createHash('sha256').update(vars.NTOU_USERNAME.toUpperCase()).digest('base64'),
  });
  if (
    !snapshot.ok ||
    data.data.source !== 'ntou' ||
    (process.argv.includes('--require-complete') &&
      (data.data.gradesStatus !== 'available' ||
        data.data.calendar?.status !== 'available' ||
        !data.data.sessionExpiresAt ||
        data.data.profileId !==
          createHash('sha256').update(vars.NTOU_USERNAME.toUpperCase()).digest('base64')))
  )
    process.exitCode = 1;
  if (snapshot.ok && process.argv.includes('--history')) {
    const term = Object.keys(data.data.gradeTerms || {}).find((id) => id !== data.data.term.id);
    if (!term) throw Error('No historical term available');
    const response = await fetch(base + '/api/v1/timetable?term=' + encodeURIComponent(term), {
      headers: { Cookie: cookie },
      signal: AbortSignal.timeout(120000),
    });
    const history = await response.json();
    record({
      step: 'historical-timetable',
      status: response.status,
      term: history.data?.term?.id,
      enrolledCourses: history.data?.enrolledCourses?.length,
      meetings: history.data?.courses?.length,
    });
    if (!response.ok || history.data?.term?.id !== term || !history.data?.enrolledCourses?.length)
      process.exitCode = 1;
  }
} catch {
  process.exitCode = 1;
  record({ step: 'request', code: 'NETWORK_OR_TIMEOUT' });
} finally {
  const logout = await fetch(base + '/api/v1/auth/logout', {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: '{}',
  });
  const after = await fetch(base + '/api/v1/snapshot', { headers: { Cookie: cookie } });
  record({ step: 'logout', status: logout.status, revokedStatus: after.status });
  if (logout.status !== 200 || after.status !== 401) process.exitCode = 1;
  report.passed = !process.exitCode;
  await save();
}
