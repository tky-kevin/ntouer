import type { ReactNode } from 'react';
import { Check, Info, X } from 'lucide-react';

export function StatusNotice({
  children,
  action,
  className = '',
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`status-notice ${className}`} role="status">
      <Info size={17} aria-hidden="true" />
      <div>{children}</div>
      {action}
    </div>
  );
}

/** Decorative structure only: the owning status region announces the actual loading step. */
export function Skeleton({ rows = 3 }: { rows?: 2 | 3 }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-row" key={i}>
          <span />
          <div>
            <span />
            <span />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ActionToast({
  message,
  onDismiss,
  action,
}: {
  message: string;
  onDismiss: () => void;
  action?: { label: string; onClick: () => void; disabled?: boolean };
}) {
  return (
    <div className={`toast ${message ? 'visible' : ''}`}>
      <span role="status" className="toast-message">
        {message && (
          <>
            <Check size={16} aria-hidden="true" />
            {message}
          </>
        )}
      </span>
      {message && action && (
        <button className="toast-action" onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      )}
      {message && (
        <button className="toast-dismiss" aria-label="關閉提示" onClick={onDismiss}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}
