/// <reference types="vite-plugin-pwa/react" />
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PwaUpdate() {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const [updating, setUpdating] = useState(false);
  const [failed, setFailed] = useState(false);
  const { needRefresh: [ready], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, value) { registration.current = value; },
  });
  useEffect(() => {
    let checkedAt = 0;
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - checkedAt < 60000) return;
      checkedAt = Date.now();
      void registration.current?.update().catch(() => { /* Retry on a later visit; offline use remains available. */ });
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, []);
  if (!ready) return null;
  return <aside className="pwa-update" aria-label="介面更新">
    <p role="status">{failed ? '更新未完成，請稍後重試。' : '新版介面已就緒，更新會重新載入頁面。'}</p>
    <button className="button" disabled={updating} onClick={async () => {
      setUpdating(true); setFailed(false);
      try { await updateServiceWorker(true); }
      catch { setFailed(true); setUpdating(false); }
    }}>{updating && <LoaderCircle className="loading-spinner" size={16} aria-hidden="true"/>}{updating ? '正在更新…' : '更新介面'}</button>
  </aside>;
}
