export const themes = [
  { id: 'harbor', name: '海港冰藍', color: '#80d8f7', canvas: '#101820' },
  { id: 'coral', name: '炭黑朱紅', color: '#ff6257', canvas: '#151515' },
  { id: 'amber', name: '墨黑琥珀', color: '#f5ba58', canvas: '#171614' },
  { id: 'violet', name: '午夜紫', color: '#baa4ff', canvas: '#17151e' },
  { id: 'daylight', name: '日光奶黃', color: '#e5c52a', canvas: '#fffdf5' },
  { id: 'seafoam', name: '晴海青綠', color: '#23877e', canvas: '#f3faf8' },
  { id: 'paper', name: '白紙靛藍', color: '#4867bb', canvas: '#f8f9fc' },
] as const;
export type Theme = (typeof themes)[number]['id'] | 'custom';
export type CustomPalette = { canvas: string; accent: string };
export const defaultCustom: CustomPalette = { canvas: '#101820', accent: '#80d8f7' };
export const isHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export function readCustom(value: unknown): CustomPalette {
  if (
    value &&
    typeof value === 'object' &&
    'canvas' in value &&
    'accent' in value &&
    isHex(value.canvas) &&
    isHex(value.accent)
  )
    return { canvas: value.canvas, accent: value.accent };
  return { ...defaultCustom };
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function contrast(a: string, b: string) {
  const luminance = (hex: string) =>
    rgb(hex)
      .map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function mix(a: string, b: string, amount: number) {
  const target = rgb(b);
  return (
    '#' +
    rgb(a)
      .map((v, i) =>
        Math.round(v + (target[i] - v) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
function readable(color: string, backgrounds: string[], target: string, ratio = 4.5) {
  for (let i = 0; i <= 100; i++) {
    const candidate = mix(color, target, i / 100);
    if (backgrounds.every((bg) => contrast(candidate, bg) >= ratio)) return candidate;
  }
  return target;
}
export function customTokens(input: CustomPalette) {
  const { canvas, accent: requested } = readCustom(input);
  const text = contrast('#ffffff', canvas) >= contrast('#000000', canvas) ? '#ffffff' : '#000000';
  // Move the secondary surface away from foreground, keeping text legible even on mid-tone backgrounds.
  const surface = mix(canvas, text === '#ffffff' ? '#000000' : '#ffffff', 0.12);
  const backgrounds = [canvas, surface];
  const accent = requested;
  const accentText = backgrounds.every((bg) => contrast(requested, bg) >= 4.5) ? requested : text;
  return {
    canvas,
    surface,
    text,
    muted: readable(mix(text, canvas, 0.28), backgrounds, text),
    accent,
    'accent-text': accentText,
    'on-accent': contrast('#ffffff', accent) > contrast('#000000', accent) ? '#ffffff' : '#000000',
    line: mix(canvas, text, 0.23),
    danger: readable(text === '#ffffff' ? '#ff9187' : '#a71919', backgrounds, text),
    'color-scheme': text === '#ffffff' ? 'dark' : 'light',
  };
}
