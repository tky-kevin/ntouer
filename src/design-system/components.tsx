import { Skeleton } from './Feedback';
import {
  cloneElement,
  useLayoutEffect,
  useRef,
  useState,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { motionMilliseconds } from './motion-time';
import { lockScroll } from './scroll-lock';
import { Panel } from './Surfaces';
import type { AgendaItem } from '../lib/model';
export function SectionHeading({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: string;
  action?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      <div className="heading-aside">
        {meta && <span className="data-label">{meta}</span>}
        {action}
      </div>
    </div>
  );
}
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <div className="empty-description">{children}</div>
    </div>
  );
}
export function AuthRequired({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="auth-required">
      <div className="auth-preview" aria-hidden="true">
        <Skeleton />
      </div>
      <Panel className="auth-action" emphasis="raised">
        <p>登入後取得你的教務資料</p>
        <button className="button button-primary" onClick={onLogin}>
          登入教務帳號
        </button>
      </Panel>
    </div>
  );
}
export function AgendaList({
  items,
  onSelect,
}: {
  items: AgendaItem[];
  onSelect: (item: AgendaItem) => void;
}) {
  return items.length ? (
    <div className="agenda-list">
      {items.map((item) => (
        <button
          className="agenda-row"
          key={item.id}
          onClick={() => onSelect(item)}
          aria-label={`${item.start || '全天'} ${item.title}，查看詳情`}
        >
          <span className="agenda-time">
            {item.start || '全天'}
            {item.end && <small>{item.end}</small>}
          </span>
          <span className="agenda-info">
            <span className="item-title">{item.title}</span>
            <span className="secondary">{item.room}</span>
          </span>
          <span className="agenda-kind">{item.kind}</span>
          <ArrowUpRight size={18} strokeWidth={1.4} />
        </button>
      ))}
    </div>
  ) : (
    <EmptyState title="這天沒有行程">留點時間給自己，或安排一件想做的事。</EmptyState>
  );
}
type ModalProps = {
  className?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
  exiting?: boolean;
  onExited?: () => void;
};
// Preserve outgoing content until its exit finishes, including form submissions and navigation.
export function ModalPresence({ children }: { children: ReactElement<ModalProps> | false | null }) {
  const [last, setLast] = useState(children);
  useLayoutEffect(() => {
    if (children) setLast(children);
  }, [children]);
  return (
    children || (last ? cloneElement(last, { exiting: true, onExited: () => setLast(null) }) : null)
  );
}
export function Modal({
  className = '',
  title,
  children,
  onClose,
  exiting = false,
  onExited,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const interrupted = useRef<{ opacity: string; transform: string } | null>(null);
  const exited = useRef(onExited);
  useLayoutEffect(() => {
    exited.current = onExited;
  }, [onExited]);
  useLayoutEffect(() => {
    const d = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    d.showModal();
    const unlock = lockScroll(document.body.style);
    return () => {
      d.close();
      unlock();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    const d = ref.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const duration = motionMilliseconds(
      getComputedStyle(d).getPropertyValue(
        exiting ? '--duration-modal-exit' : '--duration-modal-enter',
      ),
    );
    if (reduced.matches || !d.animate) {
      if (exiting) exited.current?.();
      return;
    }
    // Start exit at the current visual state if the user dismisses during entry.
    const from = interrupted.current || {
      opacity: getComputedStyle(d).opacity,
      transform: getComputedStyle(d).transform,
    };
    const frames = exiting
      ? [from, { opacity: 0, transform: 'translateY(36px) scale(.94)' }]
      : [
          { opacity: 0, transform: 'translateY(48px) scale(.94)' },
          { opacity: 1, transform: 'none' },
        ];
    const animation = d.animate(frames, {
      duration,
      easing: exiting ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.16,1,.3,1)',
      fill: 'forwards',
    });
    let active = true;
    const finish = () => {
      if (active && exiting) exited.current?.();
    };
    animation.finished.then(finish, () => {});
    const motionChanged = () => {
      if (reduced.matches) {
        animation.finish();
      }
    };
    reduced.addEventListener('change', motionChanged);
    return () => {
      active = false;
      interrupted.current = {
        opacity: getComputedStyle(d).opacity,
        transform: getComputedStyle(d).transform,
      };
      reduced.removeEventListener('change', motionChanged);
      animation.cancel();
    };
  }, [exiting]);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      data-exiting={exiting}
      inert={exiting}
      onCancel={(event) => {
        event.preventDefault();
        if (!exiting) onClose();
      }}
      onClick={(event) => {
        if (!exiting && event.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
      aria-labelledby={titleId}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button modal-close" onClick={onClose} aria-label="關閉">
          <X size={22} />
        </button>
      </div>
      <div className="modal-content">{children}</div>
    </dialog>
  );
}
