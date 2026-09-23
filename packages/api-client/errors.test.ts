import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, ApiClientError } from './index.ts';
import { errorMessage } from '../../src/lib/error-message.ts';

test('authentication responses require boolean state and a usable authenticated identity', async () => {
  for (const data of [
    null,
    {},
    { authenticated: 'true' },
    { authenticated: true },
    { authenticated: true, profileId: 'local' },
    { authenticated: true, profileId: {} },
    { authenticated: false, profileId: 'account-a' },
  ]) {
    const client = createApiClient('', async () =>
      Response.json({ data, requestId: 'auth-trace' }),
    );
    for (const call of [() => client.login('synthetic', 'synthetic'), () => client.session()])
      await assert.rejects(
        call(),
        (error: unknown) =>
          error instanceof ApiClientError &&
          error.code === 'API_RESPONSE_INVALID' &&
          error.requestId === 'auth-trace',
      );
  }
  const client = createApiClient('', async () => Response.json({ data: { authenticated: false } }));
  assert.deepEqual(await client.session(), { authenticated: false });
  await assert.rejects(client.login('synthetic', 'synthetic'));
});

test('section DTO validation rejects invalid nested data and keeps request trace', async () => {
  for (const data of [
    { section: 'grades', gradeTerms: null },
    { section: 'grades', gradeTerms: {}, gradesStatus: ['available'] },
    { section: 'grades', gradeTerms: {}, gradesStatus: { toString: null } },
    { section: 'grades' },
    { section: 'courses', gradeTerms: {} },
    { section: 'grades', gradeTerms: { '115-1': [null] } },
  ]) {
    const api = createApiClient('', async () => Response.json({ data, requestId: 'dto-trace' }));
    await assert.rejects(
      api.getPart('grades'),
      (e: unknown) =>
        e instanceof ApiClientError &&
        e.code === 'API_RESPONSE_INVALID' &&
        e.requestId === 'dto-trace',
    );
  }
  const api = createApiClient('', async () =>
    Response.json({
      data: { section: 'grades', gradeTerms: {}, courses: [], referenceDate: '2000-01-01' },
      requestId: 'ok',
    }),
  );
  assert.deepEqual(await api.getPart('grades'), { section: 'grades', gradeTerms: {} });
});

test('calendar DTO verifies requested term and optional metadata; legacy absent metadata remains valid', async () => {
  const data = {
    section: 'calendar',
    term: { id: '115-1', start: null, end: null },
    calendarEvents: [],
  };
  for (const patch of [
    { calendar: { status: 'available', excludedDates: false } },
    { term: { ...data.term, id: '115-2' } },
    { calendarEvents: [null] },
  ]) {
    const api = createApiClient('', async () =>
      Response.json({ data: { ...data, ...patch }, requestId: 'calendar-dto' }),
    );
    await assert.rejects(
      api.getCalendar('115-1'),
      (e: unknown) =>
        e instanceof ApiClientError &&
        e.code === 'API_RESPONSE_INVALID' &&
        e.requestId === 'calendar-dto',
    );
  }
  const api = createApiClient('', async () => Response.json({ data, requestId: 'calendar-ok' }));
  assert.deepEqual(await api.getCalendar('115-1'), data);
});
test('platform errors preserve safe status and trace without exposing body', async () => {
  for (const body of ['<html>private details</html>', '{"title":"private details"}', 'null', '{']) {
    const api = createApiClient(
      '',
      async () =>
        new Response(body, {
          status: 503,
          headers: { 'content-type': 'application/json', 'cf-ray': 'abc-TPE' },
        }),
    );
    await assert.rejects(
      api.session(),
      (e: unknown) =>
        e instanceof ApiClientError &&
        e.status === 503 &&
        e.requestId === 'abc-TPE' &&
        !e.message.includes('private'),
    );
  }
});
test('school error keeps diagnostic code and request identifier', async () => {
  const api = createApiClient('', async () =>
    Response.json(
      {
        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          diagnosticCode: 'CAPTCHA_IMAGE_UNAVAILABLE',
          message: '驗證碼圖片暫時無法取得，請稍後重新登入。',
        },
        requestId: 'test-id',
      },
      { status: 503 },
    ),
  );
  try {
    await api.session();
    assert.fail();
  } catch (e) {
    const m = errorMessage(e);
    assert.equal(m.code, 'CAPTCHA_IMAGE_UNAVAILABLE');
    assert.equal(m.requestId, 'test-id');
    assert.equal(m.status, 503);
  }
});
test('network failure has actionable copy, caller cancellation is preserved', async () => {
  const api = createApiClient('', async () => {
    throw TypeError('raw browser message');
  });
  await assert.rejects(
    api.session(),
    (e: unknown) => e instanceof ApiClientError && e.code === 'NETWORK_UNAVAILABLE',
  );
  const c = new AbortController();
  c.abort();
  await assert.rejects(
    api.getPart('grades', c.signal),
    (e: unknown) => e instanceof DOMException && e.name === 'AbortError',
  );
  assert.equal(errorMessage(new SyntaxError('private backup content')).code, 'BACKUP_INVALID_JSON');
  assert.equal(errorMessage(new Error('internal implementation')).code, 'LOCAL_OPERATION_FAILED');
});

