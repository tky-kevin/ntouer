import { useEffect } from 'react';
import { customTokens, themes, type CustomPalette, type Theme } from './palette';

export function useTheme(theme: Theme, custom: CustomPalette) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const preset = themes.find((t) => t.id === theme);
    const generated = theme === 'custom' || ['daylight', 'seafoam', 'paper'].includes(theme);
    for (const [key, value] of Object.entries(
      customTokens(theme === 'custom' ? custom : { canvas: preset!.canvas, accent: preset!.color }),
    )) {
      const property = key === 'color-scheme' ? key : `--${key}`;
      if (generated) root.style.setProperty(property, value);
      else root.style.removeProperty(property);
    }
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--canvas').trim());
  }, [theme, custom]);
}
