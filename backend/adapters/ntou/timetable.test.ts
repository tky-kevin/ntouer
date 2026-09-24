import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { AisSession } from './http.ts';
import {
  loadCourseList,
  parseCourseList,
  parseCourseDetail,
  matchCourseDetail,
  resolveSchedule,
} from './timetable.ts';
import { academicSnapshot } from './academic.ts';
import { mergeConsecutiveCourses } from '../../../src/lib/model.ts';
import { courseScheduleNote } from '../../../src/lib/course-schedule.ts';
const fixture = (name: string) =>
  readFileSync(new URL(`../../fixtures/${name}`, import.meta.url), 'utf8');
const timetable = fixture('ntou-timetable-reconciliation.html'),
  detail = fixture('ntou-course-detail.html');
const html = (value: string) => new Response(value, { headers: { 'Content-Type': 'text/html' } });

test('historical audit preserves changed rooms and enrollment without invented time slots', async () => {
  const cases: { case: string; html: string }[] = JSON.parse(fixture('ntou-timetable-audit.json'));
  for (const sample of cases) {
    const list = parseCourseList(sample.html);
    const schedule = await resolveSchedule(
      new AisSession(async () => {
        throw Error('Unexpected detail request');
      }),
      sample.html,
      list,
    );
    assert.equal(schedule.ignoredCells, 0);
    if (sample.case === 'room-changes') {
      assert.equal(list.size, 1);
      assert.deepEqual(
        schedule.courses.map((c) => c.room),
        ['ROOM-A', 'ROOM-B', 'ROOM-A'],
      );
      assert.equal(mergeConsecutiveCourses(schedule.courses).length, 3);
      assert.match(courseScheduleNote([...list.values()][0], schedule.courses), /不同教室/);
    } else {
      assert.equal(list.size, 2);
      assert.equal(schedule.courses.length, 0);
      for (const course of list.values())
        assert.match(courseScheduleNote(course, schedule.courses), /尚無上課時段/);
    }
  }
});

test('enrollment reads every page with fresh ReQuery state and same session', async () => {
  const first = {
    url: 'https://ais.ntou.edu.tw/list',
    html: fixture('ntou-enrollment-page-1.html'),
  };
  let requests = 0;
  const session = new AisSession(async (_url, init) => {
    requests++;
    const fields = new URLSearchParams(String(init?.body));
    assert.equal(fields.get('__VIEWSTATE'), 'page-1');
    assert.equal(fields.get('__EVENTTARGET'), 'ReQuery');
    assert.equal(fields.get('ActivePageControl'), 'PC');
    assert.equal(fields.get('PC$PageNo'), '2');
    assert.match(new Headers(init?.headers).get('Cookie') || '', /session=synthetic/);
    return html(fixture('ntou-enrollment-page-2.html'));
  });
  await session.jar.setCookie('session=synthetic; Path=/; Secure', 'https://ais.ntou.edu.tw');
  const result = await loadCourseList(session, first);
  assert.equal(requests, 1);
  assert.equal(result.list.size, 12);
  assert.ok([...result.list.values()].some((course) => course.code === 'SYN0012'));
  const scheduleHtml =
    '<table id="table2"><tr><th>節次</th></tr><tr><td>6 13:10~14:00</td><td></td><td><a href="javascript:fn_open(\'SAFE\');">範例課程12<br>SYN0012<br>範例系<br>A<br>ROOM</a></td><td></td><td></td><td></td><td></td><td></td></tr></table>';
  const schedule = await resolveSchedule(session, scheduleHtml, result.list);
  assert.equal(schedule.ignoredCells, 0);
  assert.equal(schedule.courses.length, 1);
  assert.equal(requests, 1); // No detail fallback for enrolled page-two courses.
  for (const bad of [
    first.html,
    fixture('ntou-enrollment-page-2.html').replace('SYN0012', 'SYN0011'),
  ]) {
    await assert.rejects(loadCourseList(new AisSession(async () => html(bad)), first));
  }
  await assert.rejects(
    loadCourseList(session, { ...first, html: first.html.replace('>2</span>', '>999</span>') }),
    /PAGING_CHANGED/,
  );
});

