import type { ComponentPropsWithoutRef, CSSProperties } from 'react';

/** Keep the native picker and keyboard interaction behind a theme-aware swatch. */
export function ColorInput({
  value,
  ...props
}: Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'value'> & { value: string }) {
  return (
    <span className="color-swatch" style={{ '--swatch-color': value } as CSSProperties}>
      <input {...props} type="color" value={value} />
      <span className="color-swatch-face" aria-hidden="true" />
    </span>
  );
}
