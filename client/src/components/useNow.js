import { useEffect, useState } from 'react';
import { useRefreshOnVisible } from './useRefreshOnVisible';

// The phone's own clock, kept fresh while the page stays open. Phones pause
// timers in the background, so it also catches up on return.
export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  useRefreshOnVisible(() => setNow(new Date()));
  return now;
}
