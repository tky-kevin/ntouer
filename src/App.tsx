import { SystemExamples, MotionSpec } from './design-system/SystemExamples';
import { EventEditor } from './EventEditor';
import { CalendarManager } from './CalendarManager';
import { CourseDetailEditor } from './CourseDetailEditor';
import { CalendarAssignment } from './CalendarAssignment';
import { usePageState, usePageScroll, validDate, validTerm } from './lib/page-state';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  Home,
  LayoutGrid,
  Palette,
  Plus,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import type { AcademicSnapshot, CampusEvent } from '../packages/contracts/index';
import { platform } from './platform';
import { CourseManager } from './CourseManager';
import { LocalDataTools } from './LocalDataTools';
import type { Workspace } from './platform/workspace-model';
import { CalendarView } from './CalendarView';
import { durationLabel } from './lib/calendar';
import { TimetableView } from './TimetableView';
import { GradeAnalysis } from './GradeAnalysis';
import { analyzeGrades } from './lib/grades';
import { ErrorNotice, useErrorDialog } from './design-system/Errors';
import { sectionForView } from './lib/sync';
import type { SyncSection } from '../packages/contracts';
import { AsyncStatus, type Operation } from './design-system/AsyncStatus';
import { agendaFor, daysUntil, gradeSummary, parseDate, type AgendaItem } from './lib/model';
import {
  AgendaList,
  AuthRequired,
  EmptyState,
  Modal,
  ModalPresence,
  SectionHeading,
} from './design-system/components';

import {
  customTokens,
  defaultCustom,
  readCustom,
  themes,
  type Theme,
  type CustomPalette,
} from './design-system/palette';
import { PalettePicker } from './design-system/PalettePicker';
import { ControlStates } from './design-system/ControlStates';
type View = 'home' | 'grades' | 'timetable' | 'calendar' | 'system';
const navigation = [
  { id: 'home', label: '首頁', icon: Home },
  { id: 'grades', label: '成績', icon: BookOpen },
  { id: 'timetable', label: '課表', icon: LayoutGrid },
  { id: 'calendar', label: '行事曆', icon: CalendarDays },
] as const;
const shortcuts = [
  { id: 'grades', label: '成績' },
  { id: 'timetable', label: '課表' },
  { id: 'calendar', label: '行事曆' },
  { id: 'settings', label: '外觀設定' },
  { id: 'system', label: '設計系統' },
] as const;
type Shortcut = (typeof shortcuts)[number]['id'];
function savedPreferences(): {
  theme: Theme;
  custom: CustomPalette;
  countdowns: string[];
  primary: string;
  shortcuts: Shortcut[];
} {
  try {
    const s = JSON.parse(platform.preferences.get('ntouer.preferences.v1') || '{}');
    return {
      theme: s.theme === 'custom' || themes.some((t) => t.id === s.theme) ? s.theme : 'harbor',
      custom: readCustom(s.custom),
      countdowns: Array.isArray(s.countdowns)
        ? [
            ...new Set<string>(
              s.countdowns.filter((id: unknown) => typeof id === 'string' && id.length < 100),
            ),
          ]
        : ['midterm', 'add-drop'],
      primary: typeof s.primary === 'string' ? s.primary : 'midterm',
      shortcuts: Array.isArray(s.shortcuts)
        ? [
            ...new Set<Shortcut>(
              s.shortcuts.filter((id: unknown) => shortcuts.some((s) => s.id === id)),
            ),
          ].slice(0, 4)
        : ['grades', 'timetable', 'calendar'],
    };
  } catch {
    return {
      theme: 'harbor',
      custom: { ...defaultCustom },
      countdowns: ['midterm', 'add-drop'],
      primary: 'midterm',
      shortcuts: ['grades', 'timetable', 'calendar'],
    };
  }
}
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }).format(
    parseDate(value),
  );

