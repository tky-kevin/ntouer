import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { readView, writeView, VIEW_PREFIX } from '../platform/view-state';
import { isoDate } from '../../packages/contracts/validation';
const Scope = createContext('local');
export function PageStateScope({ owner, children }: { owner: string; children: ReactNode }) {
  return <Scope.Provider value={owner}>{children}</Scope.Provider>;
}
const validScroll = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10000000;
export function usePageState<T extends string | boolean | string[]>(
  name: string,
  fallback: T,
  accept?: (v: unknown) => boolean,
) {
  const owner = useContext(Scope),
    key = VIEW_PREFIX + owner + ':' + name;
  const [value, setValue] = useState<T>(() =>
    readView(
      key,
      fallback,
      accept ||
        ((v) =>
          Array.isArray(fallback)
            ? Array.isArray(v) && v.every((x) => typeof x === 'string')
            : typeof v === typeof fallback),
    ),
  );
  useEffect(() => writeView(key, value), [key, value]);
  return [value, setValue] as const;
}
export function usePageScroll(view: string, ready: boolean) {
  const owner = useContext(Scope),
    key = VIEW_PREFIX + owner + ':scroll:' + view,
    last = useRef(0);
  useLayoutEffect(() => {
    if (!ready) return;
    window.scrollTo({ top: readView(key, 0, validScroll), behavior: 'instant' });
    last.current = window.scrollY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      last.current = window.scrollY;
      clearTimeout(timer);
      timer = setTimeout(() => writeView(key, last.current), 100);
    };
    const flush = () => writeView(key, last.current);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [key, ready]);
  return () => {
    if (ready) {
      last.current = window.scrollY;
      writeView(key, last.current);
    }
  };
}
export const validDate = isoDate;
export function useRelativeDate(name: string, current: string) {
  const [stored, setStored] = usePageState<string>(
    name,
    'today',
    (v) => v === 'today' || validDate(v),
  );
  return [
    stored === 'today' ? current : stored,
    (value: string) => setStored(value === current ? 'today' : value),
  ] as const;
}
export const validTerm = (v: unknown) =>
  typeof v === 'string' && (/^\d{3}-[1-4]$/.test(v) || v === '');

export function useElementScroll(name: string) {
  const owner = useContext(Scope),
    ref = useRef<HTMLDivElement>(null),
    key = VIEW_PREFIX + owner + ':scroll:' + name;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = readView(key + ':y', 0, validScroll);
    el.scrollLeft = readView(key + ':x', 0, validScroll);
    let top = el.scrollTop,
      left = el.scrollLeft;
    const flush = () => {
      writeView(key + ':y', top);
      writeView(key + ':x', left);
    };
    const save = () => {
      top = el.scrollTop;
      left = el.scrollLeft;
      flush();
    };
    el.addEventListener('scroll', save, { passive: true });
    return () => {
      flush();
      el.removeEventListener('scroll', save);
    };
  }, [key]);
  return ref;
}
