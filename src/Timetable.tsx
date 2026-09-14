import { useState, type CSSProperties } from 'react';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { agendaFor, parseDate, shiftDate, type AgendaItem } from './lib/model';

export function Timetable({ snapshot, week, today, onSelect }: { snapshot: AcademicSnapshot; week: string; today: string; onSelect: (item: AgendaItem) => void }) {
  const [expanded, setExpanded] = useState(false);
  const slots = snapshot.scheduleSlots || Array.from({ length: 9 }, (_, i) => ({ label: String(i + 1), start: `${String(i + 8).padStart(2,'0')}:10`, end: `${String(i + 9).padStart(2,'0')}:00` }));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(week, i);
    return { date, label: ['一','二','三','四','五','六','日'][i], items: agendaFor(date, [], snapshot.courses, snapshot.term, snapshot.calendar?.excludedDates) };
  });
  const visibleSlots = slots.filter(slot => {
    const period = Number(slot.label.match(/\d+/)?.[0]);
    const uncommon = period === 0 || period === 5 || period >= 10;
    return expanded || !uncommon || days.some(day => day.items.some(item => item.start < slot.end && item.end > slot.start));
  });
  const collapsedDay = (index: number) => !expanded && index >= 5 && !days[index].items.length;
  const columns = `30px ${days.map((_, i) => collapsedDay(i) ? '18px' : 'minmax(0, 1fr)').join(' ')}`;
  return <>
    <div className="timetable compact-timetable" aria-label="每週課表">
      <div className="week-grid" style={{ gridTemplateColumns: columns, gridTemplateRows: `38px repeat(${visibleSlots.length}, minmax(0, 1fr))` } as CSSProperties}>
        <div className="grid-corner">節次</div>
        {days.map((day, i) => <div key={day.date} className={`week-label ${day.date === today ? 'is-today' : ''} ${collapsedDay(i) ? 'collapsed-day' : ''}`}><span>{day.label}</span>{!collapsedDay(i) && <strong>{parseDate(day.date).getDate()}</strong>}</div>)}
        {visibleSlots.map((slot, row) => <div key={slot.start} className="time-label" style={{ gridColumn: 1, gridRow: row + 2 }}><span>{slot.label}</span><small>{slot.start}</small></div>)}
        {days.flatMap((day, column) => visibleSlots.map((slot, row) => <div key={`${day.date}-${slot.start}`} className={`timetable-cell ${collapsedDay(column) ? 'collapsed-day' : ''}`} style={{ gridColumn: column + 2, gridRow: row + 2 }}/>))}
        {days.flatMap((day, column) => day.items.map(item => {
          const covered = visibleSlots.map((slot, row) => item.start < slot.end && item.end > slot.start ? row : -1).filter(row => row >= 0);
          if (!covered.length) return null;
          return <button key={item.id} className="course-block" style={{ gridColumn: column + 2, gridRow: `${covered[0] + 2} / ${covered.at(-1)! + 3}` }} onClick={() => onSelect(item)} aria-label={`星期${day.label} ${item.title} ${item.start}–${item.end} ${item.room}`}><strong>{item.title}</strong><span>{item.room}</span></button>;
        }))}
      </div>
    </div>
    <div className="timetable-options"><span className="footnote">點課程看詳情</span><button className="text-button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? '摺疊空白時段' : '展開空白時段／週末'}</button></div>
  </>;
}
