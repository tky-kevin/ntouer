import { useLayoutEffect, useRef, useState } from 'react';
import { ColorInput } from './ColorInput';

// An empty value follows the theme; only an explicit choice persists a hex color.
export function CourseColor({
  value,
  onChange,
  name,
  label = '課程顏色',
}: {
  value: string;
  onChange: (color: string) => void;
  name?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [accent, setAccent] = useState('#000000');
  useLayoutEffect(() => {
    const update = () => {
      if (ref.current) setAccent(getComputedStyle(ref.current).getPropertyValue('--accent').trim());
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="field">
      <span>{label}</span>
      {name && <input type="hidden" name={name} value={value} />}
      <ColorInput
        aria-label={label}
        value={value || accent}
        onChange={(e) => onChange(e.target.value)}
      />
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={!value}
          onChange={(e) => onChange(e.target.checked ? '' : accent)}
        />
        <span>跟隨主題</span>
      </label>
    </div>
  );
}
