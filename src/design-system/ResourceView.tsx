import type { ReactNode } from 'react';
import type { ResourceState } from '../lib/resource-state';
import { AuthRequired } from './components';
import { Skeleton } from './Feedback';
import { SignalProgress } from './Surfaces';

export function PageLoading({
  message,
  label = '載入目前頁面資料',
}: {
  message: string;
  label?: string;
}) {
  return (
    <div className="primary-loading" role="status">
      <Skeleton />
      <p>{message}</p>
      <SignalProgress label={label} />
    </div>
  );
}

/** Render one state only. Callers own resource facts, never duplicate these branches. */
export function ResourceView({
  state,
  loadingMessage,
  loadingLabel,
  onLogin,
  empty,
  children,
}: {
  state: ResourceState;
  loadingMessage: string;
  loadingLabel?: string;
  onLogin: () => void;
  empty: ReactNode;
  children: ReactNode;
}) {
  if (state === 'loading') return <PageLoading message={loadingMessage} label={loadingLabel} />;
  if (state === 'sign-in') return <AuthRequired onLogin={onLogin} />;
  if (state === 'empty') return empty;
  return children;
}
