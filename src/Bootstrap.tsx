import { useEffect, useState } from 'react';
import { createApiClient } from '../packages/api-client/index';
import type { AcademicSnapshot } from '../packages/contracts/index';
import { App } from './App';

const api = createApiClient(import.meta.env.VITE_API_BASE_URL || '');
export function Bootstrap() {
  const [data, setData] = useState<AcademicSnapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api.getSnapshot(controller.signal).then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  if (data) return <App snapshot={data} />;
  return <div className="app-shell"><header className="app-header"><h1>海大人</h1></header><main className="page-content">
    <div className="empty-state" role={failed ? 'alert' : 'status'}><h2>{failed ? '目前無法載入資料' : '正在載入校園資訊'}</h2>
      <p>{failed ? '請確認網路連線後重試。離線時可開啟 App，但不會保存成績等個人資料。' : '請稍候。'}</p>
      {failed && <button className="button button-primary" onClick={() => setAttempt(value => value + 1)}>重新載入</button>}
    </div></main></div>;
}
