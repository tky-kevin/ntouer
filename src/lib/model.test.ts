import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  periodNumber,
  agendaFor,
  mergeConsecutiveCourses,
  daysUntil,
  monthCells,
  weekStart,
  shiftMonth,
  gradeSummary,
} from './model.ts';
import { calendarEvents, courses, TERM_START, TERM_END } from '../../backend/adapters/demo.ts';
const agenda = (date: string) =>
  agendaFor(date, calendarEvents, courses, { start: TERM_START, end: TERM_END });

test('consecutive classes merge across short breaks, but not different rooms or separated sessions', () => {
  const base = {
    id: 'a',
    code: 'A',
    title: '範例',
    teacher: '教師',
    credits: 2,
    day: 2,
    room: 'R',
  };
  const rows = [
    { ...base, start: '13:10', end: '14:00' },
    { ...base, id: 'b', start: '14:10', end: '15:00' },
    { ...base, id: 'c', start: '16:00', end: '16:50' },
    { ...base, id: 'd', room: 'OTHER', start: '17:00', end: '17:50' },
  ];
  const result = mergeConsecutiveCourses(rows);
  assert.equal(result.length, 3);
  assert.equal(result[0].end, '15:00');
  assert.equal(rows[0].end, '14:00');
  assert.equal(agendaFor('2026-09-15', [], rows, { start: null, end: null }).length, 3);
});
test('countdown and calendar boundaries', () => {
  assert.equal(daysUntil('2026-09-07', '2026-11-02'), 56);
  assert.equal(daysUntil('2026-11-03', '2026-11-02'), -1);
  assert.equal(weekStart('2026-09-13'), '2026-09-07');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(monthCells('2028-02').filter(Boolean).length, 29);
  assert.equal(monthCells('2026-09')[0], null);
});
test('agenda merges real dates, recurring classes and all-day events', () => {
  assert.deepEqual(
    agenda('2026-09-07').map((i) => i.title),
    ['微積分', '程式設計', '社團迎新'],
  );
  assert.equal(agenda('2026-09-12').length, 0);
  assert.equal(agenda('2026-09-18')[0].title, '加退選截止');
  assert.equal(agenda('2027-02-01').length, 0);
});
test('average is credit-weighted and earned credits exclude failed courses', () => {
  assert.deepEqual(
    gradeSummary([
      { score: 90, credits: 3 },
      { score: 50, credits: 1 },
    ]),
    { credits: 4, earned: 3, average: '80.0' },
  );
  assert.equal(gradeSummary([]).average, '—');
  assert.equal(
    gradeSummary([
      { score: null, credits: 3 },
      { score: 90, credits: 2 },
    ]).average,
    '90.0',
  );
});
test('official suspension suppresses classes while multi-day campus events remain visible', () => {
  const term = { start: '2026-09-07', end: '2026-12-26' };
  const events = [
    {
      id: 'range',
      title: '申請期間',
      date: '2026-09-07',
      endDate: '2026-09-18',
      start: '',
      end: '',
      room: '',
      category: '校務' as const,
      description: '',
    },
  ];
  assert.equal(
    agendaFor('2026-09-07', events, courses, term, ['2026-09-07']).filter((i) => i.kind === '課程')
      .length,
    0,
  );
  assert.equal(agendaFor('2026-09-08', events, [], term)[0].date, '2026-09-08');
  assert.equal(agendaFor('2026-09-19', events, [], term).length, 0);
  assert.equal(agendaFor('2027-01-04', [], courses, term).length, 0);
});

test('school Chinese and Arabic period labels normalize, unknown labels stay visible', () => {
  [
    '零',
    '一',
    '二',
    '三',
    '四',
    '五',
    '六',
    '七',
    '八',
    '九',
    '十',
    '十一',
    '十二',
    '十三',
    '十四',
  ].forEach((label, index) => assert.equal(periodNumber(`第${label}節`), index));
  assert.equal(periodNumber('第〇節'), 0);
  assert.equal(periodNumber('第10節'), 10);
  assert.equal(periodNumber('5'), 5);
  assert.equal(periodNumber('午休'), null);
  assert.equal(periodNumber('第一二節'), null);
});

