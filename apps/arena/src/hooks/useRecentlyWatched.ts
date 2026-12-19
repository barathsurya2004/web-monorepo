import { useCallback, useEffect, useState } from 'react';

const RECENT_KEY = 'arena_recent_v1';
const MAX_RECENT = 8;

export function useRecentlyWatched() {
  const [recentKeys, setRecentKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENT)
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recentKeys));
    } catch {
      // Ignore storage errors
    }
  }, [recentKeys]);

  const recordWatched = useCallback((streamKey: string) => {
    setRecentKeys((prev) => {
      const filtered = prev.filter((k) => k !== streamKey);
      return [streamKey, ...filtered].slice(0, MAX_RECENT);
    });
  }, []);

  const clearRecent = useCallback(() => {
    setRecentKeys([]);
  }, []);

  return { recentKeys, recordWatched, clearRecent };
}
