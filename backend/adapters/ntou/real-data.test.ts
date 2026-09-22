import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { parseCalendar, fetchCalendar, loadCalendar } from '../calendar.ts';
import { CALENDAR_INDEX_URL, calendarSource } from '../calendar-source.ts';
import { parseGrades, loadGradeDetail } from './grades.ts';
import { AisSession } from './http.ts';
const grades = readFileSync(new URL('../../fixtures/ntou-grades.html', import.meta.url), 'utf8');
const calendar = readFileSync(
  new URL('../../fixtures/ntou-calendar.html', import.meta.url),
  'utf8',
);
const calendarIndex = readFileSync(
  new URL('../../fixtures/ntou-calendar-index.html', import.meta.url),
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
    async (url) =>
      new Response(String(url) === CALENDAR_INDEX_URL ? calendarIndex : calendar, {
        headers: { 'content-type': 'text/html' },
      }),
  );
  assert.equal(live?.delivery, 'live');
});

test('calendar directory discovers the requested year and preserves its actual provenance', async () => {
  const nextIndex = calendarIndex.replaceAll('115', '116').replaceAll('123146', '999999');
  const nextCalendar = calendar.replaceAll('116', '117').replaceAll('115', '116');
  const calls: string[] = [];
  const result = await fetchCalendar('116-1', async (url, init) => {
    calls.push(String(url));
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal);
    return new Response(String(url) === CALENDAR_INDEX_URL ? nextIndex : nextCalendar, {
      headers: { 'content-type': 'text/html' },
    });
  });
  assert.deepEqual(calls, [
    CALENDAR_INDEX_URL,
    'https://academic.ntou.edu.tw/p/405-1005-999999,c834.php?Lang=zh-tw',
  ]);
  assert.equal(result.start, '2027-09-07');
  assert.equal(result.sourceUrl, calls[1]);
  assert.ok(result.events.every((event) => event.sourceUrl === calls[1]));
  assert.throws(() => calendarSource(calendarIndex, '116-1'), /CALENDAR_SOURCE_CHANGED/);
  assert.throws(() => calendarSource(calendarIndex, '115-3'), /CALENDAR_TERM_UNAVAILABLE/);
});

test('older calendar headings outside tables identify both semesters without mixing their rows', () => {
  const html = readFileSync(
    new URL('../../fixtures/ntou-calendar-114.html', import.meta.url),
    'utf8',
  );
  const source = 'https://academic.ntou.edu.tw/p/405-1005-112034,c834.php?Lang=zh-tw';
  const first = parseCalendar(html, '114-1', source);
  const second = parseCalendar(html, '114-2', source);
  assert.equal(first.start, '2025-09-08');
  assert.equal(second.start, '2026-02-23');
  assert.ok(first.end < second.start);
  assert.ok(first.events.every((event) => event.date < '2026-02-01'));
  assert.ok(second.events.every((event) => event.date >= '2026-02-01'));
  assert.ok(second.excludedDates.includes('2026-04-02'));
  assert.ok(second.excludedDates.includes('2026-04-07'));
  assert.throws(() => parseCalendar(html, '115-1', source), /CALENDAR_CHANGED/);
});

test('calendar discovery rejects unsafe or ambiguous links and mismatched year content', async () => {
  for (const href of [
    'https://evil.example/p/405-1005-123146,c834.php?Lang=zh-tw',
    'http://academic.ntou.edu.tw/p/405-1005-123146,c834.php?Lang=zh-tw',
    'https://user:pass@academic.ntou.edu.tw/p/405-1005-123146,c834.php?Lang=zh-tw',
    'https://academic.ntou.edu.tw/p/405-1005-123146,c834.php?Lang=zh-tw&redirect=evil',
    'https://academic.ntou.edu.tw/other',
  ]) {
    let count = 0;
    await assert.rejects(
      fetchCalendar('115-1', async () => {
        count++;
        return new Response(`<a href="${href}">國立臺灣海洋大學115學年度行事曆</a>`, {
          headers: { 'content-type': 'text/html' },
        });
      }),
      /CALENDAR_SOURCE_CHANGED/,
    );
    assert.equal(count, 1);
  }
  assert.throws(
    () => calendarSource(calendarIndex + calendarIndex.replaceAll('123146', '999999'), '115-1'),
    /CALENDAR_SOURCE_CHANGED/,
  );
  await assert.rejects(
    fetchCalendar(
      '116-1',
      async (url) =>
        new Response(
          String(url) === CALENDAR_INDEX_URL ? calendarIndex.replaceAll('115', '116') : calendar,
          { headers: { 'content-type': 'text/html' } },
        ),
    ),
    /CALENDAR_CHANGED/,
  );
});
