import type { ReactNode } from 'react';
export const navigation = [
  { id: 'home', label: '首頁' },
  { id: 'grades', label: '成績' },
  { id: 'timetable', label: '課表' },
  { id: 'calendar', label: '行事曆' },
] as const;

type Destination = (typeof navigation)[number]['id'];

export function Navigation({
  value,
  onChange,
  inline = false,
  action,
  actionActive = false,
}: {
  value: string;
  onChange: (value: Destination) => void;
  inline?: boolean;
  action?: ReactNode;
  actionActive?: boolean;
}) {
  return (
    <nav
      className={`bottom-nav ${inline ? 'navigation-example' : ''} ${action ? 'navigation-with-action' : ''}`}
      data-active={actionActive ? 'action' : value}
      aria-label={inline ? '分頁互動示例' : '主要分頁'}
    >
      {navigation.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          className={`nav-tab ${!actionActive && value === id ? 'active' : ''}`}
          aria-current={!inline && value === id ? 'page' : undefined}
          aria-pressed={inline ? value === id : undefined}
          onClick={() => onChange(id)}
        >
          <span>{label}</span>
        </button>
      ))}
      {action && <div className="nav-action">{action}</div>}
    </nav>
  );
}
