import type {
  CategoriesResponse,
  SourcesResponse,
  SportStream,
  StreamsResponse,
} from '@/types/stream';

const API_BASES = [
  'https://strmfree.pk/api/v1',
  'https://streamfree.top/api/v1',
];

const STREAMS_CACHE_KEY = 'arena_streams_cache_v1';
const CATEGORIES_CACHE_KEY = 'arena_categories_cache_v1';

const STREAMS_TTL_MS = 60_000; // 60s respectful client cache
const CATEGORIES_TTL_MS = 10 * 60_000; // 10m cache
const SOURCES_TTL_MS = 20_000; // 20s cache

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const memoryCache = {
  streams: null as CacheEntry<StreamsResponse> | null,
  categories: null as CacheEntry<string[]> | null,
  sources: new Map<string, CacheEntry<SourcesResponse>>(),
};

function readStorage<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (typeof parsed?.fetchedAt !== 'number' || parsed.data === undefined) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStorage<T>(key: string, entry: CacheEntry<T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchJsonWithFallback<T>(path: string, signal?: AbortSignal): Promise<T> {
  let lastError: unknown;

  for (const base of API_BASES) {
    try {
      const res = await fetch(`${base}${path}`, {
        signal,
        headers: {
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error('NOT_FOUND');
        }
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        throw err;
      }
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to reach StreamFree API');
}

export async function fetchStreams(options?: {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<{ data: StreamsResponse; fetchedAt: number; fromCache: boolean }> {
  const now = Date.now();

  if (!options?.forceRefresh) {
    const mem = memoryCache.streams;
    if (mem && now - mem.fetchedAt < STREAMS_TTL_MS) {
      return { data: mem.data, fetchedAt: mem.fetchedAt, fromCache: true };
    }

    const stored = readStorage<StreamsResponse>(STREAMS_CACHE_KEY);
    if (stored && now - stored.fetchedAt < STREAMS_TTL_MS) {
      memoryCache.streams = stored;
      return { data: stored.data, fetchedAt: stored.fetchedAt, fromCache: true };
    }
  }

  const data = await fetchJsonWithFallback<StreamsResponse>('/streams', options?.signal);
  const entry: CacheEntry<StreamsResponse> = { data, fetchedAt: Date.now() };
  memoryCache.streams = entry;
  writeStorage(STREAMS_CACHE_KEY, entry);
  return { data: entry.data, fetchedAt: entry.fetchedAt, fromCache: false };
}

export async function fetchCategories(options?: {
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<string[]> {
  const now = Date.now();

  if (!options?.forceRefresh) {
    const mem = memoryCache.categories;
    if (mem && now - mem.fetchedAt < CATEGORIES_TTL_MS) {
      return mem.data;
    }

    const stored = readStorage<string[]>(CATEGORIES_CACHE_KEY);
    if (stored && now - stored.fetchedAt < CATEGORIES_TTL_MS) {
      memoryCache.categories = stored;
      return stored.data;
    }
  }

  const res = await fetchJsonWithFallback<CategoriesResponse>('/categories', options?.signal);
  const entry: CacheEntry<string[]> = {
    data: res.categories ?? [],
    fetchedAt: Date.now(),
  };
  memoryCache.categories = entry;
  writeStorage(CATEGORIES_CACHE_KEY, entry);
  return entry.data;
}

export async function fetchStreamByKey(
  streamKey: string,
  signal?: AbortSignal
): Promise<SportStream> {
  return fetchJsonWithFallback<SportStream>(
    `/streams/${encodeURIComponent(streamKey)}`,
    signal
  );
}

export async function fetchStreamSources(
  streamKey: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<SourcesResponse> {
  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = memoryCache.sources.get(streamKey);
    if (cached && now - cached.fetchedAt < SOURCES_TTL_MS) {
      return cached.data;
    }
  }

  const res = await fetchJsonWithFallback<SourcesResponse>(
    `/sources/${encodeURIComponent(streamKey)}`,
    options?.signal
  );
  memoryCache.sources.set(streamKey, { data: res, fetchedAt: Date.now() });
  return res;
}
