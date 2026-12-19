import {
  AnnualChallenge,
  BookEntry,
  BookQuote,
  CustomChallenge,
  CustomList,
  MonthlyRecommendation,
  ReadingSession,
  ShelfDataSnapshot,
  ShelfSettings,
} from '../types';

const ENV_APPS_SCRIPT_URL = (import.meta.env?.VITE_APPS_SCRIPT_URL || '').trim();
const ENV_GOOGLE_SHEET_ID = (import.meta.env?.VITE_GOOGLE_SHEET_ID || '').trim();
const ENV_USER_NAME = (import.meta.env?.VITE_USER_NAME || 'Barath').trim();

const ACCESS_KEY_STORAGE = 'shelf_sheets_access_key';
const CUSTOM_SCRIPT_URL_STORAGE = 'shelf_apps_script_url';
const CUSTOM_SHEET_ID_STORAGE = 'shelf_google_sheet_id';
const LOCAL_MODE_STORAGE = 'shelf_force_local_mode';
const DATA_CACHE_STORAGE = 'shelf_data_snapshot_v1';

export type SyncMode = 'sheets' | 'local';

export function getAppsScriptUrl(): string {
  const stored = typeof window !== 'undefined' ? localStorage.getItem(CUSTOM_SCRIPT_URL_STORAGE) : '';
  return (stored || ENV_APPS_SCRIPT_URL || '').trim();
}

export function getGoogleSheetId(): string {
  const stored = typeof window !== 'undefined' ? localStorage.getItem(CUSTOM_SHEET_ID_STORAGE) : '';
  return (stored || ENV_GOOGLE_SHEET_ID || '').trim();
}

export function getGoogleSheetUrl(): string | null {
  const id = getGoogleSheetId();
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
}

export function saveSheetConnectionConfig(scriptUrl: string, sheetId?: string): void {
  if (typeof window === 'undefined') return;
  const cleanUrl = scriptUrl.trim();
  if (cleanUrl) {
    localStorage.setItem(CUSTOM_SCRIPT_URL_STORAGE, cleanUrl);
    localStorage.removeItem(LOCAL_MODE_STORAGE);
  } else {
    localStorage.removeItem(CUSTOM_SCRIPT_URL_STORAGE);
  }

  if (sheetId !== undefined) {
    const cleanId = sheetId.trim();
    if (cleanId) localStorage.setItem(CUSTOM_SHEET_ID_STORAGE, cleanId);
    else localStorage.removeItem(CUSTOM_SHEET_ID_STORAGE);
  }
}

export function getStoredAccessKey(): string {
  if (typeof window === 'undefined') return '';
  return (localStorage.getItem(ACCESS_KEY_STORAGE) || '').trim();
}

export function setStoredAccessKey(key: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACCESS_KEY_STORAGE, key.trim());
  localStorage.removeItem(LOCAL_MODE_STORAGE);
}

export function isLocalModeForced(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(LOCAL_MODE_STORAGE) === '1';
}

export function setLocalModeForced(forced: boolean): void {
  if (typeof window === 'undefined') return;
  if (forced) localStorage.setItem(LOCAL_MODE_STORAGE, '1');
  else localStorage.removeItem(LOCAL_MODE_STORAGE);
}

export function lockVault(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_KEY_STORAGE);
  localStorage.removeItem(DATA_CACHE_STORAGE);
  localStorage.removeItem(LOCAL_MODE_STORAGE);
}

export function isSheetsConfigured(): boolean {
  return Boolean(getAppsScriptUrl());
}

export function needsVaultUnlock(): boolean {
  return isSheetsConfigured() && !isLocalModeForced() && !getStoredAccessKey();
}

export function getActiveSyncMode(): SyncMode {
  if (isSheetsConfigured() && !isLocalModeForced() && getStoredAccessKey()) {
    return 'sheets';
  }
  return 'local';
}