export function App({
  onDeleteLocal,
  onLogin,
  onViewChange,
  syncProgress = 0,
  pendingSections = [],
  initializing = false,
  snapshot,
  onLogout,
  onRefresh,
  syncing,
  syncError,
  operation = 'snapshot',
  authenticated = false,
  rawSnapshot,
  workspace,
  onWorkspaceChange,
}: {
  onDeleteLocal: () => Promise<void>;
  onLogin: () => void;
  onViewChange: (view: string) => void;
  syncProgress?: number;
  pendingSections?: SyncSection[];
  initializing?: boolean;
  rawSnapshot: AcademicSnapshot;
  workspace: Workspace;
  onWorkspaceChange: (workspace: Workspace) => Promise<void>;
  snapshot: AcademicSnapshot;
  onLogout: () => Promise<void>;
  onRefresh: () => void;
  syncing: boolean;
  syncError: string;
  operation?: Operation;
  authenticated?: boolean;
}) {
  const [initialPrefs] = useState(savedPreferences);
  const reportError = useErrorDialog();
  const [deleting, setDeleting] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false);
  const { calendarEvents, courses, gradeTerms, referenceDate: DEMO_TODAY } = snapshot;
  const demo = snapshot.source === 'demo';
  const agenda = (date: string, events: typeof calendarEvents) =>
    agendaFor(date, events, courses, snapshot.term, snapshot.calendar?.excludedDates);
  const [view, setView] = usePageState<View>('view', 'home', (v) =>
    ['home', 'grades', 'timetable', 'calendar', 'system'].includes(String(v)),
  );
  const [theme, setTheme] = useState<Theme>(initialPrefs.theme);
  const [custom, setCustom] = useState<CustomPalette>(initialPrefs.custom);
  const saveCustom = (palette: CustomPalette) => {
    setCustom(palette);
    setTheme('custom');
    setNotice('已套用自訂配色');
  };
  const [today, setToday] = usePageState('home.date', DEMO_TODAY, validDate);
  const events = calendarEvents;
  const [selectedDate, setSelectedDate] = usePageState('calendar.date', DEMO_TODAY, validDate);
  const [term, setTerm] = usePageState('grades.term', Object.keys(gradeTerms)[0] || '', validTerm);
  useEffect(() => {
    if (Object.keys(gradeTerms).length && !gradeTerms[term])
      setTerm(Object.keys(gradeTerms)[0] || '');
  }, [gradeTerms, term]);
  const [countdownId, setCountdownId] = useState(initialPrefs.primary);
  const [countdownIds, setCountdownIds] = useState(
    initialPrefs.countdowns.some((id) => calendarEvents.some((e) => e.id === id))
      ? initialPrefs.countdowns
      : calendarEvents
          .filter((e) => e.date >= DEMO_TODAY)
          .slice(0, 2)
          .map((e) => e.id),
  );
  const initializedCountdowns = useRef(calendarEvents.length > 0);
  useEffect(() => {
    if (!initializedCountdowns.current && calendarEvents.length) {
      initializedCountdowns.current = true;
      setCountdownIds(
        calendarEvents
          .filter((e) => e.date >= DEMO_TODAY)
          .slice(0, 2)
          .map((e) => e.id),
      );
    }
  }, [calendarEvents, DEMO_TODAY]);
  const [draftCountdowns, setDraftCountdowns] = useState<string[]>([]);
  const [draftPrimary, setDraftPrimary] = useState('');
  function editCountdowns() {
    setDraftCountdowns(visibleCountdowns.map((e) => e.id));
    setDraftPrimary(countdown?.id || '');
    setDialog('countdown');
  }
  const [selectedShortcuts, setSelectedShortcuts] = useState<Shortcut[]>(initialPrefs.shortcuts);
  const [draftShortcuts, setDraftShortcuts] = useState<Shortcut[]>(initialPrefs.shortcuts);
  const [dialog, setDialog] = useState<
    | 'settings'
    | 'shortcuts'
    | 'countdown'
    | 'new-event'
    | 'courses'
    | 'local-data'
    | 'calendars'
    | null
  >(null);
  const [editingSnapshot, setEditingSnapshot] = useState(rawSnapshot);
  const [detail, setDetail] = useState<AgendaItem | null>(null);
  const [editingEvent, setEditingEvent] = useState<CampusEvent | undefined>();
  const [notice, setNotice] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const dailyItems = agenda(today, events);
  const upcoming = events
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const visibleCountdowns = upcoming.filter((e) => countdownIds.includes(e.id));
  const countdown = visibleCountdowns.find((e) => e.id === countdownId) ?? visibleCountdowns[0];
  const semesterGrades = gradeTerms[term] || [];
  const summary = gradeSummary(semesterGrades);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const preset = themes.find((t) => t.id === theme);
    const generated = theme === 'custom' || ['daylight', 'seafoam', 'paper'].includes(theme);
    for (const [key, value] of Object.entries(
      customTokens(theme === 'custom' ? custom : { canvas: preset!.canvas, accent: preset!.color }),
    )) {
      const property = key === 'color-scheme' ? key : `--${key}`;
      if (generated) root.style.setProperty(property, value);
      else root.style.removeProperty(property);
    }
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        'content',
        getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim(),
      );
  }, [theme, custom]);
  useEffect(() => {
    try {
      platform.preferences.set(
        'ntouer.preferences.v1',
        JSON.stringify({
          theme,
          custom,
          countdowns: countdownIds,
          primary: countdownId,
          shortcuts: selectedShortcuts,
        }),
      );
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }, [theme, custom, countdownIds, countdownId, selectedShortcuts]);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(id);
  }, [notice]);
  const captureScroll = usePageScroll(view, !initializing);
  useEffect(() => onViewChange(view), [view, onViewChange]);
  function go(next: View) {
    if (next !== view) captureScroll();
    setView(next);
    onViewChange(next);
    setDialog(null);
    setDetail(null);
  }
  function chooseDay(day: string) {
    setSelectedDate(day);
  }
  function editShortcuts() {
    setDraftShortcuts([...selectedShortcuts]);
    setDialog('shortcuts');
  }
  function changeDemoDate(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2026-01-01' || day > '2027-12-31') return;
    setToday(day);
    chooseDay(day);
  }
  function moveShortcut(index: number, offset: number) {
    setDraftShortcuts((previous) => {
      const copy = [...previous];
      [copy[index], copy[index + offset]] = [copy[index + offset], copy[index]];
      return copy;
    });
  }
  const pageTitle =
    view === 'home'
      ? '海大人'
      : view === 'system'
        ? '設計系統'
        : navigation.find((n) => n.id === view)!.label;
  return (
    <>
      <a href="#main" className="skip-link">
        跳至內容
      </a>
      <div className="app-shell">
        <header className="app-header">
          <div className="title-group">
            {view === 'system' && (
              <button className="icon-button" onClick={() => go('home')} aria-label="回首頁">
                <ArrowLeft size={22} />
              </button>
            )}
            <h1>{pageTitle}</h1>
            {import.meta.env.MODE === 'staging' && <span className="demo-badge">測試版</span>}
            {demo && <span className="demo-badge">模擬資料</span>}
          </div>
          <div className="header-actions">
            {!demo && (
              <button
                className="icon-button"
                aria-label="更新資料"
                title="更新資料"
                disabled={syncing && (authenticated || operation === 'login')}
                onClick={onRefresh}
              >
                <RefreshCw className={syncing ? 'loading-spinner' : ''} size={21} />
                {syncing && operation === 'snapshot' && (
                  <span className="sync-percent" aria-label={`同步完成 ${syncProgress}%`}>
                    {syncProgress}%
                  </span>
                )}
              </button>
            )}
            <button
              className="icon-button"
              aria-label="開啟設定"
              onClick={() => setDialog('settings')}
            >
              <Settings2 size={22} strokeWidth={1.5} />
            </button>
          </div>
        </header>
        <main id="main" key={view} className={`page-content view-${view}`}>
          <ErrorNotice message={syncError} />
          {(initializing ||
            (pendingSections.includes(sectionForView(view)) &&
              (view === 'grades'
                ? !snapshot.gradesStatus
                : view === 'calendar'
                  ? !snapshot.calendar
                  : !snapshot.timetable))) && (
            <div className="primary-loading" role="status">
              <RefreshCw className="loading-spinner" size={36} />
              <p>
                {initializing
                  ? '讀取本機資料…'
                  : `正在取得${view === 'grades' ? '成績' : view === 'calendar' ? '校曆' : '課表'}…`}
              </p>
              <progress aria-label="載入目前頁面資料" />
            </div>
          )}
          {view === 'home' && (
            <>
              <div className="home-layout">
                <section className="countdown-section" aria-label="重要日期倒數">
                  <SectionHeading
                    title="倒數"
                    action={
                      <button className="text-button" onClick={editCountdowns}>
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
                          <span className="data-label">
                            {countdown.date.slice(5).replace('-', '.')}
                          </span>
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
                              chooseDay(e.date);
                              go('calendar');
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
                          chooseDay(today);
                          go('calendar');
                        }}
                        aria-label="查看完整行事曆"
                      >
                        <ArrowUpRight size={18} />
                      </button>
                    }
                  />
                  <AgendaList items={dailyItems} onSelect={setDetail} />
                </section>
                <section className="shortcuts-section">
                  <SectionHeading
                    title="常用功能"
                    action={
                      <button className="text-button" onClick={editShortcuts}>
                        編輯
                      </button>
                    }
                  />
                  <div className="shortcut-grid">
                    {selectedShortcuts.map((id, index) => (
                      <button
                        key={id}
                        className={`shortcut ${index === 0 ? 'shortcut-primary' : ''}`}
                        onClick={() => (id === 'settings' ? setDialog('settings') : go(id))}
                      >
                        <span>{shortcuts.find((s) => s.id === id)!.label}</span>
                        <ArrowUpRight size={18} />
                      </button>
                    ))}
                    {selectedShortcuts.length < 4 && (
                      <button
                        className="shortcut shortcut-add"
                        onClick={editShortcuts}
                        aria-label="新增常用功能"
                      >
                        <Plus size={22} />
                      </button>
                    )}
                  </div>
                </section>
              </div>
              <p className="footnote">
                {demo
                  ? '日期、課程與活動皆為示範資料'
                  : snapshot.calendar?.status === 'available'
                    ? '依校方上課週次與公告停課日推算；臨時異動及教師另訂日期請依通知。'
                    : '尚未取得校曆，未套用停課資訊。'}
              </p>
            </>
          )}

          {view === 'grades' &&
            (Object.keys(gradeTerms).length ? (
              <>
                <section>
                  <SectionHeading
                    title="學期概況"
                    action={
                      <select
                        aria-label="成績學期"
                        value={term}
                        onChange={(e) => setTerm(e.target.value)}
                      >
                        {Object.keys(gradeTerms).map((id) => (
                          <option key={id} value={id}>
                            {id} 學期
                          </option>
                        ))}
                      </select>
                    }
                  />
                  <div className="grade-summary compact-summary">
                    <div>
                      <span className="secondary">GPA · 4.0 制</span>
                      <strong>{analyzeGrades(semesterGrades).gpa?.toFixed(2) ?? '—'}</strong>
                    </div>
                    <div>
                      <span className="secondary">學分加權平均</span>
                      <strong>
                        {summary.average}
                        <small>分</small>
                      </strong>
                    </div>
                    <div>
                      <span className="secondary">修課學分</span>
                      <strong>{summary.credits}</strong>
                    </div>
                    <div>
                      <span className="secondary">已公布數值學分</span>
                      <strong>{analyzeGrades(semesterGrades).credits}</strong>
                    </div>
                  </div>
                </section>
                <section className="section-space">
                  <SectionHeading title="課程成績" meta={`${semesterGrades.length} 筆`} />
                  <div className="grade-table-wrap">
                    <table className="grade-table">
                      <colgroup>
                        <col />
                        <col className="credits-column" />
                        <col className="score-column" />
                        <col className="score-column" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th scope="col">課程</th>
                          <th scope="col">學分</th>
                          <th scope="col">暫存</th>
                          <th scope="col">成績</th>
                        </tr>
                      </thead>
                      <tbody>
                        {semesterGrades.map((row) => (
                          <tr key={row.code || row.title}>
                            <th scope="row">
                              {row.title}
                              <span className="secondary">{row.type}</span>
                            </th>
                            <td>{row.credits}</td>
                            <td className="temporary-grade">
                              {row.temporaryScore ?? row.temporaryScoreLabel ?? '—'}
                            </td>
                            <td
                              className={`grade-score${row.score === null ? ' grade-status' : ''}`}
                            >
                              {row.score ?? row.scoreLabel?.replace(/（\+）/g, '') ?? '未公布'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                <p className="footnote">
                  {demo
                    ? '示範成績 · 平均以本表學分加權計算，非正式成績單。'
                    : snapshot.gradesStatus === 'no_records_returned'
                      ? '教務查詢尚未回傳成績列，請至原系統確認。'
                      : snapshot.gradesStatus === 'unavailable'
                        ? '目前無法解析成績，請至原系統確認。'
                        : '暫存成績可能調整，不計入平均；平均僅計入已公布的數值成績。'}
                </p>
                <GradeAnalysis terms={gradeTerms} term={term} onTerm={setTerm} />
              </>
            ) : (
              <EmptyState title="尚未取得成績">
                {!authenticated ? (
                  <AuthRequired onLogin={onLogin} />
                ) : snapshot.gradesStatus === 'no_records_returned' ? (
                  '教務系統未回傳成績列，請至原系統確認。'
                ) : (
                  '同步完成後顯示成績。'
                )}
              </EmptyState>
            ))}

          {view === 'timetable' && (
            <>
              {!authenticated && !rawSnapshot.timetable && <AuthRequired onLogin={onLogin} />}
              <TimetableView
                snapshot={rawSnapshot}
                workspace={workspace}
                onEdit={(s) => {
                  setEditingSnapshot(s);
                  setDialog('courses');
                }}
                onSelect={setDetail}
                today={today}
                syncing={syncing}
              />
            </>
          )}

          {view === 'calendar' && (
            <>
              <CalendarView
                onAdd={() => {
                  setEditingEvent(undefined);
                  setDialog('new-event');
                }}
                workspace={workspace}
                onManageCalendars={() => setDialog('calendars')}
                snapshot={snapshot}
                events={events}
                today={today}
                date={selectedDate}
                onDate={chooseDay}
                onSelect={setDetail}
              />
            </>
          )}

          {view === 'system' && (
            <>
              <p className="secondary system-intro">NTOUer / 共用元件與視覺規範</p>
              <section>
                <SectionHeading title="配色" meta="COLOR" />
                <PalettePicker
                  theme={theme}
                  custom={custom}
                  onSelect={setTheme}
                  onSave={saveCustom}
                />
                <p className="secondary">
                  強調色用於按鈕、色塊與進度條；強調文字色維持對比，色塊上的文字另行配對。淺色與深色主題共用同一套元件。
                </p>
                <div className="token-swatches">
                  {[
                    'canvas',
                    'surface',
                    'text',
                    'muted',
                    'accent',
                    'accent-text',
                    'on-accent',
                    'line',
                  ].map((token) => (
                    <div key={token}>
                      <i style={{ background: `var(--${token})` }} />
                      <code>--{token}</code>
                    </div>
                  ))}
                </div>
              </section>
              <section className="section-space">
                <SectionHeading title="文字層級" meta="TYPE" />
                <div className="type-spec">
                  <div>
                    <span className="type-page">頁面標題</span>
                    <code>28 / 700</code>
                  </div>
                  <div>
                    <span className="type-section">區塊標題</span>
                    <code>22 / 700</code>
                  </div>
                  <div>
                    <span className="item-title">課程與活動標題</span>
                    <code>16 / 700</code>
                  </div>
                  <div>
                    <span>內文與操作標籤</span>
                    <code>14 / 400</code>
                  </div>
                  <div>
                    <span className="secondary">日期、地點與補充資訊</span>
                    <code>12 / 400</code>
                  </div>
                </div>
                <div className="type-display-example">
                  <strong>56</strong>
                  <span className="outline-type">DAYS</span>
                </div>
                <p className="secondary">
                  大數字是資訊強調；描邊只用於裝飾性單位，功能文字保持實心。
                </p>
              </section>
              <section className="section-space">
                <SectionHeading title="元件與狀態" meta="COMPONENTS" />
                <SystemExamples />
                <ControlStates onPreview={() => setNotice('按鈕狀態示例已回應')} />
                <div className="spec-buttons">
                  <button className="button button-primary" onClick={() => setNotice('操作已回應')}>
                    主要操作 <ArrowRight size={16} />
                  </button>
                  <button
                    className="button"
                    onClick={() =>
                      setDetail(
                        dailyItems[0] || {
                          id: 'sample',
                          title: '微積分',
                          date: today,
                          start: '09:10',
                          end: '10:00',
                          room: 'MAF201',
                          kind: '課程',
                          description: '設計系統的示範資料。',
                        },
                      )
                    }
                  >
                    查看詳情
                  </button>
                  <button className="button" disabled>
                    不可操作
                  </button>
                </div>
                <AgendaList
                  items={agenda(DEMO_TODAY, calendarEvents).slice(0, 1)}
                  onSelect={setDetail}
                />
                <EmptyState title="尚無行程">空白狀態保留清楚的下一步。</EmptyState>
              </section>
              <section className="section-space">
                <SectionHeading title="動態" meta="MOTION" />
                <MotionSpec />
                <p className="secondary">
                  色彩與間距使用共用 token；按鈕、標題、行程列與對話框跨頁共用。
                </p>
              </section>
            </>
          )}
        </main>
        <nav className="bottom-nav" data-active={view} aria-label="主要分頁">
          {navigation.map((n) => (
            <button
              key={n.id}
              className={`nav-tab ${view === n.id ? 'active' : ''}`}
              aria-current={view === n.id ? 'page' : undefined}
              onClick={() => go(n.id)}
            >
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
      </div>
      <div className={`toast ${notice ? 'visible' : ''}`} role="status">
        {notice && (
          <>
            <Check size={16} />
            {notice}
          </>
        )}
      </div>
      <ModalPresence>
        {dialog === 'settings' && (
          <Modal title="設定" onClose={() => setDialog(null)}>
            <p className="secondary">外觀與預覽</p>
            <button className="button full-width" onClick={() => setDialog('local-data')}>
              本機資料與匯入／匯出
            </button>
            <h3 className="modal-subheading">調色盤</h3>
            <PalettePicker theme={theme} custom={custom} onSelect={setTheme} onSave={saveCustom} />
            <h3 className="modal-subheading">{demo ? '示範日期' : '行程日期'}</h3>
            <label className="field">
              切換日期探索行程
              <input
                type="date"
                aria-label="示範日期"
                value={today}
                min="2026-01-01"
                max="2027-12-31"
                onChange={(e) => changeDemoDate(e.target.value)}
              />
            </label>
            <p className="secondary">
              {demo
                ? '目前為模擬模式，未連接教務系統。'
                : authenticated
                  ? '已登入教務系統。'
                  : '未登入；本機功能仍可使用。'}{' '}
              {snapshot.calendar?.status === 'available'
                ? '已套用校方上課週次與公告停課日；臨時異動請依通知。'
                : '課程依週次重複，尚未套用校曆。'}
            </p>
            <button className="button full-width" onClick={() => go('system')}>
              <Palette size={18} />
              查看設計系統
              <ArrowUpRight size={16} />
            </button>
            <ErrorNotice message={storageFailed ? '瀏覽器無法保存設定，本次操作仍可使用。' : ''} />
            <button
              className="button full-width"
              disabled={syncing}
              onClick={() => {
                if (authenticated) void onLogout();
                else {
                  setDialog(null);
                  onLogin();
                }
              }}
            >
              {syncing && operation === 'logout'
                ? '正在登出…'
                : authenticated
                  ? '登出'
                  : '登入教務帳號'}
            </button>
            {syncing && operation === 'logout' && <AsyncStatus operation="logout" />}
            <button
              className="button full-width danger-button"
              disabled={syncing}
              onClick={() => setConfirmDelete(true)}
            >
              刪除本機資料
            </button>
            <p className="footnote">
              外觀、倒數選擇及常用入口儲存於此瀏覽器；個人活動與課表自訂內容儲存在本機。
            </p>
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {confirmDelete && (
          <Modal
            title="刪除本機資料？"
            onClose={() => {
              if (!deleting) setConfirmDelete(false);
            }}
          >
            <p>
              將登出並刪除這個瀏覽器的所有課表、成績、活動、備註、設定及已儲存帳密。其他裝置不受影響。
            </p>
            <p className="secondary">這個操作無法復原，建議先匯出 JSON 備份。</p>
            <button
              className="button full-width danger-button"
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                try {
                  await onDeleteLocal();
                } catch (e) {
                  reportError(e);
                } finally {
                  setDeleting(false);
                }
              }}
            >
              {deleting ? '正在刪除…' : '確認刪除本機資料'}
            </button>
            {deleting && <progress aria-label="正在刪除本機資料" />}
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'shortcuts' && (
          <Modal title="自訂常用功能" onClose={() => setDialog(null)}>
            <p className="secondary">選擇最多 4 個入口，再調整顯示順序。</p>
            <div className="shortcut-choices">
              {shortcuts.map((s) => (
                <label key={s.id}>
                  <input
                    type="checkbox"
                    checked={draftShortcuts.includes(s.id)}
                    disabled={!draftShortcuts.includes(s.id) && draftShortcuts.length >= 4}
                    onChange={(e) =>
                      setDraftShortcuts((prev) =>
                        e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                      )
                    }
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <div className="reorder-list">
              {draftShortcuts.map((id, index) => (
                <div key={id}>
                  <span className="data-label">0{index + 1}</span>
                  <span>{shortcuts.find((s) => s.id === id)!.label}</span>
                  <button
                    className="icon-button"
                    aria-label={`上移${shortcuts.find((s) => s.id === id)!.label}`}
                    disabled={index === 0}
                    onClick={() => moveShortcut(index, -1)}
                  >
                    <ArrowUp size={18} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`下移${shortcuts.find((s) => s.id === id)!.label}`}
                    disabled={index === draftShortcuts.length - 1}
                    onClick={() => moveShortcut(index, 1)}
                  >
                    <ArrowDown size={18} />
                  </button>
                </div>
              ))}
            </div>
            <button
              className="button button-primary full-width"
              onClick={() => {
                setSelectedShortcuts(draftShortcuts);
                setDialog(null);
                setNotice('常用功能已更新');
              }}
            >
              儲存變更
            </button>
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'countdown' && (
          <Modal className="countdown-modal" title="管理倒數" onClose={() => setDialog(null)}>
            <div className="modal-scroll-content">
              <p className="secondary">
                勾選首頁要顯示的日期，並選一個主要倒數。其他項目依日期排列，過期後自動隱藏。
              </p>
              {upcoming.length ? (
                <div className="countdown-choices">
                  {upcoming.map((e) => (
                    <div className="countdown-choice" key={e.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={draftCountdowns.includes(e.id)}
                          onChange={(event) => {
                            const ids = event.target.checked
                              ? [...draftCountdowns, e.id]
                              : draftCountdowns.filter((id) => id !== e.id);
                            setDraftCountdowns(ids);
                            if (!ids.includes(draftPrimary)) setDraftPrimary(ids[0] || '');
                          }}
                        />
                        <span>
                          {e.title}
                          <small>
                            {e.date} · {daysUntil(today, e.date)} 天
                          </small>
                        </span>
                      </label>
                      <button
                        className="text-button"
                        disabled={!draftCountdowns.includes(e.id)}
                        aria-label={`設為主要倒數：${e.title}`}
                        aria-pressed={
                          (draftCountdowns.includes(draftPrimary)
                            ? draftPrimary
                            : draftCountdowns[0]) === e.id
                        }
                        onClick={() => setDraftPrimary(e.id)}
                      >
                        {(draftCountdowns.includes(draftPrimary)
                          ? draftPrimary
                          : draftCountdowns[0]) === e.id ? (
                          <>
                            <Check size={14} />
                            主要
                          </>
                        ) : (
                          '設為主要'
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="目前沒有未來活動">到行事曆新增活動後即可選取。</EmptyState>
              )}
            </div>
            <div className="modal-footer">
              <button
                className="button button-primary full-width"
                onClick={() => {
                  const ids = draftCountdowns.filter((id) => upcoming.some((e) => e.id === id));
                  setCountdownIds(ids);
                  setCountdownId(ids.includes(draftPrimary) ? draftPrimary : ids[0] || '');
                  setDialog(null);
                  setNotice('倒數已更新');
                }}
              >
                儲存倒數
              </button>
            </div>
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'new-event' && (
          <Modal title={editingEvent ? '編輯活動' : '新增活動'} onClose={() => setDialog(null)}>
            <EventEditor
              key={editingEvent?.id || 'new'}
              event={editingEvent}
              date={selectedDate}
              workspace={workspace}
              onChange={onWorkspaceChange}
              onDone={(date) => {
                if (date) chooseDay(date);
                setDialog(null);
              }}
            />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'calendars' && (
          <Modal title="管理日曆分類" onClose={() => setDialog(null)}>
            <CalendarManager
              workspace={workspace}
              onChange={onWorkspaceChange}
              onDone={() => setDialog(null)}
            />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'courses' && (
          <Modal title="新增課程" onClose={() => setDialog(null)}>
            <CourseManager
              snapshot={editingSnapshot}
              workspace={workspace}
              onChange={onWorkspaceChange}
              onDone={() => setDialog(null)}
            />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'local-data' && (
          <Modal title="本機資料" onClose={() => setDialog(null)}>
            <LocalDataTools workspace={workspace} onChange={onWorkspaceChange} />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {detail && (
          <Modal title={detail.title} onClose={() => setDetail(null)}>
            <span className="detail-kind">{detail.kind}</span>
            <dl className="detail-list">
              <div>
                <dt>{detail.academicTerm ? '學期' : '日期'}</dt>
                <dd>
                  {detail.academicTerm
                    ? `${detail.academicTerm} · 每週${'日一二三四五六'[parseDate(detail.date).getDay()]}`
                    : dateLabel(detail.startDate || detail.date)}
                  {detail.endDate && detail.endDate !== (detail.startDate || detail.date)
                    ? ` — ${dateLabel(detail.endDate)}`
                    : ''}
                </dd>
              </div>
              <div>
                <dt>時間</dt>
                <dd>{durationLabel(detail)}</dd>
              </div>
              <div>
                <dt>地點</dt>
                <dd>{detail.room}</dd>
              </div>
            </dl>
            <p className="secondary">
              {detail.kind === '課程' ? detail.description.split('\n')[0] : detail.description}
            </p>
            {detail.sourceUrl && (
              <p>
                <a href={detail.sourceUrl} target="_blank" rel="noreferrer">
                  查看校方公告
                </a>
              </p>
            )}
            {detail.kind === '課程' ? (
              <CourseDetailEditor
                key={`${detail.academicTerm || rawSnapshot.term.id}:${detail.code || detail.id}`}
                item={detail}
                term={detail.academicTerm || rawSnapshot.term.id}
                workspace={workspace}
                onChange={onWorkspaceChange}
                onDone={() => setDetail(null)}
              />
            ) : workspace.events.some((e) => e.id === detail.id) ? (
              <button
                className="button button-primary full-width"
                onClick={() => {
                  setEditingEvent(workspace.events.find((e) => e.id === detail.id));
                  setDetail(null);
                  setDialog('new-event');
                }}
              >
                編輯活動
              </button>
            ) : (
              <CalendarAssignment
                item={detail}
                workspace={workspace}
                onChange={onWorkspaceChange}
                onDone={() => setDetail(null)}
              />
            )}
            <>
              {!detail.academicTerm && (
                <button
                  className="button full-width"
                  onClick={() => {
                    chooseDay(detail.date);
                    go('calendar');
                  }}
                >
                  在行事曆查看 <ArrowUpRight size={16} />
                </button>
              )}
            </>
          </Modal>
        )}
      </ModalPresence>
    </>
  );
}
