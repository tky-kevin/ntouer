import type { AcademicSnapshot, CampusEvent } from '../../packages/contracts/index.ts';
import { agendaFor, daysUntil, shiftDate, weekStart, type AgendaItem } from './model.ts';

export const calendarKinds = ['課程', '校務', '活動', '個人'] as const;
export function calendarDays(month: string): string[] {
  const start = weekStart(`${month}-01`);
  const next = new Date(`${month}-01T12:00:00`); next.setMonth(next.getMonth() + 1); next.setDate(0);
  const last = `${month}-${String(next.getDate()).padStart(2, '0')}`;
  const length = daysUntil(start, shiftDate(weekStart(last), 6)) + 1;
  return Array.from({ length }, (_, i) => shiftDate(start, i));
}
export function calendarItems(days: string[], events: CampusEvent[], snapshot: AcademicSnapshot): AgendaItem[] {
  const items = new Map<string, AgendaItem>();
  for (const day of days) for (const item of agendaFor(day, events, snapshot.courses, snapshot.term, snapshot.calendar?.excludedDates)) {
    items.set(`${item.kind}:${item.id}`, { ...item, date: item.startDate || item.date });
  }
  return [...items.values()].sort((a,b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}
export function durationLabel(item: AgendaItem): string {
  const days = daysUntil(item.startDate || item.date, item.endDate || item.date);
  if (!item.start) return days > 0 ? `全天 · ${days + 1} 天` : '全天';
  if (!item.end) return `${item.start} · 結束時間未提供`;
  const minutes = (v: string) => Number(v.slice(0,2)) * 60 + Number(v.slice(3));
  const total = days * 1440 + minutes(item.end) - minutes(item.start);
  const duration = total > 0 ? `${Math.floor(total / 60) ? `${Math.floor(total / 60)} 小時` : ''}${total % 60 ? ` ${total % 60} 分` : ''}`.trim() : '';
  return `${item.start}–${item.end}${duration ? ` · ${duration}` : ''}`;
}
export function weekSegments(items: AgendaItem[], week: string) {
  const end = shiftDate(week, 6), lanes: number[] = [];
  return items.filter(item => item.date <= end && (item.endDate || item.date) >= week)
    .sort((a,b) => a.date.localeCompare(b.date) || (b.endDate || b.date).localeCompare(a.endDate || a.date) || a.start.localeCompare(b.start))
    .map(item => {
      const start = Math.max(0, daysUntil(week, item.date));
      const finish = Math.min(6, daysUntil(week, item.endDate || item.date));
      let lane = lanes.findIndex(last => last < start); if (lane < 0) lane = lanes.length;
      lanes[lane] = finish;
      return { item, start, finish, lane, before: item.date < week, after: (item.endDate || item.date) > end };
    });
}
