import { useLayoutEffect, useRef } from 'react';

// Native selects may remain :focus-visible after pointer input. Preserve keyboard
// focus without blurring the control or interfering with native option selection.
export function trackInputMethod() {
  const pointer = () => {
    document.documentElement.dataset.inputMethod = 'pointer';
  };
  const keyboard = (event: KeyboardEvent) => {
    if (!event.metaKey && !event.ctrlKey && !event.altKey)
      document.documentElement.dataset.inputMethod = 'keyboard';
  };
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('keydown', keyboard, true);
}

// Animate an existing surface, keeping its focus, forms and scroll position intact.
export function useSurfaceMotion<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    if (!element?.animate || preference.matches) return;
    const animation = element.animate([{ opacity: 0.65 }, { opacity: 1 }], {
      duration: 180,
      easing: 'cubic-bezier(.16,1,.3,1)',
    });
    const stop = () => {
      if (preference.matches) animation.cancel();
    };
    preference.addEventListener('change', stop);
    return () => {
      animation.cancel();
      preference.removeEventListener('change', stop);
    };
  }, [key]);
  return ref;
}
