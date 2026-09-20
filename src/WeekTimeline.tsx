import type { CSSProperties } from 'react';
import { useElementScroll } from './lib/page-state';
import type { AgendaItem } from './lib/model';
import { durationLabel, timedDay, weekSegments } from './lib/calendar';
export function WeekTimeline({
  items,
  days,
  today,
  onSelect,
}: {
  items: AgendaItem[];
  days: string[];
  today: string;
  onSelect: (item: AgendaItem) => void;
}) {
  const scroll = useElementScroll('calendar.timeline');
  const allDay = weekSegments(
    items.filter((item) => !item.start),
    days[0],
  );
  return (
    <div ref={scroll} className="week-timeline">
      <div className="week-time-heading">
        <span>時間</span>
        {days.map((day, i) => (
          <span key={day} className={day === today ? 'is-today' : ''}>
            {['一', '二', '三', '四', '五', '六', '日'][i]}
            <strong>{Number(day.slice(-2))}</strong>
          </span>
        ))}
      </div>
      <div
        className="week-all-day"
        aria-label="全天活動"
        style={{
          gridTemplateRows: `repeat(${Math.max(1, ...allDay.map((s) => s.lane + 1))},34px)`,
        }}
      >
        <span>全天</span>
        {allDay.map((s) => (
          <button
            key={s.item.id}
            className="calendar-bar"
            data-kind={s.item.kind}
            style={
              {
                '--calendar-color': s.item.color,
                gridColumn: `${s.start + 2}/${s.finish + 3}`,
                gridRow: s.lane + 1,
              } as CSSProperties
            }
            onClick={() => onSelect(s.item)}
            title={`${s.item.title} · ${durationLabel(s.item)}`}
          >
            <span>{s.item.title}</span>
          </button>
        ))}
      </div>
      <div className="week-hours-scroll">
        <div className="week-hours" aria-label="24 小時時間軸">
          <div className="hour-labels">
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} style={{ top: hour * 60 }}>
                {String(hour).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {days.map((day) => (
            <div className="week-day-hours" key={day}>
              {timedDay(items, day).map(({ item, start, end, lane, columns, unknownEnd }) => (
                <button
                  key={item.id}
                  className="timed-event"
                  data-kind={item.kind}
                  style={
                    {
                      '--calendar-color': item.color,
                      top: start,
                      height: Math.max(18, end - start),
                      left: `${(100 * lane) / columns}%`,
                      width: `${100 / columns}%`,
                    } as CSSProperties
                  }
                  aria-label={`${item.title} ${day} ${durationLabel(item)}`}
                  onClick={() => onSelect(item)}
                >
                  <strong>{item.title}</strong>
                  <small>
                    {item.start}–{unknownEnd ? '未提供' : item.end}
                  </small>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
