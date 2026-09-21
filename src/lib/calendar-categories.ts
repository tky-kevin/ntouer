import type { CalendarCategory, Workspace } from '../platform/workspace-model.ts';
import type { AgendaItem } from './model.ts';

export const defaultCalendars: CalendarCategory[] = [
  { id: 'courses', name: '課程', color: '' },
  { id: 'holidays', name: '假期與停課', color: '#c797a6' },
  { id: 'study', name: '選課與註冊', color: '#dfb465' },
  { id: 'exams', name: '考試與成績', color: '#aba1d5' },
  { id: 'school', name: '校務事項', color: '#a6aaa3' },
  { id: 'activities', name: '活動', color: '#a2b77c' },
  { id: 'personal', name: '個人', color: '#79b6aa' },
];
export function calendars(workspace: Pick<Workspace, 'calendarCategories'>): CalendarCategory[] {
  const saved = workspace.calendarCategories || [];
  return [
    ...defaultCalendars.map((c) => saved.find((s) => s.id === c.id) || c),
    ...saved.filter((c) => !defaultCalendars.some((d) => d.id === c.id)),
  ];
}
export function calendarIdFor(
  item: Pick<AgendaItem, 'id' | 'title' | 'kind'>,
  workspace: Pick<Workspace, 'eventCalendarIds'>,
): string {
  if (item.kind === '課程') return 'courses';
  if (workspace.eventCalendarIds?.[item.id]) return workspace.eventCalendarIds[item.id];
  if (item.kind === '校務') {
    if (/放假|停課|補假|寒假|暑假|國定假日/.test(item.title)) return 'holidays';
    if (/考試|期中考|期末考|成績/.test(item.title)) return 'exams';
    if (/選課|加退選|註冊|開學|抵免/.test(item.title)) return 'study';
    return 'school';
  }
  return item.kind === '活動' ? 'activities' : 'personal';
}
export function categorize(
  item: AgendaItem,
  workspace: Pick<Workspace, 'calendarCategories' | 'eventCalendarIds'>,
): AgendaItem {
  const available = calendars(workspace);
  const category =
    available.find((c) => c.id === calendarIdFor(item, workspace)) ||
    available.find((c) => c.id === 'personal')!;
  return {
    ...item,
    calendarId: category.id,
    calendarLabel: category.name,
    color: item.kind === '課程' && item.color ? item.color : category.color || undefined,
  };
}
