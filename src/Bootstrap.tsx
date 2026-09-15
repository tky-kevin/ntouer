import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, createApiClient } from '../packages/api-client/index';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { App } from './App';
import { AsyncStatus, type Operation } from './design-system/AsyncStatus';
import { readLocal, writeLocalEntries } from './platform/local-db';
import {
  cleanSnapshot, withSnapshot,
  emptyWorkspace,
  visibleSnapshot,
  type Workspace,
} from './platform/workspace-model';
import {
  credentialMode,
  loadCredentials,
  saveCredentials,
  forgetCredentials,
} from './platform/credentials';
const api = createApiClient(import.meta.env.VITE_API_BASE_URL || '');
const describe = (e: unknown) =>
  e instanceof ApiClientError
    ? `${e.message}${e.requestId ? `（查詢編號：${e.requestId}）` : ''}`
    : e instanceof Error
      ? e.message
      : '請確認網路連線後重試';
export function Bootstrap() {
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace()),
    [ready, setReady] = useState(false),
    [data, setData] = useState<AcademicSnapshot>();
  const current = useRef(workspace);
  current.current = workspace;
  const [login, setLogin] = useState(false),
    [busy, setBusy] = useState(false),
    [operation, setOperation] = useState<Operation>('snapshot'),
    [authenticated, setAuthenticated] = useState(false);
  const [message, setMessage] = useState(''),
    [remember, setRemember] = useState(false),
    [saved, setSaved] = useState<'device' | 'local'>();
  const generation = useRef(0);
  async function persist(w: Workspace) {
    await writeLocalEntries([
      [`workspace:${w.owner}`, w],
      ['active-owner', w.owner],
    ]);
    current.current = w;
    setWorkspace(w);
  }
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const owner = (await readLocal<string>('active-owner')) || 'local';
        const w =
          (await readLocal<Workspace>(`workspace:${owner}`)) ||
          emptyWorkspace(owner);
        if (active) {
          current.current = w;
          setWorkspace(w);
          setData(w.snapshot);
          setSaved(await credentialMode());
        }
      } catch {
        if (active) setMessage('無法讀取本機資料，請確認瀏覽器儲存權限。');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function refresh() {
    const run = ++generation.current;
    setBusy(true);
    setOperation('snapshot');
    setMessage('');
    try {
      const result = await api.getSnapshot();
      if (run !== generation.current) return;
      const owner = result.profileId || current.current.owner;
      const target =
        owner === current.current.owner
          ? current.current
          : (await readLocal<Workspace>(`workspace:${owner}`)) ||
            emptyWorkspace(owner);
      if (run !== generation.current) return;
      setData(result);
      setAuthenticated(true);
      setLogin(false);
      const next = withSnapshot(target,result);
      current.current = next;
      setWorkspace(next);
      try {
        await persist(next);
      } catch {
        setMessage('已取得資料，但無法寫入本機；請匯出備份。');
      }
    } catch (e) {
      if (run !== generation.current) return;
      if (e instanceof ApiClientError && e.code === 'UNAUTHORIZED') {
        setAuthenticated(false);
        if (!current.current.snapshot) setLogin(true);
        setMessage(
          current.current.snapshot
            ? '目前顯示本機資料；重新登入後可更新。'
            : '',
        );
      } else setMessage(describe(e));
    } finally {
      if (run === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (ready) void refresh();
  }, [ready]);
  useEffect(() => {
    if (!data?.sessionExpiresAt) return;
    const timer = setTimeout(
      () => {
        setAuthenticated(false);
        setMessage('登入已過期，本機資料仍可檢視。');
      },
      Math.max(0, Date.parse(data.sessionExpiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [data?.sessionExpiresAt]);
  async function signIn(username: string, password: string, fromSaved = false) {
    if (busy) return;
    setBusy(true);
    setOperation('login');
    setMessage('');
    try {
      await api.login(username, password);
      const owner = btoa(
        String.fromCharCode(
          ...new Uint8Array(
            await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(username.toUpperCase()),
            ),
          ),
        ),
      );
      const w =
        owner === current.current.owner
          ? current.current
          : (await readLocal<Workspace>(`workspace:${owner}`)) ||
            emptyWorkspace(owner);
      current.current = w;
      setWorkspace(w);
      setData(undefined);
      setAuthenticated(true);
      let saveWarning = '';
      if (!fromSaved && remember) {
        try {
          setSaved(await saveCredentials(username, password));
        } catch (e) {
          saveWarning = describe(e);
        }
      } else if (!fromSaved) {
        try {
          await forgetCredentials();
          setSaved(undefined);
        } catch {
          saveWarning = '登入成功，但無法移除先前保存的帳密；請至設定重試。';
        }
      }
      setLogin(false);
      setBusy(false);
      await refresh();
      if (saveWarning) setMessage(saveWarning);
    } catch (e) {
      setMessage(describe(e));
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    await signIn(
      String(values.get('username')).trim(),
      String(values.get('password')),
    );
  }
  async function unlock() {
    if (busy) return;
    setBusy(true);
    setOperation('login');
    setMessage('');
    try {
      const credentials = await loadCredentials();
      setBusy(false);
      if (credentials) {
        setRemember(true);
        await signIn(credentials.username, credentials.password, true);
      }
    } catch (e) {
      setMessage(describe(e));
      setBusy(false);
    }
  }
  async function signOut() {
    if (busy) return;
    ++generation.current;
    setBusy(true);
    setOperation('logout');
    try {
      await api.logout();
      setAuthenticated(false);
      setLogin(true);
      setSaved(await credentialMode());
      setMessage('已登出；本機資料與自訂內容保留。');
    } catch (e) {
      setMessage(describe(e));
    } finally {
      setBusy(false);
    }
  }
  if (!ready)
    return (
      <main className="page-content">
        <AsyncStatus operation="snapshot" />
      </main>
    );
  if (data && !login)
    return (
      <App
        snapshot={visibleSnapshot(workspace, data)}
        rawSnapshot={data}
        workspace={workspace}
        onWorkspaceChange={persist}
        loadTimetable={api.getTimetable}
        onLogout={signOut}
        onRefresh={() => (authenticated ? void refresh() : setLogin(true))}
        syncing={busy}
        syncError={message}
        operation={operation}
        authenticated={authenticated}
      />
    );
  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>海大人</h1>
      </header>
      <main className="page-content">
        <section className="login-panel">
          <h2>登入教務系統</h2>
          <form className="event-form" onSubmit={submit}>
            <label className="field">
              學號
              <input
                name="username"
                autoComplete="username"
                required
                disabled={busy}
              />
            </label>
            <label className="field">
              密碼
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                disabled={busy}
              />
            </label>
            <label className="remember-credentials">
              <input
                type="checkbox"
                checked={remember}
                disabled={busy}
                onChange={(e) => setRemember(e.target.checked)}
              />
              將學號與密碼儲存在這部裝置
            </label>
            <p className="secondary">
              支援時使用裝置驗證保護；否則採本機加密，不另設
              PIN。本機加密無法防止他人使用已解鎖的瀏覽器。
            </p>
            {message && (
              <p role="alert" className="error-note">
                {message}
              </p>
            )}
            <button className="button button-primary" disabled={busy}>
              登入
            </button>
          </form>
          {saved && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void unlock()}
            >
              {saved === 'device' ? '使用裝置驗證登入' : '使用已儲存帳密登入'}
            </button>
          )}
          {current.current.snapshot && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setData(current.current.snapshot);
                setLogin(false);
              }}
            >
              查看本機資料
            </button>
          )}
          <button
            className="text-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setOperation('demo');
              try {
                const result = await api.getSnapshot(undefined, true);
                const demoWorkspace =
                  (await readLocal<Workspace>('workspace:demo')) ||
                  emptyWorkspace('demo');
                current.current = demoWorkspace;
                await persist({
                  ...demoWorkspace,
                  snapshot: cleanSnapshot(result),
                });
                setData(result);
                setLogin(false);
              } catch (e) {
                setMessage(describe(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            先看示範資料
          </button>
          {busy && (
            <AsyncStatus operation={operation} authenticated={authenticated} />
          )}
        </section>
      </main>
    </div>
  );
}
