import type { CampusEvent, Course } from '../../packages/contracts/index.ts';
import { completedGrades } from './grades.ts';
export type AgendaItem = {
  code?: string;
  calendarId?: string;
  calendarLabel?: string;
  academicTerm?: string;
  id: string;
  title: string;
  start: string;
  end: string;
  room: string;
  kind: '課程' | '校務' | '活動' | '個人';
  description: string;
  date: string;
  startDate?: string;
  endDate?: string;
  sourceUrl?: string;
  color?: string;
};
export function parseDate(value: string) {
  return new Date(`${value}T12:00:00`);
}
export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function shiftDate(value: string, days: number) {
  const d = parseDate(value);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}
export function daysUntil(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
export function weekStart(value: string) {
  const day = parseDate(value).getDay();
  return shiftDate(value, -(day === 0 ? 6 : day - 1));
}
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
export function mergeConsecutiveCourses(courses: Course[]): Course[] {
  const merged: Course[] = [];
  for (const course of [...courses].sort(
    (a, b) => a.day - b.day || a.start.localeCompare(b.start),
  )) {
    const previous = merged.at(-1);
    const gap = previous ? minutes(course.start) - minutes(previous.end) : -1;
    if (
      previous &&
      previous.day === course.day &&
      (previous.code || previous.title) === (course.code || course.title) &&
      previous.title === course.title &&
      previous.teacher === course.teacher &&
      previous.room === course.room &&
      gap >= 0 &&
      gap <= 20
    )
      previous.end = course.end;
    else merged.push({ ...course });
  }
  return merged;
}
export function agendaFor(
  date: string,
  events: CampusEvent[],
  courses: Course[],
  term: { start: string | null; end: string | null },
  excludedDates: string[] = [],
): AgendaItem[] {
  const classes: AgendaItem[] =
    excludedDates.includes(date) ||
    (term.start !== null && date < term.start) ||
    (term.end !== null && date > term.end)
      ? []
      : mergeConsecutiveCourses(courses.filter((c) => c.day === parseDate(date).getDay())).map(
          (c) => ({
            ...c,
            id: `${c.id}-${date}`,
            date,
            kind: '課程',
            description: `${c.teacher} · ${c.credits} 學分。${(c as Course & { note?: string }).note ? `\n${(c as Course & { note?: string }).note}` : ''}`,
          }),
        );
  return [
    ...classes,
    ...events
      .filter((e) => e.date <= date && (e.endDate || e.date) >= date)
      .map((e) => ({ ...e, startDate: e.date, date, kind: e.category })),
  ].sort((a, b) => a.start.localeCompare(b.start));
}
export function monthCells(month: string): (string | null)[] {
  const first = parseDate(`${month}-01`);
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array(offset).fill(null),
    ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function shiftMonth(month: string, amount: number) {
  const d = parseDate(`${month}-01`);
  d.setMonth(d.getMonth() + amount);
  return dateKey(d).slice(0, 7);
}
export function gradeSummary(rows: { score: number | null; credits: number }[]) {
  const credits = rows.reduce((sum, r) => sum + r.credits, 0);
  const completed = completedGrades(rows);
  const completedCredits = completed.reduce((sum, r) => sum + r.credits, 0);
  return {
    credits,
    earned: completed.filter((r) => r.score! >= 60).reduce((sum, r) => sum + r.credits, 0),
    average: completedCredits
      ? (completed.reduce((sum, r) => sum + r.score! * r.credits, 0) / completedCredits).toFixed(1)
      : '—',
  };
}

/** Normalize school period labels without guessing unknown names. */
export function periodNumber(label: string): number | null {
  const value = label.trim().match(/^(?:第)?([0-9]+|[零〇一二三四五六七八九十]+)(?:節)?$/)?.[1];
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const digits = '零一二三四五六七八九';
  if (value === '〇') return 0;
  if (value.length === 1 && value !== '十') return digits.indexOf(value);
  const parts = value.match(/^([一二三四五六七八九])?十([一二三四五六七八九])?$/);
  return parts
    ? (parts[1] ? digits.indexOf(parts[1]) : 1) * 10 + (parts[2] ? digits.indexOf(parts[2]) : 0)
    : null;
}
