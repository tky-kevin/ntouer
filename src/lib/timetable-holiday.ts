import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
export function timetableHoliday(
  snapshot: Pick<AcademicSnapshot, 'calendar' | 'calendarEvents'>,
  date: string,
): string | undefined {
  if (snapshot.calendar?.status !== 'available' || !snapshot.calendar.excludedDates.includes(date))
    return;
  const event = snapshot.calendarEvents.find(
    (e) =>
      e.category === '校務' &&
      e.date <= date &&
      (e.endDate || e.date) >= date &&
      /放假|停課|補假|國定假日/.test(e.title),
  );
  return event?.title || '校曆停課';
}