import { calendarDays, calendarItems, durationLabel, weekSegments } from './calendar.ts';
test('calendar range includes complete weeks across year and leap boundaries', () => {
  const days = calendarDays('2028-02');
  assert.equal(days[0], '2028-01-31');
  assert.equal(days.at(-1), '2028-03-05');
  assert.ok(days.includes('2028-02-29'));
  assert.equal(days.length % 7, 0);
});
test('multi-day agenda retains original dates and duration; week bars split without overlaps', () => {
  const event = {
    id: 'span',
    title: '跨月活動',
    date: '2026-08-31',
    endDate: '2026-09-09',
    start: '',
    end: '',
    room: '校園',
    category: '校務' as const,
    description: '',
  };
  const agenda = agendaFor('2026-09-02', [event], [], { start: null, end: null });
  assert.equal(agenda[0].startDate, '2026-08-31');
  assert.equal(durationLabel(agenda[0]), '全天 · 10 天');
  const item = { ...agenda[0], date: event.date };
  const second = {
    ...item,
    id: 'other',
    date: '2026-09-08',
    startDate: '2026-09-08',
    endDate: '2026-09-08',
  };
  const segments = weekSegments([item, second], '2026-09-07');
  assert.deepEqual(
    segments.map((s) => [s.start, s.finish, s.lane, s.before, s.after]),
    [
      [0, 2, 0, true, false],
      [1, 1, 1, false, false],
    ],
  );
  assert.equal(
    durationLabel({ ...second, start: '23:00', end: '01:30', endDate: '2026-09-09' }),
    '23:00–01:30 · 2 小時 30 分',
  );
  assert.match(durationLabel({ ...second, start: '08:00' }), /結束時間未提供/);
});
test('calendar includes spanning event once and excludes courses on suspension dates', () => {
  const event = {
    id: 'e',
    title: '長活動',
    date: '2026-09-01',
    endDate: '2026-09-30',
    start: '',
    end: '',
    room: '',
    category: '活動' as const,
    description: '',
  };
  const snapshot = {
    courses,
    term: { id: '115-1', start: TERM_START, end: TERM_END },
    calendar: { excludedDates: ['2026-09-07'] },
  } as Parameters<typeof calendarItems>[2];
  const items = calendarItems(['2026-09-07', '2026-09-08'], [event], snapshot);
  assert.equal(items.filter((i) => i.id === 'e').length, 1);
  assert.equal(items.filter((i) => i.kind === '課程' && i.date === '2026-09-07').length, 0);
});

test('weekly timeline separates all-day and overlapping times, clipping overnight at midnight', async () => {
  const { timedDay } = await import('./calendar.ts');
  const base = {
    id: 'a',
    kind: '個人' as const,
    title: 'Activity',
    date: '2026-09-15',
    room: '',
    description: '',
    start: '10:00',
    end: '12:00',
  };
  const items = [
    base,
    { ...base, id: 'b', start: '11:00', end: '13:00' },
    { ...base, id: 'c', start: '13:00', end: '14:00' },
    { ...base, id: 'all', start: '', end: '' },
    { ...base, id: 'night', start: '23:00', end: '00:00', endDate: '2026-09-16' },
  ];
  const rows = timedDay(items, '2026-09-15');
  assert.equal(rows.length, 4);
  assert.equal(rows[0].columns, 2);
  assert.notEqual(rows[0].lane, rows[1].lane);
  assert.equal(rows[2].columns, 1);
  assert.equal(rows[3].end, 1440);
  assert.equal(timedDay(items, '2026-09-16').length, 0);
  const overnight = { ...base, start: '23:00', end: '02:00', endDate: '2026-09-16' };
  assert.equal(timedDay([overnight], '2026-09-16')[0].start, 0);
  assert.equal(timedDay([overnight], '2026-09-16')[0].end, 120);
});
