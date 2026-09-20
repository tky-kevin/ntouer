import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timetableHoliday } from './timetable-holiday.ts';
import { agendaFor } from './model.ts';
const event = {
  id: 'holiday',
  title: '中秋節（放假）',
  date: '2026-09-25',
  endDate: '2026-09-27',
  category: '校務' as const,
  start: '',
  end: '',
  room: '',
  description: '',
};
const data = {
  calendar: {
    status: 'available' as const,
    excludedDates: ['2026-09-25', '2026-09-26', '2026-09-28'],
  },
  calendarEvents: [event],
};
test('holiday labels require confirmed excluded dates, use ranges and never infer from a name alone', () => {
  assert.equal(timetableHoliday(data, '2026-09-25'), event.title);
  assert.equal(timetableHoliday(data, '2026-09-26'), event.title);
  assert.equal(timetableHoliday(data, '2026-09-27'), undefined);
  assert.equal(timetableHoliday(data, '2026-09-28'), '校曆停課');
  assert.equal(
    timetableHoliday(
      { ...data, calendar: { ...data.calendar, status: 'unavailable' } },
      '2026-09-25',
    ),
    undefined,
  );
  assert.equal(
    timetableHoliday({ ...data, calendarEvents: [{ ...event, category: '個人' }] }, '2026-09-25'),
    '校曆停課',
  );
});
test('excluded day suppresses lessons but recurring historical schedule retains them', () => {
  const course = {
    id: 'test',
    title: '課程',
    credits: 2,
    teacher: '測試',
    room: 'R',
    day: 5,
    start: '08:10',
    end: '10:00',
  };
  assert.equal(
    agendaFor('2026-09-25', [], [course], { start: null, end: null }, data.calendar.excludedDates)
      .length,
    0,
  );
  assert.equal(agendaFor('2026-09-25', [], [course], { start: null, end: null }).length, 1);
});
