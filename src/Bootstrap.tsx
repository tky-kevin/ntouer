import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, createApiClient } from '../packages/api-client/index';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { App } from './App';
import { AsyncStatus, type Operation } from './design-system/AsyncStatus';
const api = createApiClient(import.meta.env.VITE_API_BASE_URL || '');
export function Bootstrap() {
  const [data, setData] = useState<AcademicSnapshot>();
  const [phase, setPhase] = useState<'loading' | 'login' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<Operation>('snapshot');
  const [authenticated, setAuthenticated] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const active = useRef<AbortController | null>(null);
  function expire() { active.current?.abort(); setData(undefined); setBusy(false); setPhase('login'); setMessage('登入已過期，請重新登入。'); }
  useEffect(() => {
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setOperation('snapshot'); setMessage('');
    api.getSnapshot(controller.signal).then(result => { if (!controller.signal.aborted) setData(result); }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.code === 'UNAUTHORIZED') { setData(undefined); setPhase('login'); setMessage(''); }
      else { setPhase('error'); setMessage(error instanceof ApiClientError ? describeError(error) : '請確認網路連線後重試。'); }
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!data?.sessionExpiresAt) return;
    const check = () => { if (Date.now() >= Date.parse(data.sessionExpiresAt!)) expire(); };
    const timer = window.setTimeout(check, Math.max(0, Date.parse(data.sessionExpiresAt) - Date.now()));
    window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [data?.sessionExpiresAt]);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget, values = new FormData(form);
    setBusy(true); setOperation('login'); setAuthenticated(false); setMessage('');
    try { await api.login(String(values.get('username')).trim(), String(values.get('password'))); form.reset(); setAuthenticated(true); setPhase('loading'); setAttempt(n => n + 1); }
    catch (error) { setMessage(error instanceof ApiClientError ? describeError(error) : '連線中斷，請稍後重試。'); setBusy(false); }
  }
  async function signOut() {
    if (busy) return; active.current?.abort(); setBusy(true); setOperation('logout'); setMessage('');
    try { await api.logout(); setData(undefined); setPhase('login'); }
    catch { setMessage('登出未完成，請恢復連線後重試登出。'); setData(undefined); setPhase('error'); }
    finally { setBusy(false); }
  }
  async function demo() {
    if (busy) return; setBusy(true); setOperation('demo'); setMessage('');
    try { setData(await api.getSnapshot(undefined, true)); }
    catch { setMessage('無法載入預覽，請確認網路連線。'); }
    finally { setBusy(false); }
  }
  if (data) return <App snapshot={data} onLogout={signOut} onRefresh={() => { if (!busy) setAttempt(n => n + 1); }} syncing={busy} syncError={message} operation={operation} authenticated={authenticated}/>;
  return <div className="app-shell"><header className="app-header"><div className="title-group"><h1>海大人</h1>{import.meta.env.MODE === 'staging' && <span className="demo-badge">測試版</span>}</div></header><main className="page-content">
    {phase === 'login' ? <section className="login-panel"><h2>登入教務系統</h2><p className="secondary">使用海大教學務系統帳密，查看自己的課表與成績。</p>
      <form className="event-form" onSubmit={signIn}>
        <label className="field">學號<input name="username" autoComplete="username" autoCapitalize="none" required maxLength={32} disabled={busy}/></label>
        <label className="field">密碼<input name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={busy}/></label>
        {message && <p className="error-note" role="alert">{message}</p>}
        <button className="button button-primary full-width" disabled={busy}>{busy ? '正在登入，請稍候…' : '登入'}</button>
      </form><p className="footnote">密碼只用於這次登入，不會儲存。登入狀態最長保留 30 分鐘。</p>
      <button className="text-button" onClick={demo} disabled={busy}>先看示範資料</button>
    </section> : <div className="empty-state" role={phase === 'error' ? 'alert' : 'status'}>
      <h2>{phase === 'error' ? '目前無法載入資料' : '正在同步校園資訊'}</h2>
      <p>{phase === 'error' ? message : '正在向教務系統查詢，請稍候。'}</p>
      {phase === 'error' && <><button className="button button-primary" disabled={busy} onClick={() => { setPhase('loading'); setAttempt(n => n + 1); }}>重新載入</button><button className="text-button" disabled={busy} onClick={signOut}>登出並返回登入</button></>}
    </div>}
    {busy && <AsyncStatus operation={operation} authenticated={authenticated}/>}
  </main></div>;
}

function describeError(error: ApiClientError): string {
  return error.requestId && error.code !== 'UNAUTHORIZED' ? `${error.message}（查詢編號：${error.requestId}）` : error.message;
}
