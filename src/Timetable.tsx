import { usePageState } from './lib/page-state';
import { timetableHoliday } from './lib/timetable-holiday';
import { type CSSProperties } from 'react';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { agendaFor, periodNumber, parseDate, shiftDate, type AgendaItem } from './lib/model';

export function Timetable({
  snapshot,
  week,
  today,
  onSelect,
  recurring = false,
}: {
  recurring?: boolean;
  snapshot: AcademicSnapshot;
  week: string;
  today: string;
  onSelect: (item: AgendaItem) => void;
}) {
  const [expanded, setExpanded] = usePageState<boolean>('timetable.expanded', false);
  const baseSlots =
    snapshot.scheduleSlots ||
    Array.from({ length: 9 }, (_, i) => ({
      label: String(i + 1),
      start: `${String(i + 8).padStart(2, '0')}:10`,
      end: `${String(i + 9).padStart(2, '0')}:00`,
    }));
  const slots = [...baseSlots];
  for (const course of snapshot.courses)
    if (!slots.some((slot) => course.start < slot.end && course.end > slot.start))
      slots.push({ label: course.start, start: course.start, end: course.end });
  if (baseSlots.length) {
    const first = baseSlots.reduce((a, b) => (a.start < b.start ? a : b)),
      last = baseSlots.reduce((a, b) => (a.end > b.end ? a : b));
    const earliest = snapshot.courses.reduce(
      (time, c) => (c.start < time ? c.start : time),
      first.start,
    );
    const latest = snapshot.courses.reduce((time, c) => (c.end > time ? c.end : time), last.end);
    if (earliest < first.start && !slots.some((s) => s.start === earliest))
      slots.push({ label: earliest, start: earliest, end: first.start });
    if (latest > last.end && !slots.some((s) => s.end === latest))
      slots.push({ label: last.end, start: last.end, end: latest });
  }
  slots.sort((a, b) => a.start.localeCompare(b.start));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(week, i);
    return {
      date,
      holiday: recurring ? undefined : timetableHoliday(snapshot, date),
      label: ['一', '二', '三', '四', '五', '六', '日'][i],
      items: agendaFor(
        date,
        [],
        snapshot.courses,
        recurring ? { start: null, end: null } : snapshot.term,
        recurring ? undefined : snapshot.calendar?.excludedDates,
      ),
    };
  });
  const visibleSlots = slots.filter((slot) => {
    const period = periodNumber(slot.label);
    const uncommon = period === 0 || period === 5 || (period !== null && period >= 10);
    return (
      expanded ||
      !uncommon ||
      days.some((day) => day.items.some((item) => item.start < slot.end && item.end > slot.start))
    );
  });
  const visibleDays = days.filter(
    (day, index) => expanded || index < 5 || day.items.length > 0 || !!day.holiday,
  );
  const columns = `30px repeat(${visibleDays.length}, minmax(0, 1fr))`;
  return (
    <>
      <div className="timetable compact-timetable" aria-label="每週課表">
        <div
          className="week-grid"
          style={
            {
              gridTemplateColumns: columns,
              gridTemplateRows: `38px repeat(${visibleSlots.length}, minmax(28px, 1fr))`,
            } as CSSProperties
          }
        >
          <div className="grid-corner">節次</div>
          {visibleDays.map((day) => (
            <div
              key={day.date}
              className={`week-label ${day.holiday ? 'is-holiday' : ''} ${!recurring && day.date === today ? 'is-today' : ''}`}
            >
              <span>{day.label}</span>
              {!recurring && <strong>{parseDate(day.date).getDate()}</strong>}
            </div>
          ))}
          {visibleSlots.map((slot, row) => (
            <div
              key={slot.start}
              className="time-label"
              style={{ gridColumn: 1, gridRow: row + 2 }}
            >
              <span aria-label={slot.label}>
                {periodNumber(slot.label) ?? (slot.label === slot.start ? '自訂' : slot.label)}
              </span>
              <small>{slot.start}</small>
            </div>
          ))}
          {visibleDays.flatMap((day, column) =>
            visibleSlots.map((slot, row) => (
              <div
                key={`${day.date}-${slot.start}`}
                className="timetable-cell"
                style={{ gridColumn: column + 2, gridRow: row + 2 }}
              />
            )),
          )}
          {visibleDays.map(
            (day, column) =>
              day.holiday && (
                <div
                  key={`holiday-${day.date}`}
                  className="holiday-column"
                  role="note"
                  aria-label={`${day.date} ${day.holiday}，全天停課`}
                  style={{ gridColumn: column + 2, gridRow: `2 / ${visibleSlots.length + 2}` }}
                >
                  <span className="holiday-badge">停課</span>
                  <strong>{day.holiday}</strong>
                  <span>全天</span>
                </div>
              ),
          )}
          {visibleDays.flatMap((day, column) =>
            day.items.map((item) => {
              const covered = visibleSlots
                .map((slot, row) => (item.start < slot.end && item.end > slot.start ? row : -1))
                .filter((row) => row >= 0);
              if (!covered.length) return null;
              return (
                <button
                  key={item.id}
                  className="course-block"
                  style={
                    {
                      '--accent': item.color,
                      '--accent-text': item.color,
                      borderColor: item.color,
                      gridColumn: column + 2,
                      gridRow: `${covered[0] + 2} / ${covered.at(-1)! + 3}`,
                    } as CSSProperties
                  }
                  onClick={() => onSelect(item)}
                  aria-label={`星期${day.label} ${item.title} ${item.start}–${item.end} ${item.room}`}
                >
                  <strong>{item.title}</strong>
                  <span>{item.room}</span>
                </button>
              );
            }),
          )}
        </div>
      </div>
      <div className="timetable-options">
        <button
          className="text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? '摺疊空白時段' : '展開空白時段／週末'}
        </button>
      </div>
    </>
  );
}
