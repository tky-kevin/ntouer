import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  Home,
  LayoutGrid,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import type { AcademicSnapshot, CampusEvent, SyncSection } from '../packages/contracts';
import { EventEditor } from './EventEditor';
import { CalendarManager } from './CalendarManager';
import { CourseManager } from './CourseManager';
import { LocalDataTools } from './LocalDataTools';
import { CalendarView } from './CalendarView';
import { TimetableView } from './TimetableView';
import { HomeView } from './HomeView';
import { GradesView } from './GradesView';
import { SystemView } from './SystemView';
import { SettingsDialog } from './SettingsDialog';
import { SemesterNotice } from './SemesterNotice';
import { ShortcutEditor } from './ShortcutEditor';
import { CountdownEditor } from './CountdownEditor';
import { AgendaDetail } from './AgendaDetail';
import { platform } from './platform';
import type { Workspace } from './platform/workspace-model';
import { usePreferences } from './lib/use-preferences';
import { useTheme } from './design-system/use-theme';
import type { CustomPalette } from './design-system/palette';
import { usePageState, usePageScroll, validDate, useRelativeDate } from './lib/page-state';
import { useCurrentDate } from './lib/use-current-date';
import { sectionForView } from './lib/sync';
import type { AgendaItem } from './lib/model';
import { ErrorNotice } from './design-system/Errors';
import type { Operation } from './design-system/AsyncStatus';
import { AuthRequired, Modal, ModalPresence } from './design-system/components';

type View = 'home' | 'grades' | 'timetable' | 'calendar' | 'system';
const navigation = [
  { id: 'home', label: '首頁', icon: Home },
  { id: 'grades', label: '成績', icon: BookOpen },
  { id: 'timetable', label: '課表', icon: LayoutGrid },
  { id: 'calendar', label: '行事曆', icon: CalendarDays },
] as const;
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
  onImportWorkspace,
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
  onImportWorkspace: (workspace: Workspace) => Promise<void>;
  snapshot: AcademicSnapshot;
  onLogout: () => Promise<void>;
  onRefresh: () => void;
  syncing: boolean;
  syncError: string;
  operation?: Operation;
  authenticated?: boolean;
}) {
  const { calendarEvents, referenceDate: DEMO_TODAY } = snapshot;
  const demo = snapshot.source === 'demo';
  const actualToday = useCurrentDate();
  const [demoDate, setDemoDate] = usePageState('demo.date', DEMO_TODAY, validDate);
  const today = demo ? demoDate : actualToday;
  const {
    preferences,
    storageFailed,
    setTheme,
    saveCustom: persistCustom,
    saveShortcuts,
    saveCountdowns,
  } = usePreferences(platform.preferences, calendarEvents, today);
  const { theme, custom } = preferences;
  useTheme(theme, custom);
  function saveCustom(palette: CustomPalette) {
    persistCustom(palette);
    setNotice('已套用自訂配色');
  }
  const [view, setView] = usePageState<View>('view', 'home', (v) =>
    ['home', 'grades', 'timetable', 'calendar', 'system'].includes(String(v)),
  );
  const events = calendarEvents;
  const [selectedDate, setSelectedDate] = useRelativeDate('calendar.date', today);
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
  const upcoming = events
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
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
  function changeDemoDate(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2026-01-01' || day > '2027-12-31') return;
    if (!demo) return;
    setDemoDate(day);
    chooseDay(day);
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
          {!initializing && view !== 'system' && (
            <SemesterNotice
              snapshot={rawSnapshot}
              today={today}
              syncing={syncing}
              onRefresh={onRefresh}
            />
          )}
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
            <HomeView
              snapshot={snapshot}
              today={today}
              preferences={preferences}
              onCountdowns={() => setDialog('countdown')}
              onShortcuts={() => setDialog('shortcuts')}
              onShortcut={(id) => (id === 'settings' ? setDialog('settings') : go(id))}
              onDay={(date) => {
                chooseDay(date);
                go('calendar');
              }}
              onSelect={setDetail}
            />
          )}
          {view === 'grades' && (
            <GradesView snapshot={snapshot} authenticated={authenticated} onLogin={onLogin} />
          )}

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
            <SystemView
              snapshot={snapshot}
              today={today}
              theme={theme}
              custom={custom}
              onTheme={setTheme}
              onCustom={saveCustom}
              onNotice={setNotice}
              onSelect={setDetail}
            />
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
      <SettingsDialog
        open={dialog === 'settings'}
        onClose={() => setDialog(null)}
        theme={theme}
        custom={custom}
        onTheme={setTheme}
        onCustom={saveCustom}
        demo={demo}
        today={today}
        onDate={changeDemoDate}
        authenticated={authenticated}
        calendarAvailable={snapshot.calendar?.status === 'available'}
        storageFailed={storageFailed}
        syncing={syncing}
        operation={operation}
        onLogout={onLogout}
        onDeleteLocal={onDeleteLocal}
        onLogin={() => {
          setDialog(null);
          onLogin();
        }}
        onLocalData={() => setDialog('local-data')}
        onSystem={() => go('system')}
      />
      <ModalPresence>
        {dialog === 'shortcuts' && (
          <Modal title="自訂常用功能" onClose={() => setDialog(null)}>
            <ShortcutEditor
              selected={preferences.shortcuts}
              onSave={(value) => {
                saveShortcuts(value);
                setDialog(null);
                setNotice('常用功能已更新');
              }}
            />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {dialog === 'countdown' && (
          <Modal className="countdown-modal" title="管理倒數" onClose={() => setDialog(null)}>
            <CountdownEditor
              upcoming={upcoming}
              today={today}
              selected={preferences.countdowns}
              primary={preferences.primary}
              onSave={(value) => {
                saveCountdowns(value);
                setDialog(null);
                setNotice('倒數已更新');
              }}
            />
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
            <LocalDataTools workspace={workspace} onImport={onImportWorkspace} />
          </Modal>
        )}
      </ModalPresence>
      <ModalPresence>
        {detail && (
          <Modal title={detail.title} onClose={() => setDetail(null)}>
            <AgendaDetail
              detail={detail}
              currentTerm={rawSnapshot.term.id}
              workspace={workspace}
              onChange={onWorkspaceChange}
              onClose={() => setDetail(null)}
              onEditEvent={(event) => {
                setEditingEvent(event);
                setDetail(null);
                setDialog('new-event');
              }}
              onDay={(date) => {
                chooseDay(date);
                go('calendar');
              }}
            />
          </Modal>
        )}
      </ModalPresence>
    </>
  );
}
