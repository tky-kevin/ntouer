import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseEnv } from 'node:util';
const base = 'https://staging.ntouer.workers.dev';
const vars = parseEnv(await readFile('.dev.vars', 'utf8'));
const checks = [];
let cookie;
const record = (value) => {
  checks.push(value);
  console.log(JSON.stringify(value));
};
async function request(path, method = 'GET', body, session = cookie) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(session ? { Cookie: session } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(180000),
  });
  const d = await r.json();
  return { r, d };
}
async function login() {
  const { r, d } = await request(
    '/api/v1/auth/login',
    'POST',
    { username: vars.NTOU_USERNAME, password: vars.NTOU_PASSWORD },
    '',
  );
  record({ step: 'login', status: r.status, code: d.error?.code });
  if (!r.ok) throw Error('LOGIN_FAILED');
  return r.headers.get('set-cookie')?.split(';')[0];
}
try {
  const { r: anonymous, d: session } = await request('/api/v1/auth/session');
  record({
    step: 'anonymous',
    status: anonymous.status,
    authenticated: session.data?.authenticated,
  });
  cookie = await login();
  let term;
  for (const section of ['grades', 'courses']) {
    const { r, d } = await request('/api/v1/sync?section=' + section);
    record({
      step: section,
      status: r.status,
      gradeTerms: Object.keys(d.data?.gradeTerms || {}).length,
      courses: d.data?.enrolledCourses?.length,
      code: d.error?.code,
    });
    if (!r.ok || d.data?.section !== section) throw Error('PART_FAILED');
    if (section === 'courses') term = d.data.term.id;
  }
  const { r: cal, d: calendar } = await request(
    '/api/v1/calendar?term=' + term,
    'GET',
    undefined,
    '',
  );
  record({
    step: 'public-calendar',
    status: cal.status,
    events: calendar.data?.calendarEvents?.length,
  });
  if (!cal.ok) throw Error('CALENDAR_FAILED');
  const old = cookie;
  cookie = await login();
  const { r: previous } = await request('/api/v1/sync?section=courses', 'GET', undefined, old);
  const { d: current } = await request('/api/v1/auth/session');
  record({
    step: 'replacement',
    oldStatus: previous.status,
    currentAuthenticated: current.data?.authenticated,
  });
  if (previous.status !== 401 || !current.data?.authenticated) throw Error('REPLACEMENT_FAILED');
} catch (e) {
  process.exitCode = 1;
  record({ step: 'failure', reason: e.message });
} finally {
  if (cookie) {
    const { r } = await request('/api/v1/auth/logout', 'POST', {});
    record({ step: 'logout', status: r.status });
  }
  await mkdir('artifacts', { recursive: true });
  await writeFile(
    'artifacts/smoke-progress.json',
    JSON.stringify({ passed: !process.exitCode, checks }, null, 2),
  );
}
