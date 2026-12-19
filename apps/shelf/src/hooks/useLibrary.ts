import { useCallback, useEffect, useState } from 'react';
import {
  AnnualChallenge,
  BookEntry,
  BookFormat,
  BookQuote,
  BookSearchResult,
  CustomChallenge,
  CustomList,
  MonthlyRecommendation,
  ReadingSession,
  ReadingStatus,
  RecommendationStatus,
  ShelfDataSnapshot,
  ShelfSettings,
} from '../types';
import {
  fetchSheetsBootstrap,
  getActiveSyncMode,
  readLocalSnapshot,
  remoteSync,
  SyncMode,
  writeLocalSnapshot,
} from '../services/storage';
import { todayIsoDate } from '../utils/analytics';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export function useLibrary(isUnlocked: boolean) {
  const [data, setData] = useState<ShelfDataSnapshot>(() => readLocalSnapshot());
  const [syncMode, setSyncMode] = useState<SyncMode>(() => getActiveSyncMode());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(false);

  const persistLocal = useCallback((next: ShelfDataSnapshot) => {
    writeLocalSnapshot(next);
  }, []);

  const refreshFromSheets = useCallback(
    async (force = false) => {
      const mode = getActiveSyncMode();
      setSyncMode(mode);
      if (mode !== 'sheets') return;

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const snapshot = await fetchSheetsBootstrap(force);
        setData(snapshot);
        setSyncStatus('synced');
      } catch (err: any) {
        setSyncStatus('error');
        setSyncError(err?.message || 'Failed to sync with Google Sheets');
      }
    },
    []
  );

  useEffect(() => {
    if (!isUnlocked) return;
    const mode = getActiveSyncMode();
    setSyncMode(mode);
    if (mode === 'sheets') {
      setIsInitialLoading(true);
      refreshFromSheets(false).finally(() => setIsInitialLoading(false));
    } else {
      setData(readLocalSnapshot());
    }
  }, [isUnlocked, refreshFromSheets]);

  const runRemote = useCallback(async (op: () => Promise<any>) => {
    if (getActiveSyncMode() !== 'sheets') return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await op();
      setSyncStatus('synced');
    } catch (err: any) {
      setSyncStatus('error');
      setSyncError(err?.message || 'Sync error — changes saved locally');
    }
  }, []);

  // --- Books CRUD ---
  const addBookFromSearch = useCallback(
    (
      result: BookSearchResult,
      options?: {
        status?: ReadingStatus;
        format?: BookFormat;
        owned?: boolean;
        listIds?: string[];
      }
    ): BookEntry => {
      const nowIso = new Date().toISOString();
      const status = options?.status || 'want_to_read';
      const format = options?.format || data.settings.defaultFormat || 'physical';
      const today = todayIsoDate();

      const readCycles =
        status === 'currently_reading'
          ? [{ id: uid('cyc'), startedAt: today, format }]
          : status === 'finished'
          ? [{ id: uid('cyc'), startedAt: today, finishedAt: today, format }]
          : [];

      const entry: BookEntry = {
        id: uid('bk'),
        title: result.title,
        subtitle: result.subtitle,
        authors: result.authors,
        isbn10: result.isbn10,
        isbn13: result.isbn13,
        openLibraryKey: result.openLibraryKey,
        googleBooksId: result.googleBooksId,
        coverUrl: result.coverUrl,
        description: result.description,
        pageCount: result.pageCount,
        publishedYear: result.publishedYear,
        publisher: result.publisher,
        genres: result.genres,
        language: result.language,
        status,
        format,
        owned: options?.owned ?? false,
        currentPage: status === 'finished' ? result.pageCount || 0 : 0,
        progressPercent: status === 'finished' ? 100 : 0,
        moodTags: [],
        favorite: false,
        readCycles,
        listIds: options?.listIds || [],
        addedAt: nowIso,
        updatedAt: nowIso,
      };

      setData((prev) => {
        const next: ShelfDataSnapshot = {
          ...prev,
          books: [entry, ...prev.books],
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });

      runRemote(() => remoteSync.upsertBook(entry));
      return entry;
    },
    [data.settings.defaultFormat, persistLocal, runRemote]
  );

  const upsertBook = useCallback(
    (book: BookEntry) => {
      const updated: BookEntry = {
        ...book,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) => {
        const exists = prev.books.some((b) => b.id === updated.id);
        const books = exists
          ? prev.books.map((b) => (b.id === updated.id ? updated : b))
          : [updated, ...prev.books];
        const next: ShelfDataSnapshot = { ...prev, books, updatedAt: updated.updatedAt };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertBook(updated));
    },
    [persistLocal, runRemote]
  );

  const deleteBook = useCallback(
    (bookId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next: ShelfDataSnapshot = {
          ...prev,
          books: prev.books.filter((b) => b.id !== bookId),
          lists: prev.lists.map((l) => ({
            ...l,
            bookIds: l.bookIds.filter((id) => id !== bookId),
          })),
          sessions: prev.sessions.filter((s) => s.bookId !== bookId),
          quotes: prev.quotes.filter((q) => q.bookId !== bookId),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteBook(bookId));
    },
    [persistLocal, runRemote]
  );

  /**
   * Logs reading progress and creates a ReadingSession entry so streaks & heatmaps update automatically.
   */
  const logReadingProgress = useCallback(
    (
      bookId: string,
      opts: {
        newPage?: number;
        newPercent?: number;
        pagesReadDelta?: number;
        minutesRead?: number;
        date?: string;
        note?: string;
        markFinished?: boolean;
      }
    ) => {
      const nowIso = new Date().toISOString();
      const date = opts.date || todayIsoDate();
      let updatedBook: BookEntry | null = null;
      let newSession: ReadingSession | null = null;

      setData((prev) => {
        const book = prev.books.find((b) => b.id === bookId);
        if (!book) return prev;

        const prevPage = book.currentPage || 0;
        const totalPages = book.pageCount || 0;
        let nextPage = prevPage;
        let nextPercent = book.progressPercent || 0;

        if (opts.markFinished) {
          nextPage = totalPages || nextPage;
          nextPercent = 100;
        } else if (opts.newPage !== undefined) {
          nextPage = Math.max(0, totalPages ? Math.min(totalPages, opts.newPage) : opts.newPage);
          nextPercent = totalPages > 0 ? Math.min(100, Math.round((nextPage / totalPages) * 100)) : nextPercent;
        } else if (opts.newPercent !== undefined) {
          nextPercent = Math.max(0, Math.min(100, Math.round(opts.newPercent)));
          if (totalPages > 0) {
            nextPage = Math.round((nextPercent / 100) * totalPages);
          }
        } else if (opts.pagesReadDelta !== undefined) {
          nextPage = Math.max(
            0,
            totalPages ? Math.min(totalPages, prevPage + opts.pagesReadDelta) : prevPage + opts.pagesReadDelta
          );
          nextPercent = totalPages > 0 ? Math.min(100, Math.round((nextPage / totalPages) * 100)) : nextPercent;
        }

        const inferredDelta =
          opts.pagesReadDelta !== undefined
            ? Math.max(0, opts.pagesReadDelta)
            : Math.max(0, nextPage - prevPage);

        const isNowFinished = Boolean(opts.markFinished) || (totalPages > 0 && nextPage >= totalPages);
        const nextStatus: ReadingStatus = isNowFinished
          ? 'finished'
          : book.status === 'want_to_read' || book.status === 'paused'
          ? 'currently_reading'
          : book.status;

        const readCycles = [...(book.readCycles || [])];
        if (isNowFinished) {
          const openIdx = readCycles.findIndex((c) => !c.finishedAt);
          if (openIdx >= 0) {
            readCycles[openIdx] = { ...readCycles[openIdx], finishedAt: date };
          } else {
            readCycles.push({
              id: uid('cyc'),
              startedAt: date,
              finishedAt: date,
              format: book.format,
              rating: book.rating,
            });
          }
        } else if (nextStatus === 'currently_reading' && !readCycles.some((c) => !c.finishedAt)) {
          readCycles.push({
            id: uid('cyc'),
            startedAt: date,
            format: book.format,
          });
        }

        updatedBook = {
          ...book,
          status: nextStatus,
          currentPage: nextPage,
          progressPercent: nextPercent,
          readCycles,
          updatedAt: nowIso,
        };

        const sessions = [...prev.sessions];
        if (inferredDelta > 0 || (opts.minutesRead && opts.minutesRead > 0)) {
          newSession = {
            id: uid('ses'),
            bookId,
            date,
            pagesRead: inferredDelta,
            minutesRead: opts.minutesRead,
            startPage: prevPage,
            endPage: nextPage,
            note: opts.note,
            createdAt: nowIso,
          };
          sessions.unshift(newSession);
        }

        const next: ShelfDataSnapshot = {
          ...prev,
          books: prev.books.map((b) => (b.id === bookId ? updatedBook! : b)),
          sessions,
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });

      if (updatedBook) {
        const b = updatedBook;
        runRemote(() => remoteSync.upsertBook(b));
      }
      if (newSession) {
        const s = newSession;
        runRemote(() => remoteSync.createSession(s));
      }
    },
    [persistLocal, runRemote]
  );

  // --- Custom Lists ---
  const upsertList = useCallback(
    (list: CustomList) => {
      const updated = { ...list, updatedAt: new Date().toISOString() };
      setData((prev) => {
        const exists = prev.lists.some((l) => l.id === updated.id);
        const lists = exists
          ? prev.lists.map((l) => (l.id === updated.id ? updated : l))
          : [...prev.lists, updated];
        const next = { ...prev, lists, updatedAt: updated.updatedAt };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertList(updated));
    },
    [persistLocal, runRemote]
  );

  const deleteList = useCallback(
    (listId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next = {
          ...prev,
          lists: prev.lists.filter((l) => l.id !== listId),
          books: prev.books.map((b) => ({
            ...b,
            listIds: b.listIds.filter((id) => id !== listId),
          })),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteList(listId));
    },
    [persistLocal, runRemote]
  );

  const toggleBookInList = useCallback(
    (bookId: string, listId: string) => {
      const nowIso = new Date().toISOString();
      let updatedList: CustomList | null = null;
      let updatedBook: BookEntry | null = null;

      setData((prev) => {
        const list = prev.lists.find((l) => l.id === listId);
        const book = prev.books.find((b) => b.id === bookId);
        if (!list || !book) return prev;

        const inList = list.bookIds.includes(bookId);
        updatedList = {
          ...list,
          bookIds: inList ? list.bookIds.filter((id) => id !== bookId) : [...list.bookIds, bookId],
          updatedAt: nowIso,
        };
        updatedBook = {
          ...book,
          listIds: inList
            ? book.listIds.filter((id) => id !== listId)
            : Array.from(new Set([...book.listIds, listId])),
          updatedAt: nowIso,
        };

        const next = {
          ...prev,
          lists: prev.lists.map((l) => (l.id === listId ? updatedList! : l)),
          books: prev.books.map((b) => (b.id === bookId ? updatedBook! : b)),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });

      if (updatedList) {
        const l = updatedList;
        runRemote(() => remoteSync.upsertList(l));
      }
      if (updatedBook) {
        const b = updatedBook;
        runRemote(() => remoteSync.upsertBook(b));
      }
    },
    [persistLocal, runRemote]
  );

  // --- Quotes ---
  const addQuote = useCallback(
    (quote: Omit<BookQuote, 'id' | 'createdAt'>) => {
      const entry: BookQuote = {
        ...quote,
        id: uid('qt'),
        createdAt: new Date().toISOString(),
      };
      setData((prev) => {
        const next = {
          ...prev,
          quotes: [entry, ...prev.quotes],
          updatedAt: entry.createdAt,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertQuote(entry));
    },
    [persistLocal, runRemote]
  );

  const deleteQuote = useCallback(
    (quoteId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next = {
          ...prev,
          quotes: prev.quotes.filter((q) => q.id !== quoteId),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteQuote(quoteId));
    },
    [persistLocal, runRemote]
  );

  // --- Sessions ---
  const deleteSession = useCallback(
    (sessionId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next = {
          ...prev,
          sessions: prev.sessions.filter((s) => s.id !== sessionId),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteSession(sessionId));
    },
    [persistLocal, runRemote]
  );

  // --- Annual Challenges ---
  const upsertAnnualChallenge = useCallback(
    (challenge: Omit<AnnualChallenge, 'id' | 'updatedAt'>) => {
      const updated: AnnualChallenge = {
        ...challenge,
        id: `chal-${challenge.year}`,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) => {
        const exists = prev.challenges.some((c) => c.year === updated.year);
        const challenges = exists
          ? prev.challenges.map((c) => (c.year === updated.year ? updated : c))
          : [...prev.challenges, updated].sort((a, b) => b.year - a.year);
        const next = { ...prev, challenges, updatedAt: updated.updatedAt };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertChallenge(updated));
    },
    [persistLocal, runRemote]
  );

  // --- Custom Challenges / Goals ---
  const upsertCustomChallenge = useCallback(
    (goal: CustomChallenge) => {
      const updated: CustomChallenge = {
        ...goal,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) => {
        const exists = prev.goals.some((g) => g.id === updated.id);
        const goals = exists
          ? prev.goals.map((g) => (g.id === updated.id ? updated : g))
          : [updated, ...prev.goals];
        const next = { ...prev, goals, updatedAt: updated.updatedAt };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertGoal(updated));
    },
    [persistLocal, runRemote]
  );

  const deleteCustomChallenge = useCallback(
    (goalId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next = {
          ...prev,
          goals: prev.goals.filter((g) => g.id !== goalId),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteGoal(goalId));
    },
    [persistLocal, runRemote]
  );

  // --- Monthly Recommendations (AI Agent Curated) ---
  const upsertRecommendation = useCallback(
    (rec: MonthlyRecommendation) => {
      const updated: MonthlyRecommendation = {
        ...rec,
        updatedAt: new Date().toISOString(),
      };
      setData((prev) => {
        const exists = prev.recommendations.some((r) => r.id === updated.id);
        const recommendations = exists
          ? prev.recommendations.map((r) => (r.id === updated.id ? updated : r))
          : [updated, ...prev.recommendations];
        const next = { ...prev, recommendations, updatedAt: updated.updatedAt };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.upsertRecommendation(updated));
    },
    [persistLocal, runRemote]
  );

  const updateRecommendationStatus = useCallback(
    (recId: string, status: RecommendationStatus, bookId?: string) => {
      const nowIso = new Date().toISOString();
      let updatedRec: MonthlyRecommendation | null = null;
      setData((prev) => {
        const existing = prev.recommendations.find((r) => r.id === recId);
        if (!existing) return prev;
        updatedRec = {
          ...existing,
          status,
          bookId: bookId ?? existing.bookId,
          updatedAt: nowIso,
        };
        const next = {
          ...prev,
          recommendations: prev.recommendations.map((r) => (r.id === recId ? updatedRec! : r)),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      if (updatedRec) {
        const r = updatedRec;
        runRemote(() => remoteSync.upsertRecommendation(r));
      }
    },
    [persistLocal, runRemote]
  );

  const deleteRecommendation = useCallback(
    (recId: string) => {
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const next = {
          ...prev,
          recommendations: prev.recommendations.filter((r) => r.id !== recId),
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });
      runRemote(() => remoteSync.deleteRecommendation(recId));
    },
    [persistLocal, runRemote]
  );

  /**
   * Accepts an agent recommendation directly onto the user's Shelf (Want to Read or Currently Reading),
   * links the created BookEntry ID, and marks the recommendation as accepted in Sheets.
   */
  const acceptRecommendation = useCallback(
    (rec: MonthlyRecommendation, status: ReadingStatus = 'want_to_read'): BookEntry => {
      const searchResult: BookSearchResult = {
        key: rec.isbn13 || `rec:${rec.id}`,
        source: 'open_library',
        title: rec.title,
        subtitle: rec.subtitle,
        authors: rec.authors.length > 0 ? rec.authors : ['Unknown Author'],
        isbn13: rec.isbn13,
        coverUrl: rec.coverUrl,
        description: rec.pitch,
        pageCount: rec.pageCount,
        publishedYear: rec.publishedYear,
        genres: rec.genres,
      };
      const created = addBookFromSearch(searchResult, {
        status,
        format: data.settings.defaultFormat || 'physical',
        owned: false,
      });
      // Attach personalized sourceNote + moodTags from the agent recommendation
      const enriched: BookEntry = {
        ...created,
        moodTags: rec.moodTags.length > 0 ? rec.moodTags : created.moodTags,
        sourceNote: rec.matchReason
          ? `${rec.sourceAgent || 'Agent Pick'} (${rec.month}): ${rec.matchReason}`
          : `${rec.sourceAgent || 'Agent Pick'} (${rec.month})`,
      };
      upsertBook(enriched);
      updateRecommendationStatus(rec.id, 'accepted', enriched.id);
      return enriched;
    },
    [
      addBookFromSearch,
      data.settings.defaultFormat,
      upsertBook,
      updateRecommendationStatus,
    ]
  );

  const importRecommendationsBatch = useCallback(
    (incoming: MonthlyRecommendation[], replaceMonth?: string) => {
      const nowIso = new Date().toISOString();
      const normalized = incoming.map((r, idx) => ({
        ...r,
        id: r.id || uid('rec'),
        priority: r.priority ?? idx + 1,
        status: r.status || ('suggested' as RecommendationStatus),
        createdAt: r.createdAt || nowIso,
        updatedAt: nowIso,
      }));

      setData((prev) => {
        const remaining = replaceMonth
          ? prev.recommendations.filter((r) => r.month !== replaceMonth)
          : prev.recommendations;
        const next = {
          ...prev,
          recommendations: [...normalized, ...remaining],
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });

      if (replaceMonth) {
        runRemote(() => remoteSync.replaceMonthRecommendations(replaceMonth, normalized));
      } else {
        runRemote(() => remoteSync.bulkImport({ recommendations: normalized }));
      }
      return normalized.length;
    },
    [persistLocal, runRemote]
  );

  // --- Settings ---
  const updateSettings = useCallback(
    (partial: Partial<ShelfSettings>) => {
      const nowIso = new Date().toISOString();
      let merged: ShelfSettings | null = null;
      setData((prev) => {
        merged = { ...prev.settings, ...partial };
        const next = { ...prev, settings: merged, updatedAt: nowIso };
        persistLocal(next);
        return next;
      });
      if (merged) {
        const s = merged;
        runRemote(() => remoteSync.updateSettings(s));
      }
    },
    [persistLocal, runRemote]
  );

  // --- Bulk Import (Goodreads CSV or JSON backup) ---
  const importBooksBatch = useCallback(
    (incomingBooks: BookEntry[]) => {
      const nowIso = new Date().toISOString();
      let newlyAdded: BookEntry[] = [];

      setData((prev) => {
        const existingSignatures = new Set(
          prev.books.map(
            (b) =>
              b.isbn13 ||
              `${b.title.toLowerCase().trim()}::${(b.authors[0] || '').toLowerCase().trim()}`
          )
        );
        newlyAdded = incomingBooks.filter((b) => {
          const sig =
            b.isbn13 ||
            `${b.title.toLowerCase().trim()}::${(b.authors[0] || '').toLowerCase().trim()}`;
          if (existingSignatures.has(sig)) return false;
          existingSignatures.add(sig);
          return true;
        });

        const next = {
          ...prev,
          books: [...newlyAdded, ...prev.books],
          updatedAt: nowIso,
        };
        persistLocal(next);
        return next;
      });

      if (newlyAdded.length > 0) {
        runRemote(() => remoteSync.bulkImport({ books: newlyAdded }));
      }
      return newlyAdded.length;
    },
    [persistLocal, runRemote]
  );

  const restoreSnapshot = useCallback(
    (snapshot: ShelfDataSnapshot) => {
      const normalized: ShelfDataSnapshot = {
        ...snapshot,
        updatedAt: new Date().toISOString(),
      };
      setData(normalized);
      persistLocal(normalized);
      runRemote(() => remoteSync.bulkImport(normalized));
    },
    [persistLocal, runRemote]
  );

  return {
    data,
    setData,
    syncMode,
    setSyncMode,
    syncStatus,
    syncError,
    isInitialLoading,
    refreshFromSheets,
    addBookFromSearch,
    upsertBook,
    deleteBook,
    logReadingProgress,
    upsertList,
    deleteList,
    toggleBookInList,
    addQuote,
    deleteQuote,
    deleteSession,
    upsertAnnualChallenge,
    upsertCustomChallenge,
    deleteCustomChallenge,
    upsertRecommendation,
    updateRecommendationStatus,
    deleteRecommendation,
    acceptRecommendation,
    importRecommendationsBatch,
    updateSettings,
    importBooksBatch,
    restoreSnapshot,
  };
}
