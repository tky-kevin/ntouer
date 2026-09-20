import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createApiClient, ApiClientError } from '../packages/api-client';
import type { AcademicSnapshot, SyncSection } from '../packages/contracts';
import { writeView, VIEW_PREFIX } from './platform/view-state';
import { PageStateScope } from './lib/page-state';
import { App } from './App';
import { Modal, ModalPresence } from './design-system/components';
import { ErrorDialogs, useErrorDialog } from './design-system/Errors';
import { AsyncStatus, type Operation } from './design-system/AsyncStatus';
import {
  readLocal,
  writeLocalEntries,
  clearLocalData,
  pendingLocalLogout,
  completeLocalLogout,
} from './platform/local-db';
import {
  emptyWorkspace,
  visibleSnapshot,
  withSnapshot,
  cleanSnapshot,
  type Workspace,
} from './platform/workspace-model';
import {
  credentialMode,
  loadCredentials,
  saveCredentials,
  forgetCredentials,
} from './platform/credentials';
import { localSnapshot, mergePart, sectionForView, historicalTerms } from './lib/sync';
const api = createApiClient(import.meta.env.VITE_API_BASE_URL || '');
export function Bootstrap() {
  return (
    <ErrorDialogs>
      <WorkspaceApp />
    </ErrorDialogs>
  );
}
function WorkspaceApp() {
  const report = useErrorDialog();
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace()),
    [ready, setReady] = useState(false),
    [data, setData] = useState<AcademicSnapshot>(localSnapshot);
  const current = useRef(workspace),
    latest = useRef(data);
  current.current = workspace;
  latest.current = data;
  const [login, setLogin] = useState(false),
    [busy, setBusy] = useState(false),
    [operation, setOperation] = useState<Operation>('snapshot'),
    [authenticated, setAuthenticated] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const auth = useRef(false),
    running = useRef(false),
    unlocking = useRef(false),
    view = useRef('home'),
    generation = useRef(0);
  const [progress, setProgress] = useState(0),
    [waiting, setWaiting] = useState<SyncSection[]>([]),
    [remember, setRemember] = useState(false),
    [saved, setSaved] = useState<'device' | 'local'>();
  const setAuth = (value: boolean) => {
    auth.current = value;
    setAuthenticated(value);
  };
  const deletingLocal = useRef(false);
  async function persist(w: Workspace) {
    if (deletingLocal.current) throw Error('正在刪除本機資料，請稍候。');
    await writeLocalEntries([
      [`workspace:${w.owner}`, w],
      ['active-owner', w.owner],
    ]);
    current.current = w;
    setWorkspace(w);
    if (w.snapshot) {
      const next = {
        ...w.snapshot,
        sessionExpiresAt: auth.current ? latest.current.sessionExpiresAt : undefined,
      };
      latest.current = next;
      setData(next);
    }
  }
  async function adopt(owner: string, fromStorage = false) {
    const w =
      owner === current.current.owner && !fromStorage
        ? current.current
        : (await readLocal<Workspace>(`workspace:${owner}`)) || emptyWorkspace(owner);
    current.current = w;
    setWorkspace(w);
    const s = w.snapshot || localSnapshot();
    latest.current = s;
    setData(s);
  }
  async function refresh(
    allowAuth = auth.current,
    recoverLogin = false,
    initialErrors: unknown[] = [],
  ) {
    if (running.current) return;
    running.current = true;
    const control = new AbortController();
    controller.current = control;
    const run = ++generation.current;
    setBusy(true);
    setOperation('snapshot');
    setProgress(0);
    const pending: SyncSection[] = allowAuth ? ['courses', 'grades', 'calendar'] : ['calendar'];
    setWaiting([...pending]);
    const errors: unknown[] = [...initialErrors];
    let expired = false,
      stopped = false;
    let total = pending.length,
      complete = 0;
    try {
      while (pending.length && run === generation.current) {
        const preferred = sectionForView(view.current);
        const index = pending.includes(preferred) ? pending.indexOf(preferred) : 0;
        const section = pending[index];
        try {
          const part =
            section === 'calendar'
              ? await api.getCalendar(latest.current.term.id, control.signal)
              : await api.getPart(section, control.signal);
          if (run !== generation.current) return;
          if (part.profileId && part.profileId !== current.current.owner)
            await adopt(part.profileId);
          if (
            section === 'courses' &&
            part.term?.id !== latest.current.term.id &&
            !pending.includes('calendar')
          ) {
            pending.push('calendar');
            total++;
          }
          const next = mergePart(latest.current, part);
          latest.current = next;
          setData(next);
          const w =
            section === 'courses'
              ? withSnapshot(current.current, next)
              : { ...current.current, snapshot: cleanSnapshot(next) };
          current.current = w;
          setWorkspace(w);
          try {
            await persist(w);
          } catch {
            errors.push('已取得資料，但無法保存於本機。請確認可用儲存空間後重試。');
          }
          complete++;
          setProgress(Math.round((complete / total) * (allowAuth ? 60 : 100)));
        } catch (e) {
          if (run !== generation.current) return;
          if (e instanceof ApiClientError && e.code === 'UNAUTHORIZED') {
            setAuth(false);
            expired = true;
            stopped = true;
            if (!recoverLogin) errors.push(e);
            break;
          }
          errors.push(e);
          // A shared limit/lock is not a section error: stop, never fan out or auto-retry.
          if (e instanceof ApiClientError && (e.code === 'RATE_LIMITED' || e.status === 429)) {
            stopped = true;
            break;
          }
        }
        const at = pending.indexOf(section);
        if (at >= 0) pending.splice(at, 1);
        setWaiting([...pending]);
      }
      // School queries mutate shared session view state: fetch semesters sequentially.
      // The main sections are already usable; only the header remains busy now.
      if (allowAuth && !stopped && run === generation.current) {
        const terms = historicalTerms(
          latest.current,
          Object.keys(current.current.timetables || {}),
        );
        for (const [index, term] of terms.entries()) {
          try {
            const table = await api.getTimetable(term, control.signal);
            if (run !== generation.current) return;
            if (table.term.id !== term) throw Error('課表學期不符，未保存資料');
            await persist({
              ...current.current,
              timetables: { ...current.current.timetables, [term]: table },
            });
          } catch (e) {
            if (run !== generation.current) return;
            if (e instanceof ApiClientError && e.code === 'UNAUTHORIZED') {
              setAuth(false);
              expired = true;
              stopped = true;
              if (!recoverLogin) errors.push(e);
              break;
            }
            errors.push(e);
            if (e instanceof ApiClientError && (e.code === 'RATE_LIMITED' || e.status === 429)) {
              stopped = true;
              break;
            }
          }
          setProgress(60 + Math.round(((index + 1) / terms.length) * 40));
        }
        if (!stopped) setProgress(100);
      }
    } finally {
      if (run === generation.current) {
        running.current = false;
        setBusy(false);
        setWaiting([]);
      }
    }
    if (run === generation.current) {
      if (errors.length) report(errors);
      if (expired && recoverLogin) void requestLogin();
    }
  }
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const owner = (await readLocal<string>('active-owner')) || 'local';
        if (!active) return;
        await adopt(owner, true);
        setSaved(await credentialMode());
      } catch {
        report('無法讀取本機資料。');
      }
      if (!active) return;
      setReady(true);
      if (pendingLocalLogout()) {
        try {
          await api.logout();
          completeLocalLogout();
        } catch {
          report('本機資料已刪除。連線恢復後會完成登出，目前可使用本機功能。');
        }
        return;
      }
      const discovery = generation.current;
      try {
        const session = await api.session();
        if (!active || discovery !== generation.current) return;
        setAuth(session.authenticated);
        if (session.profileId) await adopt(session.profileId);
        if (session.sessionExpiresAt) {
          latest.current = {
            ...latest.current,
            sessionExpiresAt: session.sessionExpiresAt,
          };
          setData(latest.current);
        }
      } catch (e) {
        if (active && discovery === generation.current) report(e);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!authenticated || !data.sessionExpiresAt) return;
    const timer = setTimeout(
      () => setAuth(false),
      Math.max(0, Date.parse(data.sessionExpiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [authenticated, data.sessionExpiresAt]);
  async function signIn(username: string, password: string, fromSaved = false) {
    if (running.current || (unlocking.current && !fromSaved)) return;
    generation.current++;
    running.current = true;
    setBusy(true);
    setOperation('login');
    const issues: unknown[] = [];
    try {
      await api.login(username, password);
      completeLocalLogout();
      const session = await api.session();
      if (!session.authenticated || !session.profileId) throw Error('登入狀態無法確認，請重試');
      const guest = current.current.owner === 'local' ? current.current : undefined;
      writeView(VIEW_PREFIX + session.profileId + ':view', view.current);
      await adopt(session.profileId);
      if (guest) {
        const w = current.current;
        await persist({
          ...w,
          events: [
            ...w.events,
            ...guest.events.filter((e) => !w.events.some((x) => x.id === e.id)),
          ],
          courses: [
            ...w.courses,
            ...guest.courses.filter((c) => !w.courses.some((x) => x.id === c.id)),
          ],
          edits: { ...guest.edits, ...w.edits },
          calendarCategories: [
            ...new Map(
              [...(guest.calendarCategories || []), ...(w.calendarCategories || [])].map((c) => [
                c.id,
                c,
              ]),
            ).values(),
          ],
          eventCalendarIds: { ...guest.eventCalendarIds, ...w.eventCalendarIds },
        });
      }
      setAuth(true);
      latest.current = {
        ...latest.current,
        sessionExpiresAt: session.sessionExpiresAt,
      };
      setData(latest.current);
      if (!fromSaved) {
        try {
          if (remember) setSaved(await saveCredentials(username, password));
          else {
            await forgetCredentials();
            setSaved(undefined);
          }
        } catch (e) {
          issues.push(e);
        }
      }
      setLogin(false);
      running.current = false;
      setBusy(false);
      await refresh(true, false, issues);
    } catch (e) {
      report([...issues, e]);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    await signIn(String(f.get('username')).trim(), String(f.get('password')));
  }
  async function unlock() {
    if (running.current || unlocking.current) return;
    unlocking.current = true;
    generation.current++;
    setLogin(true);
    setBusy(true);
    setOperation('login');
    try {
      const c = await loadCredentials();
      if (c) {
        setSaved(await credentialMode());
        await signIn(c.username, c.password, true);
      } else setSaved(undefined);
    } catch (e) {
      report(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? new ApiClientError(
              'DEVICE_UNLOCK_CANCELLED',
              '裝置驗證未完成。請重試，或輸入學號與密碼登入。',
            )
          : e,
      );
    } finally {
      unlocking.current = false;
      setBusy(false);
    }
  }
  async function signOut() {
    if (running.current) return;
    generation.current++;
    running.current = true;
    setBusy(true);
    setOperation('logout');
    try {
      await api.logout();
      setAuth(false);
    } catch (e) {
      report(e);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function deleteLocal() {
    if (running.current) throw Error('請等目前操作完成後再刪除本機資料。');
    deletingLocal.current = true;
    generation.current++;
    controller.current?.abort();
    try {
      await clearLocalData();
      setAuth(false);
      try {
        await api.logout();
        completeLocalLogout();
      } catch {
        /* Retry revocation on next launch without restoring the account. */
      }
      location.reload();
    } catch (error) {
      deletingLocal.current = false;
      throw error;
    }
  }
  function requestLogin() {
    if (running.current || unlocking.current) return;
    // This only runs after a user action, never during page initialization.
    void unlock();
  }
  return (
    <>
      {!ready && (
        <div className="primary-loading" role="status">
          <p>讀取本機資料…</p>
          <progress aria-label="讀取本機資料" />
        </div>
      )}
      {ready && (
        <PageStateScope key={workspace.owner} owner={workspace.owner}>
          <App
            snapshot={visibleSnapshot(workspace, data)}
            rawSnapshot={data}
            workspace={workspace}
            onWorkspaceChange={persist}
            onLogout={signOut}
            onDeleteLocal={deleteLocal}
            onRefresh={() => (auth.current ? void refresh(true, true) : requestLogin())}
            syncing={busy}
            syncError=""
            operation={operation}
            authenticated={authenticated}
            onLogin={requestLogin}
            onViewChange={(v) => {
              view.current = v;
            }}
            syncProgress={progress}
            pendingSections={waiting}
            initializing={!ready}
          />
        </PageStateScope>
      )}
      <ModalPresence>
        {login && (
          <Modal title="登入教務帳號" onClose={() => setLogin(false)}>
            <form className="event-form" onSubmit={submit}>
              <label className="field">
                學號
                <input
                  name="username"
                  autoComplete="username"
                  required
                  disabled={busy && operation === 'login'}
                />
              </label>
              <label className="field">
                密碼
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={busy && operation === 'login'}
                />
              </label>
              <label className="remember-credentials">
                <input
                  type="checkbox"
                  checked={remember}
                  disabled={busy && operation === 'login'}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                將帳密儲存在這部裝置
              </label>
              <p className="secondary">
                帳密只儲存在這部裝置，可隨時移除。登入後，其他裝置需重新登入；各裝置的本機資料會保留。
              </p>
              <button className="button button-primary" disabled={busy && operation === 'login'}>
                登入
              </button>
            </form>
            {saved && (
              <button
                className="button"
                disabled={busy && operation === 'login'}
                onClick={() => void unlock()}
              >
                {saved === 'device' ? '使用裝置驗證登入' : '使用已儲存帳密登入'}
              </button>
            )}
            {busy && operation === 'login' && <AsyncStatus operation="login" />}
            <button className="text-button" onClick={() => setLogin(false)}>
              繼續使用本機功能
            </button>
          </Modal>
        )}
      </ModalPresence>
    </>
  );
}
