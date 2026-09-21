import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { parseCalendar, fetchCalendar, loadCalendar } from '../calendar.ts';
import { parseGrades, loadGradeDetail } from './grades.ts';
import { AisSession } from './http.ts';
const grades = readFileSync(new URL('../../fixtures/ntou-grades.html', import.meta.url), 'utf8');
const calendar = readFileSync(
  new URL('../../fixtures/ntou-calendar.html', import.meta.url),
  'utf8',
);
test('grade columns are matched by header; pending and nonnumeric results are not zero', () => {
  const result = parseGrades(grades, 'synthetic');
  assert.equal(result.status, 'available');
  assert.deepEqual(Object.keys(result.terms), ['115-1', '114-3', '114-2']);
  assert.equal(result.terms['115-1'][0].score, null);
  assert.equal(result.terms['115-1'][0].scoreLabel, '未公布');
  assert.equal(result.terms['115-1'][0].temporaryScore, 78);
  assert.equal(
    parseGrades(grades.replace('TEMP_SMS_FMARK_DESC=78', 'TEMP_SMS_FMARK_DESC=0'), 'synthetic')
      .terms['115-1'][0].temporaryScore,
    0,
  );
  assert.equal(
    parseGrades(grades.replace('COSID=C103', 'COSID=OTHER'), 'synthetic').terms['115-1'][0]
      .temporaryScore,
    undefined,
  );
  assert.equal(
    parseGrades(grades.replace('TEMP_SMS_FMARK_DESC=78', 'TEMP_SMS_FMARK_DESC=+'), 'synthetic')
      .terms['115-1'][0].temporaryScore,
    null,
  );
  assert.equal(result.terms['114-2'][1].score, 0);
  assert.equal(result.terms['114-3'][0].scoreLabel, '通過');
  assert.throws(
    () => parseGrades(grades.replace('學期總成績', 'changed'), 'synthetic'),
    /GRADES_CHANGED/,
  );
  assert.throws(() => parseGrades(grades, 'another'), /STUDENT_IDENTITY_MISMATCH/);
  assert.equal(
    parseGrades(grades.replace(/<tr><td>[\s\S]*?<\/tr>/g, ''), 'synthetic').status,
    'no_records_returned',
  );
});
test('grade detail must perform ReQuery with fresh form state before interpreting rows', async () => {
  const shell =
    '<form><input name="__VIEWSTATE" value="fresh"><input name="STNO" value="SYNTHETIC"><span id="M_STNO">SYNTHETIC</span><a id="ReQuery"></a></form>';
  let calls = 0;
  const session = new AisSession(async (_input, init) => {
    const fields = new URLSearchParams(String(init?.body));
    if (calls++ === 0) {
      assert.equal(fields.get('Mode'), 'DETAIL');
      return new Response(shell, { headers: { 'Content-Type': 'text/html' } });
    }
    assert.equal(fields.get('__EVENTTARGET'), 'ReQuery');
    assert.equal(fields.get('__VIEWSTATE'), 'fresh');
    return new Response(grades, { headers: { 'Content-Type': 'text/html' } });
  });
  assert.equal(
    (await loadGradeDetail(session, '/Application/GRD/GRD50/GRD5010_02.aspx', 'synthetic', '3'))
      .status,
    'available',
  );
  assert.equal(calls, 2);
  assert.throws(() => parseGrades(shell, 'synthetic'), /GRADES_CHANGED/);
});
test('official calendar spans semesters, month ranges and explicit class suspension', () => {
  const first = parseCalendar(calendar, '115-1');
  assert.equal(first.start, '2026-09-07');
  assert.equal(first.end, '2026-12-26');
  assert.ok(first.excludedDates.includes('2026-09-25'));
  assert.ok(!first.excludedDates.includes('2026-10-17'));
  assert.ok(first.events.some((e) => e.date === '2026-09-07' && e.endDate === '2026-10-20'));
  const second = parseCalendar(calendar, '115-2');
  assert.equal(second.start, '2027-02-22');
  assert.ok(second.excludedDates.includes('2027-04-02'));
  assert.throws(() => parseCalendar(calendar, '116-1'), /CALENDAR_CHANGED/);
});
test('calendar fetch rejects non-HTML and status failures rather than claiming empty calendar', async () => {
  await assert.rejects(
    fetchCalendar('115-1', async () => new Response('oops', { status: 503 })),
    /CALENDAR_UNAVAILABLE/,
  );
  await assert.rejects(
    fetchCalendar(
      '115-1',
      async () => new Response('{}', { headers: { 'Content-Type': 'application/json' } }),
    ),
    /CALENDAR_UNAVAILABLE/,
  );
});

test('calendar fallback has explicit provenance and never applies to an unreviewed term', async () => {
  const down: typeof fetch = async () => {
    throw new Error('offline');
  };
  const copy = await loadCalendar('115-1', down);
  assert.equal(copy?.delivery, 'verified-copy');
  assert.equal(copy?.checkedAt.slice(0, 10), '2026-09-08');
  assert.equal(await loadCalendar('116-1', down), null);
  const live = await loadCalendar(
    '115-1',
    async () => new Response(calendar, { headers: { 'content-type': 'text/html' } }),
  );
  assert.equal(live?.delivery, 'live');
});