test('detail uses same session, GET allowlist and one lookup for repeated cells; enrollment is authoritative', async () => {
  const list = parseCourseList(timetable);
  let calls = 0;
  const session = new AisSession(async (url, init) => {
    calls++;
    assert.equal(new URL(String(url)).pathname, '/Application/TKE/TKE22/TKE2240_03.aspx');
    assert.equal(init?.method, 'GET');
    assert.match(new Headers(init?.headers).get('Cookie') || '', /session=synthetic/);
    return html(detail);
  });
  await session.jar.setCookie('session=synthetic; Path=/; Secure', 'https://ais.ntou.edu.tw');
  const result = await resolveSchedule(session, timetable, list);
  assert.equal(calls, 1);
  assert.equal(result.reconciledCells, 2);
  assert.equal(result.ignoredCells, 0);
  assert.equal(result.courses[0].title, '已選課程');
  assert.equal(result.courses[0].credits, 3);
  assert.equal(list.size, 2); // Includes a selected course with no known slot.
});
test('unmatched or failed details skip cells; never create enrollment or guess credits', async () => {
  const list = parseCourseList(timetable);
  for (const transport of [
    async () => html(detail.replace('TEST0001', 'OTHER001')),
    async () => html('maintenance'),
    async () => {
      throw new Error('timeout');
    },
  ]) {
    const result = await resolveSchedule(new AisSession(transport), timetable, list);
    assert.equal(result.courses.length, 0);
    assert.equal(result.ignoredCells, 2);
    assert.equal(list.size, 2);
  }
  const unsafe = timetable.replaceAll('javascript:fn_open("100000001");', 'https://evil.example/');
  const result = await resolveSchedule(
    new AisSession(async () => {
      throw new Error('must not call');
    }),
    unsafe,
    list,
  );
  assert.equal(result.ignoredCells, 2);
});
test('detail matches exact class or unique opening identity, never name alone or ambiguous enrollment', () => {
  const list = parseCourseList(timetable),
    info = parseCourseDetail(detail);
  assert.equal(matchCourseDetail(info, list)?.code, 'TEST0001');
  assert.equal(matchCourseDetail({ ...info, section: '2B' }, list), null);
  const original = [...list.values()][0];
  list.set('duplicate', { ...original, id: 'duplicate' });
  assert.equal(matchCourseDetail(info, list), null);
  list.get('duplicate')!.openingId = info.openingId;
  assert.equal(matchCourseDetail(info, list)?.id, 'duplicate');
});
test('expired authenticated detail still revokes the sync flow instead of hiding lost authorization', async () => {
  await assert.rejects(
    resolveSchedule(
      new AisSession(async () => html('<input id="LoginPWD">')),
      timetable,
      parseCourseList(timetable),
    ),
    /SESSION_EXPIRED/,
  );
});
test('detail reconciliation has count and time budgets so grades retain time to run', async () => {
  const anchor = timetable.match(/<a href=[\s\S]*?<\/a>/)![0];
  const many = timetable.replace(
    anchor,
    Array.from({ length: 9 }, (_, index) =>
      anchor.replaceAll('100000001', String(100000001 + index)),
    ).join(''),
  );
  for (const delay of [0, 5000]) {
    let calls = 0,
      time = 0;
    const session = new AisSession(async () => {
      calls++;
      time += delay;
      return html(detail.replace('TEST0001', 'OTHER001'));
    });
    const result = await resolveSchedule(session, many, parseCourseList(timetable), () => time);
    assert.equal(calls, delay ? 3 : 8);
    assert.equal(result.ignoredCells, 10);
    assert.equal(result.courses.length, 0);
  }
});
test('an unmatched timetable does not prevent grades and calendar from synchronizing', async () => {
  let menus = 0;
  const calendarTransport: typeof fetch = async (input) =>
    html(
      fixture(String(input).includes('412-') ? 'ntou-calendar-index.html' : 'ntou-calendar.html'),
    );
  const session = new AisSession(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const body = new URLSearchParams(String(init?.body || ''));
    if (path === '/MenuTree.aspx')
      return html(
        `<form></form><script>x.lastIndex=1;</script><a title="教務系統" href="/${menus++ ? 'grades' : 'timetable'}">menu</a>`,
      );
    if (path === '/timetable') return html(timetable);
    if (path.endsWith('TKE2240_03.aspx')) return html(detail.replace('TEST0001', 'OTHER001'));
    if (path === '/grades' && init?.method === 'GET') return html('<form></form>');
    if (path === '/grades')
      return html(
        `<script>var viewpage='/grade-detail';</script><table id="DataGrid"><tr><td onclick="doEdit1_2(this,'STNO|SYNTHETIC')">own</td></tr></table>`,
      );
    if (path === '/grade-detail' && body.get('__EVENTTARGET') === 'ReQuery')
      return html(fixture('ntou-grades.html'));
    if (path === '/grade-detail')
      return html('<form><span id="M_STNO">SYNTHETIC</span><button id="ReQuery"></button></form>');
    throw new Error('Unexpected test path');
  });
  const result = await academicSnapshot(session, 'SYNTHETIC', undefined, calendarTransport);
  assert.equal(result.enrolledCourses?.length, 2);
  assert.equal(result.timetable?.status, 'partial');
  assert.equal(result.timetable?.ignoredCells, 2);
  assert.equal(result.gradesStatus, 'available');
  assert.equal(result.calendar?.status, 'available');
});
