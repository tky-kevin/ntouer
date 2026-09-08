import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agendaFor, daysUntil, monthCells, weekStart, shiftMonth, gradeSummary } from './model.ts';
import { calendarEvents, courses, TERM_START, TERM_END } from '../../backend/adapters/demo.ts';
const agenda = (date: string) => agendaFor(date, calendarEvents, courses, { start: TERM_START, end: TERM_END });
test('countdown and calendar boundaries', () => {
  assert.equal(daysUntil('2026-09-07', '2026-11-02'), 56);
  assert.equal(daysUntil('2026-11-03', '2026-11-02'), -1);
  assert.equal(weekStart('2026-09-13'), '2026-09-07');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(monthCells('2028-02').filter(Boolean).length, 29);
  assert.equal(monthCells('2026-09')[0], null);
});
test('agenda merges real dates, recurring classes and all-day events', () => {
  assert.deepEqual(agenda('2026-09-07').map(i => i.title), ['微積分', '程式設計', '社團迎新']);
  assert.equal(agenda('2026-09-12').length, 0);
  assert.equal(agenda('2026-09-18')[0].title, '加退選截止');
  assert.equal(agenda('2027-02-01').length, 0);
});
test('average is credit-weighted and earned credits exclude failed courses', () => {
  assert.deepEqual(gradeSummary([{ score: 90, credits: 3 }, { score: 50, credits: 1 }]), { credits: 4, earned: 3, average: '80.0' });
  assert.equal(gradeSummary([]).average, '—');
  assert.equal(gradeSummary([{ score: null, credits: 3 }, { score: 90, credits: 2 }]).average, '90.0');
});
test('official suspension suppresses classes while multi-day campus events remain visible', () => {
  const term={start:'2026-09-07',end:'2026-12-26'};
  const events=[{id:'range',title:'申請期間',date:'2026-09-07',endDate:'2026-09-18',start:'',end:'',room:'',category:'校務' as const,description:''}];
  assert.equal(agendaFor('2026-09-07',events,courses,term,['2026-09-07']).filter(i=>i.kind==='課程').length,0);
  assert.equal(agendaFor('2026-09-08',events,[],term)[0].date,'2026-09-08');
  assert.equal(agendaFor('2026-09-19',events,[],term).length,0);
  assert.equal(agendaFor('2027-01-04',[],courses,term).length,0);
});
