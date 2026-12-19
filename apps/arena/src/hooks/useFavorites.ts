import { useCallback, useEffect, useState } from 'react';

const FAVORITES_KEY = 'arena_favorites_v1';

export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage errors
    }
  }, [favorites]);

  const toggleFavorite = useCallback((streamKey: string) => {
    setFavorites((prev) =>
      prev.includes(streamKey)
        ? prev.filter((k) => k !== streamKey)
        : [...prev, streamKey]
    );
  }, []);

  const isFavorite = useCallback(
    (streamKey: string) => favorites.includes(streamKey),
    [favorites]
  );

  return { favorites, toggleFavorite, isFavorite };
}
