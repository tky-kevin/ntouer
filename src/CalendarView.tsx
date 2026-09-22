import type { CSSProperties } from 'react';
import { CalendarStatus } from './CalendarStatus';
import type { Workspace } from './platform/workspace-model';
import { calendars, categorize } from './lib/calendar-categories';
import { useSurfaceMotion } from './design-system/interaction';
import { WeekTimeline } from './WeekTimeline';
import { usePageState } from './lib/page-state';
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react';
import type { AcademicSnapshot, CampusEvent } from '../packages/contracts/index';
import { shiftDate, shiftMonth, weekStart, agendaFor, type AgendaItem } from './lib/model';
import { calendarDays, calendarItems, durationLabel, weekSegments } from './lib/calendar';
import { EmptyState, SectionHeading } from './design-system/components';

type Mode = '時間表' | '週' | '月';
export function CalendarView({
  snapshot,
  events,
  today,
  date,
  onDate,
  onSelect,
  onAdd,
  workspace,
  onManageCalendars,
}: {
  onAdd: () => void;
  workspace: Workspace;
  onManageCalendars: () => void;
  snapshot: AcademicSnapshot;
  events: CampusEvent[];
  today: string;
  date: string;
  onDate: (date: string) => void;
  onSelect: (item: AgendaItem) => void;
}) {
  const [mode, setMode] = usePageState<Mode>('calendar.mode', '月', (v) =>
    ['時間表', '週', '月'].includes(String(v)),
  );
  const [filters, setFilters] = usePageState<boolean>('calendar.filters', false);
  const [storedHidden, setHidden] = usePageState<string[]>(
    'calendar.hidden',
    [],
    (v) => Array.isArray(v) && v.every((k) => typeof k === 'string'),
  );
  const categories = calendars(workspace);
  const legacy: Record<string, string[]> = {
    課程: ['courses'],
    校務: ['holidays', 'study', 'exams', 'school'],
    活動: ['activities'],
    個人: ['personal'],
  };
  const hidden = storedHidden.flatMap((id) => legacy[id] || [id]);
  const motion = useSurfaceMotion<HTMLElement>(`${mode}:${date}`);
  const month = date.slice(0, 7);
  const days =
    mode === '週'
      ? Array.from({ length: 7 }, (_, i) => shiftDate(weekStart(date), i))
      : calendarDays(month);
  const items = calendarItems(days, events, snapshot)
    .map((item) => categorize(item, workspace))
    .filter((item) => !hidden.includes(item.calendarId!));
  const daily = agendaFor(
    date,
    events,
    snapshot.courses,
    snapshot.term,
    snapshot.calendar?.excludedDates,
  )
    .map((item) => categorize(item, workspace))
    .filter((item) => !hidden.includes(item.calendarId!));
  const move = (direction: number) =>
    onDate(mode === '週' ? shiftDate(date, direction * 7) : `${shiftMonth(month, direction)}-01`);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const eventButton = (item: AgendaItem) => (
    <button
      key={`${item.kind}-${item.id}`}
      className="calendar-entry"
      data-kind={item.kind}
      style={{ '--calendar-color': item.color } as CSSProperties}
      onClick={() => onSelect(item)}
    >
      <span className="calendar-entry-title">{item.title}</span>
      <span className="secondary">
        {item.calendarLabel} · {durationLabel(item)}
      </span>
      <span className="secondary">
        {item.startDate || item.date}
        {item.endDate && item.endDate !== (item.startDate || item.date) ? ` — ${item.endDate}` : ''}
      </span>
    </button>
  );
  return (
    <section ref={motion} className="calendar-feature">
      <CalendarStatus snapshot={snapshot} />
      <div className="calendar-content-heading">
        <h2>
          {mode === '週'
            ? `${days[0].slice(5)} — ${days[6].slice(5)}`
            : `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`}
        </h2>
        <div>
          <button
            className="icon-button"
            aria-label="日曆分類"
            aria-expanded={filters}
            onClick={() => setFilters((v) => !v)}
          >
            <SlidersHorizontal size={18} />
          </button>
          <button className="icon-button" aria-label="新增活動" onClick={onAdd}>
            <Plus size={21} />
          </button>
        </div>
      </div>
      <div className="calendar-controls">
        <div className="segmented" aria-label="行事曆檢視">
          {(['時間表', '週', '月'] as const).map((value) => (
            <button
              key={value}
              aria-pressed={mode === value}
              className={mode === value ? 'selected' : ''}
              onClick={() => setMode(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="date-controls">
          <button
            className="icon-button"
            aria-label={mode === '週' ? '上一週' : '上一個月'}
            onClick={() => move(-1)}
          >
            <ChevronLeft size={20} />
          </button>
          <button className="text-button" onClick={() => onDate(today)}>
            {mode === '週' ? '本週' : '本月'}
          </button>
          <button
            className="icon-button"
            aria-label={mode === '週' ? '下一週' : '下一個月'}
            onClick={() => move(1)}
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      {filters && (
        <fieldset className="calendar-categories">
          <legend>日曆分類</legend>
          {categories.map((category) => (
            <label
              key={category.id}
              style={{ '--calendar-color': category.color || 'var(--accent)' } as CSSProperties}
            >
              <input
                type="checkbox"
                checked={!hidden.includes(category.id)}
                onChange={(event) =>
                  setHidden(
                    event.target.checked
                      ? hidden.filter((id) => id !== category.id)
                      : [...hidden, category.id],
                  )
                }
              />
              {category.name}
            </label>
          ))}
          <button className="text-button" onClick={onManageCalendars}>
            管理分類
          </button>
        </fieldset>
      )}
      {mode === '時間表' ? (
        <div className="calendar-agenda">
          {items
            .filter(
              (item) => item.date <= `${month}-31` && (item.endDate || item.date) >= `${month}-01`,
            )
            .map(eventButton)}
          {!items.some(
            (item) => item.date <= `${month}-31` && (item.endDate || item.date) >= `${month}-01`,
          ) && <EmptyState title="這個月沒有符合分類的行程" />}
        </div>
      ) : mode === '週' ? (
        <WeekTimeline items={items} days={days} today={today} onSelect={onSelect} />
      ) : (
        <div className="calendar-board">
          <div className="calendar-weekdays">
            {['一', '二', '三', '四', '五', '六', '日'].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          {weeks.map((week) => {
            const segments = weekSegments(items, week[0]);
            const shown = segments;
            const rows = Math.max(1, ...shown.map((s) => s.lane + 1));
            return (
              <div
                className="calendar-week-row"
                key={week[0]}
                style={{ gridTemplateRows: `32px repeat(${rows}, 34px) 30px` }}
              >
                {week.map((day, i) => (
                  <button
                    key={day}
                    className={`calendar-date-cell ${day === date ? 'is-selected' : ''} ${day === today ? 'is-today' : ''} ${day.slice(0, 7) !== month ? 'is-outside' : ''}`}
                    style={{ gridColumn: i + 1, gridRow: 1 }}
                    aria-label={`${day}，查看當日行程`}
                    aria-pressed={day === date}
                    onClick={() => onDate(day)}
                  >
                    <span>{Number(day.slice(-2))}</span>
                  </button>
                ))}
                {shown.map((s) => (
                  <button
                    key={`${s.item.kind}-${s.item.id}`}
                    className={`calendar-bar ${s.before ? 'continues-before' : ''} ${s.after ? 'continues-after' : ''}`}
                    data-kind={s.item.kind}
                    style={
                      {
                        '--calendar-color': s.item.color,
                        gridColumn: `${s.start + 1} / ${s.finish + 2}`,
                        gridRow: s.lane + 2,
                      } as CSSProperties
                    }
                    title={`${s.item.title} · ${durationLabel(s.item)}`}
                    aria-label={`${s.item.title}，${s.item.date} 至 ${s.item.endDate || s.item.date}，${durationLabel(s.item)}`}
                    onClick={() => onSelect(s.item)}
                  >
                    <span>
                      {s.item.start && `${s.item.start} `}
                      {s.item.title}
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
      {mode !== '時間表' && (
        <section id="calendar-selected" className="section-space">
          <SectionHeading title="當日行程" meta={date} />
          {daily.length ? daily.map(eventButton) : <EmptyState title="這天沒有符合分類的行程" />}
        </section>
      )}
    </section>
  );
}
