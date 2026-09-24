import { ActionToast } from './design-system/Feedback';
import { PageLoading } from './design-system/ResourceView';
import { hasTimetableContent } from './lib/resource-state';
import { restoreEvent, type DeletedEvent } from './lib/event-undo';
import { useEffect, useState } from 'react';
import { RefreshCw, Settings2 } from 'lucide-react';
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
import type { AgendaItem } from './lib/model';
import { ErrorNotice, useErrorDialog } from './design-system/Errors';
import type { Operation } from './design-system/AsyncStatus';
import { Modal, ModalPresence } from './design-system/components';
import { Navigation, navigation } from './design-system/Navigation';
import { SlantBadge } from './design-system/Surfaces';

type View = 'home' | 'grades' | 'timetable' | 'calendar' | 'system';
export function App({
  onDeleteLocal,
  onLogin,
  onViewChange,
  syncProgress = 0,
  pendingSections = [],
  pendingTimetableTerms = [],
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
  pendingTimetableTerms?: string[];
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
    showNotice('已套用自訂配色');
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
  const [deletedEvent, setDeletedEvent] = useState<DeletedEvent | null>(null);
  function showNotice(message: string) {
    setDeletedEvent(null);
    setNotice(message);
  }
  const [undoBusy, setUndoBusy] = useState(false);
  const report = useErrorDialog();
  async function undoDelete() {
    if (!deletedEvent || undoBusy) return;
    setUndoBusy(true);
    try {
      await onWorkspaceChange(restoreEvent(workspace, deletedEvent));
      setDeletedEvent(null);
      showNotice('活動已復原');
    } catch (error) {
      report(error);
    } finally {
      setUndoBusy(false);
    }
  }
  const upcoming = events
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  useEffect(() => {
    if (!notice || deletedEvent) return;
    const id = window.setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(id);
  }, [notice, deletedEvent]);
  const captureScroll = usePageScroll(view, true);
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
  function openCourseEditor(snapshot: AcademicSnapshot) {
    setEditingSnapshot(snapshot);
    setDialog('courses');
  }
  function changeDemoDate(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '2026-01-01' || day > '2027-12-31') return;
    if (!demo) return;
    setDemoDate(day);
    chooseDay(day);
  }
  const loadingHome =
    pendingSections.includes('courses') &&
    !hasTimetableContent(rawSnapshot, workspace, rawSnapshot.term.id) &&
    !events.length;
  const loadingCalendar =
    pendingSections.includes('calendar') && !snapshot.calendar && !events.length;
  const pageTitle =
    view === 'home'
      ? '首頁'
      : view === 'system'
        ? '設計系統'
        : navigation.find((n) => n.id === view)!.label;
  return (
    <>
      <a href="#main" className="skip-link">
        跳至內容
      </a>
      <div className="app-shell">
        <main
          id="main"
          key={view}
          className={`page-content view-${view}`}
          aria-labelledby="page-title"
          tabIndex={-1}
        >
          <h1 id="page-title" className={view === 'system' ? 'system-title' : 'sr-only'}>
            {pageTitle}
          </h1>
          {(demo || import.meta.env.MODE === 'staging') && (
            <div className="environment-labels">
              {import.meta.env.MODE === 'staging' && <SlantBadge>測試版</SlantBadge>}
              {demo && <SlantBadge>模擬資料</SlantBadge>}
            </div>
          )}
          <ErrorNotice message={syncError} />
          {view !== 'system' && (
            <SemesterNotice
              snapshot={rawSnapshot}
              today={today}
              syncing={syncing}
              onRefresh={onRefresh}
            />
          )}
          {view === 'home' &&
            (loadingHome ? (
              <PageLoading message="正在取得課表…" />
            ) : (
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
            ))}
          {view === 'grades' && (
            <GradesView
              snapshot={snapshot}
              authenticated={authenticated}
              onLogin={onLogin}
              pending={pendingSections.includes('grades')}
            />
          )}

          {view === 'timetable' && (
            <TimetableView
              snapshot={rawSnapshot}
              workspace={workspace}
              onEdit={openCourseEditor}
              onSelect={setDetail}
              today={today}
              authenticated={authenticated}
              onLogin={onLogin}
              pending={pendingSections.includes('courses')}
              pendingTerms={pendingTimetableTerms}
            />
          )}

          {view === 'calendar' &&
            (loadingCalendar ? (
              <PageLoading message="正在取得校曆…" />
            ) : (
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
            ))}
          {view === 'system' && (
            <SystemView
              snapshot={snapshot}
              today={today}
              theme={theme}
              custom={custom}
              onTheme={setTheme}
              onCustom={saveCustom}
              onNotice={showNotice}
              onSelect={setDetail}
            />
          )}
        </main>
        <Navigation
          value={view}
          onChange={go}
          actionActive={dialog === 'settings'}
          action={
            <button
              className={`nav-tab nav-settings ${dialog === 'settings' ? 'active' : ''}`}
              aria-label="開啟設定"
              aria-haspopup="dialog"
              aria-expanded={dialog === 'settings'}
              aria-busy={syncing}
              onClick={() => setDialog('settings')}
            >
              {syncing ? (
                <RefreshCw className="loading-spinner" size={20} />
              ) : (
                <Settings2 size={21} />
              )}
              {syncing && operation === 'snapshot' && (
                <span className="sync-percent" aria-label={`同步完成 ${syncProgress}%`}>
                  {syncProgress}%
                </span>
              )}
            </button>
          }
        />
      </div>
      <ActionToast
        message={notice}
        onDismiss={() => {
          showNotice('');
          setDeletedEvent(null);
        }}
        action={
          deletedEvent
            ? {
                label: undoBusy ? '復原中…' : '復原',
                onClick: () => void undoDelete(),
                disabled: undoBusy || syncing,
              }
            : undefined
        }
      />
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
        storageFailed={storageFailed}
        syncing={syncing}
        operation={operation}
        onRefresh={() => {
          setDialog(null);
          onRefresh();
        }}
        onLogout={onLogout}
        onDeleteLocal={onDeleteLocal}
        onLogin={() => {
          setDialog(null);
          onLogin();
        }}
        onLocalData={() => setDialog('local-data')}
        onAddCourse={() => openCourseEditor(rawSnapshot)}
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
                showNotice('常用功能已更新');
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
                showNotice('倒數已更新');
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
              onRemoved={(event) => {
                setDeletedEvent(event);
                setNotice('活動已刪除');
              }}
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
