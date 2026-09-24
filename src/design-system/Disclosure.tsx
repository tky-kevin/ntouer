import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function Disclosure({
  title,
  children,
  className = '',
  ...props
}: Omit<ComponentPropsWithoutRef<'details'>, 'title'> & { title: ReactNode }) {
  return (
    <details className={`disclosure ${className}`} {...props}>
      <summary>
        <span>{title}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="disclosure-content">{children}</div>
    </details>
  );
}
