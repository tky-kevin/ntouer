import { useEffect, useState } from 'react';
import { startDateClock, taipeiDate } from './current-date';

export function useCurrentDate() {
  const [today, setToday] = useState(taipeiDate);
  useEffect(() => {
    const clock = startDateClock({
      now: Date.now,
      onDate: setToday,
      schedule: (callback, delay) => {
        const id = setTimeout(callback, delay);
        return () => clearTimeout(id);
      },
    });
    const resume = () => {
      if (document.visibilityState === 'visible') clock.refresh();
    };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', clock.refresh);
    return () => {
      clock.stop();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', clock.refresh);
    };
  }, []);
  return today;
}