test('manual timetable and batch data serialize even after the caller cancels its view', async () => {
  let release!: (r: Response) => void;
  const pending = new Promise<Response>((r) => (release = r));
  const calls: string[] = [];
  let activeSignal: AbortSignal | undefined;
  const api = createApiClient('', async (url, init) => {
    calls.push(String(url));
    if (String(url).includes('/timetable')) {
      activeSignal = init?.signal as AbortSignal;
      return pending;
    }
    return Response.json({
      data: String(url).includes('/calendar')
        ? { section: 'calendar', term: { id: '115-1', start: null, end: null }, calendarEvents: [] }
        : { section: 'grades', gradeTerms: {} },
    });
  });
  const controller = new AbortController();
  const first = api.getTimetable('114-1', controller.signal);
  const cancelled = assert.rejects(
    first,
    (e: unknown) => e instanceof DOMException && e.name === 'AbortError',
  );
  const second = api.getPart('grades');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 1);
  controller.abort();
  await cancelled;
  assert.equal(activeSignal?.aborted, false); // School request is still running, not just the UI promise.
  await api.getCalendar('115-1');
  assert.equal(calls.length, 2);
  assert.ok(calls[1].includes('/calendar'));
  release(
    Response.json({
      data: { term: { id: '114-1', start: null, end: null }, courses: [], calendarEvents: [] },
    }),
  );
  await second;
  assert.equal(calls.length, 3);
  assert.ok(calls[2].includes('section=grades'));
});

test('queued cancellation sends no request and does not poison the following job', async () => {
  let release!: (r: Response) => void;
  const pending = new Promise<Response>((r) => (release = r));
  let calls = 0;
  const api = createApiClient('', async () =>
    ++calls === 1
      ? pending
      : Response.json({
          data: { section: 'courses', term: { id: '115-1', start: null, end: null }, courses: [] },
        }),
  );
  const first = api.getPart('courses'),
    controller = new AbortController();
  const cancelled = api.getPart('grades', controller.signal);
  const rejection = assert.rejects(
    cancelled,
    (e: unknown) => e instanceof DOMException && e.name === 'AbortError',
  );
  const last = api.getPart('courses');
  controller.abort();
  await rejection;
  release(
    Response.json({
      data: { section: 'courses', term: { id: '115-1', start: null, end: null }, courses: [] },
    }),
  );
  await first;
  await last;
  assert.equal(calls, 2);
});

test('lock rejection stops already queued requests without retrying; later action can proceed', async () => {
  let release!: (r: Response) => void;
  const pending = new Promise<Response>((r) => (release = r));
  let calls = 0;
  const api = createApiClient('', async () =>
    ++calls === 1
      ? pending
      : Response.json({
          data: { section: 'courses', term: { id: '115-1', start: null, end: null }, courses: [] },
        }),
  );
  const first = api.getPart('courses'),
    second = api.getPart('grades');
  const check = (e: unknown) =>
    e instanceof ApiClientError &&
    e.diagnosticCode === 'SYNC_ALREADY_RUNNING' &&
    e.requestId === 'lock-test';
  const rejected = Promise.all([assert.rejects(first, check), assert.rejects(second, check)]);
  release(
    Response.json(
      {
        error: { code: 'RATE_LIMITED', message: '同步中', diagnosticCode: 'SYNC_ALREADY_RUNNING' },
        requestId: 'lock-test',
      },
      { status: 429 },
    ),
  );
  await rejected;
  assert.equal(calls, 1);
  await api.getPart('courses');
  assert.equal(calls, 2);
});