export function createDefaultSnapshot(): ShelfDataSnapshot {
  const year = new Date().getFullYear();
  const nextYear = year + 1;
  const nowIso = new Date().toISOString();
  return {
    books: [],
    lists: [
      {
        id: 'list-favorites',
        name: 'All-Time Favorites',
        description: 'Books that stayed with me long after the final page',
        icon: 'sparkles',
        ranked: true,
        bookIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'list-owned-tbr',
        name: 'Owned & Unread',
        description: 'Books already waiting on my physical or Kindle shelf',
        icon: 'book-open',
        ranked: false,
        bookIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    sessions: [],
    quotes: [],
    challenges: [
      {
        id: `chal-${nextYear}`,
        year: nextYear,
        targetBooks: 24,
        targetPages: 8000,
        dailyPagesGoal: 25,
        dailyMinutesGoal: 30,
        updatedAt: nowIso,
      },
      {
        id: `chal-${year}`,
        year,
        targetBooks: 24,
        targetPages: 8000,
        dailyPagesGoal: 25,
        dailyMinutesGoal: 30,
        updatedAt: nowIso,
      },
    ],
    goals: [],
    recommendations: [],
    settings: {
      userName: ENV_USER_NAME,
      theme: 'light',
      defaultFormat: 'physical',
      showSubRatings: true,
      searchLanguage: 'en',
    },
    updatedAt: nowIso,
  };
}

export function readLocalSnapshot(): ShelfDataSnapshot {
  if (typeof window === 'undefined') return createDefaultSnapshot();
  try {
    const raw = localStorage.getItem(DATA_CACHE_STORAGE);
    if (!raw) return createDefaultSnapshot();
    const parsed = JSON.parse(raw) as Partial<ShelfDataSnapshot>;
    const defaults = createDefaultSnapshot();
    return {
      books: Array.isArray(parsed.books) ? parsed.books : defaults.books,
      lists: Array.isArray(parsed.lists) ? parsed.lists : defaults.lists,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : defaults.sessions,
      quotes: Array.isArray(parsed.quotes) ? parsed.quotes : defaults.quotes,
      challenges:
        Array.isArray(parsed.challenges) && parsed.challenges.length > 0
          ? parsed.challenges
          : defaults.challenges,
      goals: Array.isArray(parsed.goals) ? parsed.goals : defaults.goals,
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations
        : defaults.recommendations,
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
      },
      updatedAt: parsed.updatedAt || defaults.updatedAt,
    };
  } catch {
    return createDefaultSnapshot();
  }
}

export function writeLocalSnapshot(snapshot: ShelfDataSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DATA_CACHE_STORAGE, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

async function callAppsScriptGet(
  action: string,
  accessKey: string,
  refresh = false,
  overrideUrl?: string
): Promise<any> {
  const baseUrl = (overrideUrl || getAppsScriptUrl()).trim();
  if (!baseUrl) throw new Error('Google Apps Script URL is not configured.');

  const url = new URL(baseUrl);
  url.searchParams.set('action', action);
  url.searchParams.set('key', accessKey.trim());
  if (refresh) url.searchParams.set('refresh', '1');

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Apps Script GET failed (${res.status})`);
  }
  const data = await res.json();
  if (data?.error) {
    throw new Error(String(data.error));
  }
  return data;
}

async function callAppsScriptPost(action: string, payload: unknown): Promise<any> {
  const baseUrl = getAppsScriptUrl();
  const key = getStoredAccessKey();
  if (!baseUrl || !key || isLocalModeForced()) return null;

  // CORS-safe text/plain JSON POST (identical to penne-dashboard)
  const res = await fetch(baseUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ key, action, payload }),
  });

  if (!res.ok) {
    throw new Error(`Apps Script POST failed (${res.status})`);
  }
  const data = await res.json();
  if (data?.error) {
    throw new Error(String(data.error));
  }
  return data;
}

export async function verifyAndUnlockSheets(
  accessKey: string,
  overrideUrl?: string
): Promise<ShelfDataSnapshot> {
  const data = await callAppsScriptGet('bootstrap', accessKey, true, overrideUrl);
  setStoredAccessKey(accessKey);
  if (overrideUrl) {
    saveSheetConnectionConfig(overrideUrl);
  }

  const defaults = createDefaultSnapshot();
  const snapshot: ShelfDataSnapshot = {
    books: Array.isArray(data.books) ? data.books : [],
    lists: Array.isArray(data.lists) ? data.lists : defaults.lists,
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    quotes: Array.isArray(data.quotes) ? data.quotes : [],
    challenges:
      Array.isArray(data.challenges) && data.challenges.length > 0
        ? data.challenges
        : defaults.challenges,
    goals: Array.isArray(data.goals) ? data.goals : [],
    recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
    settings: {
      ...defaults.settings,
      ...(data.settings || {}),
    },
    updatedAt: data.updatedAt || new Date().toISOString(),
  };

  writeLocalSnapshot(snapshot);
  return snapshot;
}

export async function fetchSheetsBootstrap(refresh = false): Promise<ShelfDataSnapshot> {
  const key = getStoredAccessKey();
  if (!key) throw new Error('Unauthorized');
  const data = await callAppsScriptGet('bootstrap', key, refresh);
  const defaults = createDefaultSnapshot();

  const snapshot: ShelfDataSnapshot = {
    books: Array.isArray(data.books) ? data.books : [],
    lists: Array.isArray(data.lists) ? data.lists : defaults.lists,
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    quotes: Array.isArray(data.quotes) ? data.quotes : [],
    challenges:
      Array.isArray(data.challenges) && data.challenges.length > 0
        ? data.challenges
        : defaults.challenges,
    goals: Array.isArray(data.goals) ? data.goals : [],
    recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
    settings: {
      ...defaults.settings,
      ...(data.settings || {}),
    },
    updatedAt: data.updatedAt || new Date().toISOString(),
  };

  writeLocalSnapshot(snapshot);
  return snapshot;
}

// Remote write helpers (no-op cleanly in local mode)
export const remoteSync = {
  upsertBook: (book: BookEntry) => callAppsScriptPost('upsert_book', book),
  deleteBook: (id: string) => callAppsScriptPost('delete_book', { id }),
  upsertList: (list: CustomList) => callAppsScriptPost('upsert_list', list),
  deleteList: (id: string) => callAppsScriptPost('delete_list', { id }),
  createSession: (session: ReadingSession) => callAppsScriptPost('create_session', session),
  deleteSession: (id: string) => callAppsScriptPost('delete_session', { id }),
  upsertQuote: (quote: BookQuote) => callAppsScriptPost('upsert_quote', quote),
  deleteQuote: (id: string) => callAppsScriptPost('delete_quote', { id }),
  upsertChallenge: (challenge: AnnualChallenge) => callAppsScriptPost('upsert_challenge', challenge),
  upsertGoal: (goal: CustomChallenge) => callAppsScriptPost('upsert_goal', goal),
  deleteGoal: (id: string) => callAppsScriptPost('delete_goal', { id }),
  upsertRecommendation: (rec: MonthlyRecommendation) =>
    callAppsScriptPost('upsert_recommendation', rec),
  deleteRecommendation: (id: string) => callAppsScriptPost('delete_recommendation', { id }),
  replaceMonthRecommendations: (month: string, recommendations: MonthlyRecommendation[]) =>
    callAppsScriptPost('replace_month_recommendations', { month, recommendations }),
  updateSettings: (settings: ShelfSettings) => callAppsScriptPost('update_settings', settings),
  bulkImport: (payload: Partial<ShelfDataSnapshot>) => callAppsScriptPost('bulk_import', payload),
};
