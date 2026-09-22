import { ArrowUpRight, Plus } from 'lucide-react';
import { CalendarStatus } from './CalendarStatus';
import type { AcademicSnapshot } from '../packages/contracts';
import { AgendaList, EmptyState, SectionHeading } from './design-system/components';
import { agendaFor, daysUntil, type AgendaItem } from './lib/model';
import { shortcuts, type Preferences, type Shortcut } from './lib/preferences';

export function HomeView({
  snapshot,
  today,
  preferences,
  onCountdowns,
  onShortcuts,
  onShortcut,
  onDay,
  onSelect,
}: {
  snapshot: AcademicSnapshot;
  today: string;
  preferences: Preferences;
  onCountdowns: () => void;
  onShortcuts: () => void;
  onShortcut: (id: Shortcut) => void;
  onDay: (date: string) => void;
  onSelect: (item: AgendaItem) => void;
}) {
  const demo = snapshot.source === 'demo';
  const dailyItems = agendaFor(
    today,
    snapshot.calendarEvents,
    snapshot.courses,
    snapshot.term,
    snapshot.calendar?.excludedDates,
  );
  const visibleCountdowns = snapshot.calendarEvents
    .filter((e) => e.date >= today && preferences.countdowns.includes(e.id))
    .sort((a, b) => a.date.localeCompare(b.date));
  const countdown =
    visibleCountdowns.find((e) => e.id === preferences.primary) ?? visibleCountdowns[0];
  const selectedShortcuts = preferences.shortcuts;
  return (
    <>
      <div className="home-layout">
        <section className="countdown-section" aria-label="重要日期倒數">
          <SectionHeading
            title="倒數"
            action={
              <button className="text-button" onClick={onCountdowns}>
                管理 <ArrowUpRight size={15} />
              </button>
            }
          />
          <div className="countdown-body">
            <div className="constellation" aria-hidden="true">
              <svg viewBox="0 0 400 300">
                <path d="M40 100 120 36 218 100 330 52M120 36 150 176 218 100 290 245 370 180M40 100 90 245 150 176" />
                {[
                  [40, 100],
                  [120, 36],
                  [218, 100],
                  [330, 52],
                  [150, 176],
                  [290, 245],
                  [370, 180],
                  [90, 245],
                ].map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2 : 1.4} />
                ))}
              </svg>
            </div>
            {countdown ? (
              <>
                <p className="countdown-name">距離{countdown.title}</p>
                <div className="countdown-number">
                  <span>
                    {daysUntil(today, countdown.date) === 0
                      ? '00'
                      : daysUntil(today, countdown.date)}
                  </span>
                  <span className="outline-type">DAYS</span>
                </div>
                <div className="countdown-foot">
                  <span className="data-label">{countdown.date.slice(5).replace('-', '.')}</span>
                  <span>
                    {daysUntil(today, countdown.date) === 0
                      ? '就是今天'
                      : '把重要的日子，放在心上。'}
                  </span>
                </div>
              </>
            ) : (
              <EmptyState title="尚未選擇未來倒數">
                點選「管理」選擇顯示項目，或到行事曆新增活動。
              </EmptyState>
            )}
          </div>
          {visibleCountdowns.length > 1 && (
            <div className="secondary-countdowns" aria-label="其他倒數">
              {visibleCountdowns
                .filter((e) => e.id !== countdown?.id)
                .map((e) => (
                  <button
                    className="secondary-countdown"
                    key={e.id}
                    onClick={() => {
                      onDay(e.date);
                    }}
                    aria-label={`${e.title}，剩餘 ${daysUntil(today, e.date)} 天，查看行事曆`}
                  >
                    <span>{e.title}</span>
                    <strong>
                      {daysUntil(today, e.date)}
                      <small>天</small>
                    </strong>
                    <small>{e.date.slice(5).replace('-', '.')}</small>
                  </button>
                ))}
            </div>
          )}
        </section>
        <section className="today-section">
          <SectionHeading
            title="今日行程"
            meta={`${String(dailyItems.length).padStart(2, '0')} 項`}
            action={
              <button
                className="text-button"
                onClick={() => {
                  onDay(today);
                }}
                aria-label="查看完整行事曆"
              >
                <ArrowUpRight size={18} />
              </button>
            }
          />
          <AgendaList items={dailyItems} onSelect={onSelect} />
        </section>
        <section className="shortcuts-section">
          <SectionHeading
            title="常用功能"
            action={
              <button className="text-button" onClick={onShortcuts}>
                編輯
              </button>
            }
          />
          <div className="shortcut-grid">
            {selectedShortcuts.map((id, index) => (
              <button
                key={id}
                className={`shortcut ${index === 0 ? 'shortcut-primary' : ''}`}
                onClick={() => onShortcut(id)}
              >
                <span>{shortcuts.find((s) => s.id === id)!.label}</span>
                <ArrowUpRight size={18} />
              </button>
            ))}
            {selectedShortcuts.length < 4 && (
              <button
                className="shortcut shortcut-add"
                onClick={onShortcuts}
                aria-label="新增常用功能"
              >
                <Plus size={22} />
              </button>
            )}
          </div>
        </section>
      </div>
      <CalendarStatus snapshot={snapshot} />
      <p className="footnote">
        {demo
          ? '日期、課程與活動皆為示範資料'
          : snapshot.calendar?.status === 'available'
            ? '依校方上課週次與公告停課日推算；臨時異動及教師另訂日期請依通知。'
            : '尚未取得校曆，未套用停課資訊。'}
      </p>
    </>
  );
}
