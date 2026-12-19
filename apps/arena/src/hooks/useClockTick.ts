import { useEffect, useState } from 'react';

/**
 * Returns the current Unix timestamp in seconds, updating every `intervalMs`
 * so relative kickoff countdowns stay fresh and automatically flip to LIVE.
 */
export function useNowSeconds(intervalMs = 30_000): number {
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return nowSec;
}
