// CSS minifiers may normalize 360ms to .36s. WAAPI always expects milliseconds.
export function motionMilliseconds(value: string): number {
  const text = value.trim(),
    number = Number.parseFloat(text);
  return Number.isFinite(number)
    ? Math.max(0, number * (text.endsWith('ms') ? 1 : text.endsWith('s') ? 1000 : 1))
    : 0;
}
