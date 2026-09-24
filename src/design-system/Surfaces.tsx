import type { ComponentPropsWithoutRef, ReactNode } from 'react';

/** A grouped surface, not an interactive card. Put actions inside it. */
export function Panel({
  emphasis = 'quiet',
  className = '',
  ...props
}: ComponentPropsWithoutRef<'div'> & { emphasis?: 'quiet' | 'raised' }) {
  return <div className={`panel panel-${emphasis} ${className}`} {...props} />;
}

/** The slanted background never clips the label or its rectangular layout box. */
export function SlantBadge({ children }: { children: ReactNode }) {
  return <span className="slant-badge">{children}</span>;
}

/** Omit value while waiting; percentages describe completed work, never elapsed time. */
export function SignalProgress({ label, value }: { label: string; value?: number }) {
  const progress =
    value !== undefined && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;
  return <progress className="signal-progress" aria-label={label} value={progress} max={100} />;
}
