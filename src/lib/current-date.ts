const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const taipeiDate = (now: number = Date.now()) => formatter.format(new Date(now));
export function startDateClock(ports: {
  now: () => number;
  schedule: (callback: () => void, delay: number) => () => void;
  onDate: (date: string) => void;
}) {
  let cancel = () => {};
  let stopped = false;
  function refresh() {
    if (stopped) return;
    cancel();
    const now = ports.now(),
      date = taipeiDate(now);
    ports.onDate(date);
    const midnight = Date.parse(`${date}T00:00:00+08:00`) + 86400000;
    cancel = ports.schedule(refresh, Math.max(1, midnight - now));
  }
  refresh();
  return {
    refresh,
    stop: () => {
      stopped = true;
      cancel();
    },
  };
}
