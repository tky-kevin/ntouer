import { PageLoading } from './design-system/ResourceView';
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
import { emptyWorkspace, visibleSnapshot, type Workspace } from './platform/workspace-model';
import {
  credentialMode,
  loadCredentials,
  saveCredentials,
  forgetCredentials,
} from './platform/credentials';
import { localSnapshot } from './lib/sync';
import { runSync } from './lib/sync-run';
import { runLogin } from './lib/login-run';
import { LocalDataTools } from './LocalDataTools';
import { readWorkspaceRecord, recoveryJSON } from './platform/workspace-validation';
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
  const [recovery, setRecovery] = useState<{ owner: string; value: unknown }>();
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
    [pendingTimetableTerms, setPendingTimetableTerms] = useState<string[]>([]),
    [remember, setRemember] = useState(false),
    [saved, setSaved] = useState<'device' | 'local'>();
  const setAuth = (value: boolean) => {
    auth.current = value;
    setAuthenticated(value);
  };
  const deletingLocal = useRef(false);
  async function loadWorkspace(owner: string) {
    const value = await readLocal<unknown>(`workspace:${owner}`);
    if (value === undefined) return undefined;
    try {
      return readWorkspaceRecord(value, owner);
    } catch {
      setRecovery({ owner, value });
      throw Error('本機資料格式異常，原始資料已保留。請先匯出，再匯入修復後的備份。');
    }
  }
  async function persist(w: Workspace, publish = true) {
    if (deletingLocal.current) throw Error('正在刪除本機資料，請稍候。');
    const entries: [string, unknown][] = [[`workspace:${w.owner}`, w]];
    if (w.owner !== current.current.owner) entries.push(['active-owner', w.owner]);
    await writeLocalEntries(entries);
    // Imports reload after commit; publishing here can run old preference effects
    // against the imported workspace before the new document takes ownership.
    if (!publish) return;
    current.current = w;
    setWorkspace(w);
    const next = {
      ...(w.snapshot || localSnapshot()),
      sessionExpiresAt: auth.current ? latest.current.sessionExpiresAt : undefined,
    };
    latest.current = next;
    setData(next);
  }
  async function changeWorkspace(w: Workspace, publish = true) {
    if (running.current || unlocking.current) throw Error('請等目前操作完成後再保存本機資料。');
    running.current = true;
    generation.current++;
    try {
      if (publish && w.owner !== current.current.owner) setAuth(false);
      await persist(w, publish);
    } finally {
      running.current = false;
    }
  }
  async function adopt(owner: string, fromStorage = false) {
    const expected = generation.current;
    const w =
      owner === current.current.owner && !fromStorage
        ? current.current
        : (await loadWorkspace(owner)) || emptyWorkspace(owner);
    if (expected !== generation.current || deletingLocal.current) return false;
    if (!fromStorage) await writeLocalEntries([['active-owner', owner]]);
    if (expected !== generation.current || deletingLocal.current) return false;
    current.current = w;
    setWorkspace(w);
    const s = w.snapshot || localSnapshot();
    latest.current = s;
    setData(s);
    return true;
  }
  async function refresh(
    allowAuth = auth.current,
    initialErrors: unknown[] = [],
    recoverSaved = false,
  ) {
    if (running.current) return;
    running.current = true;
    const control = new AbortController();
    controller.current = control;
    const run = ++generation.current;
    setBusy(true);
    setOperation('snapshot');
    setProgress(0);
    try {
      const result = await runSync({
        api,
        owner: current.current.owner,
        authenticated: allowAuth,
        signal: control.signal,
        active: () => run === generation.current,
        view: () => view.current,
        read: () => ({ workspace: current.current, snapshot: latest.current }),
        publish: (w, snapshot) => {
          current.current = w;
          latest.current = snapshot;
          setWorkspace(w);
          setData(snapshot);
        },
        // Sync never changes the active account, including while a write is pending.
        save: (w) => writeLocalEntries([['workspace:' + w.owner, w]]),
        progress: (percent, pending, pendingTerms) => {
          setProgress(percent);
          setWaiting(pending);
          setPendingTimetableTerms(pendingTerms);
        },
      });
      if (run !== generation.current) return;
      if (result.expired || result.accountChanged) setAuth(false);
      const retrySaved = result.expired && recoverSaved && Boolean(saved);
      const errors = [
        ...initialErrors,
        ...result.errors.filter(
          (error) =>
            !(retrySaved && error instanceof ApiClientError && error.code === 'UNAUTHORIZED'),
        ),
      ];
      if (errors.length) report(errors);
      if (retrySaved) {
        running.current = false;
        await unlock(false);
      }
    } finally {
      if (run === generation.current) {
        running.current = false;
        setBusy(false);
        setWaiting([]);
        setPendingTimetableTerms([]);
      }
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
      } catch (error) {
        report(error);
        setReady(true);
        return;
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
        if (session.profileId && !(await adopt(session.profileId))) return;
        if (!active || discovery !== generation.current) return;
        setAuth(session.authenticated);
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
    const run = ++generation.current;
    running.current = true;
    setBusy(true);
    setOperation('login');
    try {
      await runLogin(
        { username, password, remember, fromSaved },
        {
          api,
          current: current.current,
          active: () => run === generation.current && !deletingLocal.current,
          loadWorkspace,
          activateWorkspace: (workspace) =>
            writeLocalEntries([
              [`workspace:${workspace.owner}`, workspace],
              ['active-owner', workspace.owner],
            ]),
          clearPendingLogout: completeLocalLogout,
          credentials: { save: saveCredentials, forget: forgetCredentials },
          publish: ({ workspace, sessionExpiresAt, credentialsChanged, saved }) => {
            writeView(VIEW_PREFIX + workspace.owner + ':view', view.current);
            current.current = workspace;
            setWorkspace(workspace);
            latest.current = { ...(workspace.snapshot || localSnapshot()), sessionExpiresAt };
            setData(latest.current);
            setAuth(true);
            if (credentialsChanged) setSaved(saved);
            setLogin(false);
          },
          synchronize: async (issues) => {
            // Transfer operation ownership to refresh; this login never requests another login.
            running.current = false;
            setBusy(false);
            await refresh(true, issues);
          },
        },
      );
    } catch (error) {
      report(error);
    } finally {
      if (run === generation.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    await signIn(String(f.get('username')).trim(), String(f.get('password')));
  }
  async function unlock(showForm = true) {
    if (running.current || unlocking.current) return;
    unlocking.current = true;
    generation.current++;
    if (showForm) setLogin(true);
    setBusy(true);
    setOperation('login');
    try {
      const c = await loadCredentials();
      if (c) {
        setSaved(await credentialMode());
        await signIn(c.username, c.password, true);
      } else {
        setSaved(undefined);
        if (!showForm) {
          unlocking.current = false;
          await refresh(false);
        }
      }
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
    if (running.current || unlocking.current) throw Error('請等目前操作完成後再刪除本機資料。');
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
  if (recovery)
    return (
      <main className="app-shell">
        <header className="app-header">
          <h1>恢復本機資料</h1>
        </header>
        <div className="page-content">
          <p>
            這份資料的格式無法讀取。原始資料仍保留在本機；可匯出供修復，或匯入先前的有效備份。匯出檔會排除登入憑證。
          </p>
          <LocalDataTools
            workspace={emptyWorkspace(recovery.owner)}
            exportJSON={() => recoveryJSON(recovery.value)}
            onImport={(w) => changeWorkspace(w, false)}
          />
        </div>
      </main>
    );
  return (
    <>
      {!ready && <PageLoading message="讀取本機資料…" label="讀取本機資料" />}
      {ready && (
        <PageStateScope key={workspace.owner} owner={workspace.owner}>
          <App
            snapshot={visibleSnapshot(workspace, data)}
            rawSnapshot={data}
            workspace={workspace}
            onWorkspaceChange={changeWorkspace}
            onImportWorkspace={(workspace) => changeWorkspace(workspace, false)}
            onLogout={signOut}
            onDeleteLocal={deleteLocal}
            onRefresh={() => {
              if (running.current || unlocking.current) return;
              if (!auth.current && saved) void unlock(false);
              else void refresh(auth.current, [], true);
            }}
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
            pendingTimetableTerms={pendingTimetableTerms}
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
