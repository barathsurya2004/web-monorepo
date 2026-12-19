import {
  AnnualChallenge,
  BookEntry,
  BookFormat,
  CustomChallenge,
  ReadingSession,
} from '../types';

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatShortDate(isoDate?: string): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Returns all finish events in a given year (supports re-reads!).
 * Each entry corresponds to a completed read cycle in that year, or fallback to book.updatedAt if finished with no dated cycle.
 */
export function getFinishedReadsForYear(
  books: BookEntry[],
  year: number
): Array<{ book: BookEntry; finishedAt: string; format: BookFormat; rating?: number }> {
  const yearPrefix = `${year}-`;
  const results: Array<{ book: BookEntry; finishedAt: string; format: BookFormat; rating?: number }> = [];

  for (const book of books) {
    const datedCycles = (book.readCycles || []).filter(
      (c) => c.finishedAt && c.finishedAt.startsWith(yearPrefix)
    );

    if (datedCycles.length > 0) {
      for (const cycle of datedCycles) {
        results.push({
          book,
          finishedAt: cycle.finishedAt!,
          format: cycle.format || book.format,
          rating: cycle.rating ?? book.rating,
        });
      }
    } else if (
      book.status === 'finished' &&
      book.readCycles.length === 0 &&
      book.updatedAt.startsWith(yearPrefix)
    ) {
      results.push({
        book,
        finishedAt: book.updatedAt.slice(0, 10),
        format: book.format,
        rating: book.rating,
      });
    }
  }

  return results.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export interface ChallengePaceSummary {
  year: number;
  booksCompleted: number;
  targetBooks: number;
  percentComplete: number;
  expectedByToday: number;
  deltaBooks: number; // positive = ahead, negative = behind
  paceStatus: 'ahead' | 'on_track' | 'behind' | 'completed' | 'upcoming';
  daysUntilStart: number;
  pagesReadThisYear: number;
  targetPages?: number;
  booksPerMonthNeeded: number;
  remainingBooks: number;
  daysLeftInYear: number;
}

export function computeChallengePace(
  books: BookEntry[],
  sessions: ReadingSession[],
  challenge: AnnualChallenge
): ChallengePaceSummary {
  const year = challenge.year;
  const finishedReads = getFinishedReadsForYear(books, year);
  const booksCompleted = finishedReads.length;
  const targetBooks = Math.max(1, challenge.targetBooks || 12);

  // Pages read: prefer logged sessions for the year if larger, otherwise sum finished book pages + current progress
  const sessionPages = sessions
    .filter((s) => s.date.startsWith(`${year}-`))
    .reduce((acc, s) => acc + (Number(s.pagesRead) || 0), 0);

  const finishedBookPages = finishedReads.reduce(
    (acc, r) => acc + (Number(r.book.pageCount) || 0),
    0
  );

  const pagesReadThisYear = Math.max(sessionPages, finishedBookPages);

  const now = new Date();
  const currentYear = now.getFullYear();
  const startOfYear = new Date(year, 0, 1);
  const endOfYear = new Date(year, 11, 31);
  const totalDays = Math.round((endOfYear.getTime() - startOfYear.getTime()) / 86400000) + 1;

  let dayOfYear: number;
  let daysUntilStart = 0;
  if (year < currentYear) {
    dayOfYear = totalDays;
  } else if (year > currentYear) {
    dayOfYear = 0;
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    daysUntilStart = Math.max(
      1,
      Math.ceil((startOfYear.getTime() - todayMidnight.getTime()) / 86400000)
    );
  } else {
    dayOfYear = Math.max(
      1,
      Math.floor((now.getTime() - startOfYear.getTime()) / 86400000) + 1
    );
  }

  const daysLeftInYear = Math.max(0, totalDays - dayOfYear);
  const expectedByToday = (targetBooks * dayOfYear) / totalDays;
  const deltaBooks = Math.round((booksCompleted - expectedByToday) * 10) / 10;
  const remainingBooks = Math.max(0, targetBooks - booksCompleted);
  const monthsRemaining = year > currentYear ? 12 : Math.max(0.25, daysLeftInYear / 30.4375);
  const booksPerMonthNeeded =
    remainingBooks === 0 ? 0 : Math.round((remainingBooks / monthsRemaining) * 10) / 10;

  let paceStatus: ChallengePaceSummary['paceStatus'];
  if (booksCompleted >= targetBooks) {
    paceStatus = 'completed';
  } else if (year > currentYear) {
    paceStatus = 'upcoming';
  } else if (deltaBooks >= 0.5) {
    paceStatus = 'ahead';
  } else if (deltaBooks <= -0.75) {
    paceStatus = 'behind';
  } else {
    paceStatus = 'on_track';
  }

  return {
    year,
    booksCompleted,
    targetBooks,
    percentComplete: Math.min(100, Math.round((booksCompleted / targetBooks) * 100)),
    expectedByToday: Math.round(expectedByToday * 10) / 10,
    deltaBooks,
    paceStatus,
    daysUntilStart,
    pagesReadThisYear,
    targetPages: challenge.targetPages,
    booksPerMonthNeeded,
    remainingBooks,
    daysLeftInYear,
  };
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalActiveDays: number;
  pagesToday: number;
  minutesToday: number;
  pagesThisWeek: number;
}

export function computeReadingStreak(sessions: ReadingSession[]): StreakStats {
  const byDate = new Map<string, { pages: number; minutes: number }>();
  for (const s of sessions) {
    if (!s.date) continue;
    const key = s.date.slice(0, 10);
    const prev = byDate.get(key) || { pages: 0, minutes: 0 };
    byDate.set(key, {
      pages: prev.pages + (Number(s.pagesRead) || 0),
      minutes: prev.minutes + (Number(s.minutesRead) || 0),
    });
  }

  const today = todayIsoDate();
  const todayStats = byDate.get(today) || { pages: 0, minutes: 0 };

  // Last 7 days pages
  let pagesThisWeek = 0;
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    pagesThisWeek += byDate.get(iso)?.pages || 0;
  }

  // Active dates (pages > 0 or minutes > 0)
  const activeDates = Array.from(byDate.entries())
    .filter(([, val]) => val.pages > 0 || val.minutes > 0)
    .map(([date]) => date)
    .sort();

  const activeSet = new Set(activeDates);

  // Current streak (counts from today or yesterday if today not logged yet)
  let currentStreak = 0;
  const cursor = new Date();
  const cursorIso = () =>
    `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;

  if (!activeSet.has(cursorIso())) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeSet.has(cursorIso())) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak
  let longestStreak = 0;
  let running = 0;
  let prevTime: number | null = null;
  for (const dateStr of activeDates) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const t = Date.UTC(y, m - 1, d);
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      running++;
    } else {
      running = 1;
    }
    if (running > longestStreak) longestStreak = running;
    prevTime = t;
  }

  return {
    currentStreak,
    longestStreak,
    totalActiveDays: activeDates.length,
    pagesToday: todayStats.pages,
    minutesToday: todayStats.minutes,
    pagesThisWeek,
  };
}

export interface HeatmapDay {
  date: string;
  pages: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function buildReadingHeatmap(sessions: ReadingSession[], weeks = 20): HeatmapDay[] {
  const byDate = new Map<string, { pages: number; minutes: number }>();
  for (const s of sessions) {
    if (!s.date) continue;
    const key = s.date.slice(0, 10);
    const prev = byDate.get(key) || { pages: 0, minutes: 0 };
    byDate.set(key, {
      pages: prev.pages + (Number(s.pagesRead) || 0),
      minutes: prev.minutes + (Number(s.minutesRead) || 0),
    });
  }

  const totalDays = weeks * 7;
  const today = new Date();
  const days: HeatmapDay[] = [];

  for (let i = totalDays - 1; i >= 0; i--) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - i);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const entry = byDate.get(iso) || { pages: 0, minutes: 0 };
    const score = entry.pages + Math.round(entry.minutes * 0.6);

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (score >= 60) level = 4;
    else if (score >= 35) level = 3;
    else if (score >= 15) level = 2;
    else if (score > 0) level = 1;

    days.push({
      date: iso,
      pages: entry.pages,
      minutes: entry.minutes,
      level,
    });
  }

  return days;
}

/**
 * Evaluates a CustomChallenge (either rule-based auto-matching or prompt checklist).
 */
export function evaluateCustomChallenge(
  challenge: CustomChallenge,
  books: BookEntry[]
): { completed: number; target: number; matchingBooks: BookEntry[]; percent: number } {
  if (challenge.type === 'prompts') {
    const prompts = challenge.prompts || [];
    const filled = prompts.filter((p) => Boolean(p.bookId));
    const bookMap = new Map(books.map((b) => [b.id, b]));
    const matchingBooks = filled
      .map((p) => (p.bookId ? bookMap.get(p.bookId) : undefined))
      .filter((b): b is BookEntry => Boolean(b));
    const target = Math.max(1, prompts.length);
    return {
      completed: filled.length,
      target: prompts.length,
      matchingBooks,
      percent: Math.min(100, Math.round((filled.length / target) * 100)),
    };
  }

  // Rule-based auto tracking across books finished in challenge.year
  const rule = challenge.rule;
  if (!rule) {
    return { completed: 0, target: 1, matchingBooks: [], percent: 0 };
  }

  const finishedReads = getFinishedReadsForYear(books, challenge.year);
  const seenIds = new Set<string>();
  const matchingBooks: BookEntry[] = [];

  for (const read of finishedReads) {
    const b = read.book;
    if (seenIds.has(b.id)) continue;

    if (rule.genreIncludes) {
      const needle = rule.genreIncludes.toLowerCase();
      const hasGenre = b.genres.some((g) => g.toLowerCase().includes(needle));
      if (!hasGenre) continue;
    }
    if (rule.moodIncludes) {
      const needle = rule.moodIncludes.toLowerCase();
      const hasMood = b.moodTags.some((m) => m.toLowerCase().includes(needle));
      if (!hasMood) continue;
    }
    if (rule.minPages && (b.pageCount || 0) < rule.minPages) continue;
    if (rule.maxPages && (b.pageCount || 99999) > rule.maxPages) continue;
    if (rule.maxPublishedYear && (b.publishedYear || 9999) > rule.maxPublishedYear) continue;
    if (rule.minPublishedYear && (b.publishedYear || 0) < rule.minPublishedYear) continue;
    if (rule.format && read.format !== rule.format) continue;
    if (rule.ownedOnly && !b.owned) continue;

    seenIds.add(b.id);
    matchingBooks.push(b);
  }

  const target = Math.max(1, rule.targetCount || 1);
  return {
    completed: matchingBooks.length,
    target,
    matchingBooks,
    percent: Math.min(100, Math.round((matchingBooks.length / target) * 100)),
  };
}

export interface YearlyInsights {
  year: number;
  booksFinished: number;
  totalPages: number;
  averageRating: number | null;
  averagePages: number;
  monthlyBooks: number[]; // length 12
  monthlyPages: number[]; // length 12
  ratingBuckets: Array<{ label: string; value: number; count: number }>;
  genreBreakdown: Array<{ genre: string; count: number }>;
  formatBreakdown: Array<{ format: BookFormat; count: number }>;
  moodBreakdown: Array<{ mood: string; count: number }>;
  longestBook?: BookEntry;
  shortestBook?: BookEntry;
  highestRatedBooks: BookEntry[];
  uniqueAuthors: number;
}

export function computeYearlyInsights(
  books: BookEntry[],
  sessions: ReadingSession[],
  year: number
): YearlyInsights {
  const finished = getFinishedReadsForYear(books, year);
  const monthlyBooks = Array(12).fill(0);
  const monthlyPages = Array(12).fill(0);

  const genreCounts = new Map<string, number>();
  const moodCounts = new Map<string, number>();
  const formatCounts: Record<BookFormat, number> = {
    physical: 0,
    ebook: 0,
    audiobook: 0,
  };
  const authorSet = new Set<string>();

  const ratings: number[] = [];
  let totalFinishedPages = 0;

  for (const item of finished) {
    const monthIdx = Math.max(0, Math.min(11, Number(item.finishedAt.slice(5, 7)) - 1));
    monthlyBooks[monthIdx]++;
    const pages = Number(item.book.pageCount) || 0;
    totalFinishedPages += pages;

    formatCounts[item.format] = (formatCounts[item.format] || 0) + 1;

    if (item.rating && item.rating > 0) {
      ratings.push(item.rating);
    }

    for (const g of item.book.genres) {
      genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
    }
    for (const m of item.book.moodTags) {
      moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
    }
    for (const a of item.book.authors) {
      authorSet.add(a.toLowerCase());
    }
  }

  // Monthly pages from sessions if available, else attribute finished book pages to finish month
  const yearSessions = sessions.filter((s) => s.date.startsWith(`${year}-`));
  if (yearSessions.length > 0) {
    for (const s of yearSessions) {
      const mIdx = Math.max(0, Math.min(11, Number(s.date.slice(5, 7)) - 1));
      monthlyPages[mIdx] += Number(s.pagesRead) || 0;
    }
  } else {
    for (const item of finished) {
      const mIdx = Math.max(0, Math.min(11, Number(item.finishedAt.slice(5, 7)) - 1));
      monthlyPages[mIdx] += Number(item.book.pageCount) || 0;
    }
  }

  const totalSessionPages = yearSessions.reduce((acc, s) => acc + (Number(s.pagesRead) || 0), 0);
  const totalPages = Math.max(totalSessionPages, totalFinishedPages);

  // Rating buckets (1★ to 5★ in 0.5 steps grouped nicely into 5 buckets or half-star)
  const bucketDefs = [
    { label: '5 ★', min: 4.75, max: 5.01, value: 5 },
    { label: '4–4.5 ★', min: 3.75, max: 4.74, value: 4 },
    { label: '3–3.5 ★', min: 2.75, max: 3.74, value: 3 },
    { label: '2–2.5 ★', min: 1.75, max: 2.74, value: 2 },
    { label: '≤ 1.5 ★', min: 0.1, max: 1.74, value: 1 },
  ];
  const ratingBuckets = bucketDefs.map((b) => ({
    label: b.label,
    value: b.value,
    count: ratings.filter((r) => r >= b.min && r <= b.max).length,
  }));

  const booksWithPages = finished
    .map((f) => f.book)
    .filter((b) => (b.pageCount || 0) > 0);

  const longestBook =
    booksWithPages.length > 0
      ? booksWithPages.reduce((best, b) => ((b.pageCount || 0) > (best.pageCount || 0) ? b : best))
      : undefined;

  const shortestBook =
    booksWithPages.length > 0
      ? booksWithPages.reduce((best, b) => ((b.pageCount || 0) < (best.pageCount || 0) ? b : best))
      : undefined;

  const highestRatedBooks = Array.from(
    new Map(
      finished
        .filter((f) => (f.rating || 0) >= 4.5)
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))
        .map((f) => [f.book.id, f.book])
    ).values()
  ).slice(0, 6);

  return {
    year,
    booksFinished: finished.length,
    totalPages,
    averageRating:
      ratings.length > 0
        ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100
        : null,
    averagePages:
      booksWithPages.length > 0
        ? Math.round(
            booksWithPages.reduce((acc, b) => acc + (b.pageCount || 0), 0) / booksWithPages.length
          )
        : 0,
    monthlyBooks,
    monthlyPages,
    ratingBuckets,
    genreBreakdown: Array.from(genreCounts.entries())
      .map(([genre, count]) => ({ genre, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    formatBreakdown: (['physical', 'ebook', 'audiobook'] as BookFormat[]).map((format) => ({
      format,
      count: formatCounts[format],
    })),
    moodBreakdown: Array.from(moodCounts.entries())
      .map(([mood, count]) => ({ mood, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    longestBook,
    shortestBook,
    highestRatedBooks,
    uniqueAuthors: authorSet.size,
  };
}
