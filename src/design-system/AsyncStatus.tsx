import { SignalProgress } from './Surfaces';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
export type Operation = 'login' | 'snapshot' | 'logout' | 'demo';
export function AsyncStatus({
  operation,
  authenticated = false,
}: {
  operation: Operation;
  authenticated?: boolean;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [operation]);
  const label = {
    login: '驗證登入',
    snapshot: '讀取課表、成績與校曆',
    logout: '正在登出',
    demo: '載入模擬資料',
  }[operation];
  const long = operation === 'login' || operation === 'snapshot';
  return (
    <div className="async-status" role="status" aria-live="polite" aria-busy="true">
      <p>
        <LoaderCircle className="loading-spinner" size={18} />
        <span>{label}</span>
        <span className="secondary" aria-hidden="true">
          {seconds} 秒
        </span>
      </p>
      {long && (
        <>
          <SignalProgress label={label} />
          <small>
            {operation === 'login'
              ? '1 / 2 · 完成登入後會自動同步資料'
              : authenticated
                ? '2 / 2 · 登入完成，正在等待教務資料回傳'
                : '正在同步 · 回傳後更新畫面'}
            {seconds >= 30 ? '，校方回應較慢，請稍候。' : ''}
          </small>
        </>
      )}
    </div>
  );
}
