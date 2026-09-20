// Outgoing and incoming dialogs can overlap during their exit animations.
const locks = new WeakMap<object, { count: number; previous: string }>();
export function lockScroll(style: { overflow: string }) {
  let state = locks.get(style);
  if (!state) {
    state = { count: 0, previous: style.overflow };
    locks.set(style, state);
  }
  state.count++;
  style.overflow = 'hidden';
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--state!.count === 0) {
      style.overflow = state!.previous;
      locks.delete(style);
    }
  };
}
