import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  BookPlus,
  Flame,
  Plus,
  Quote,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveTab,
  AnnualChallenge,
  BookEntry,
  BookQuote,
  MonthlyRecommendation,
  ReadingSession,
  ReadingStatus,
} from '../types';
import {
  buildReadingHeatmap,
  computeChallengePace,
  computeReadingStreak,
  currentMonthKey,
  formatMonthLabel,
  getFinishedReadsForYear,
} from '../utils/analytics';
import { getOpenLibraryCoverUrl } from '../utils/isbn';
import { BookCover } from '../components/BookCover';
import { StarRating } from '../components/StarRating';

interface DashboardViewProps {
  userName: string;
  books: BookEntry[];
  sessions: ReadingSession[];
  quotes: BookQuote[];
  challenges: AnnualChallenge[];
  recommendations: MonthlyRecommendation[];
  onOpenSearch: () => void;
  onSelectBook: (book: BookEntry) => void;
  onOpenProgress: (book: BookEntry) => void;
  onAcceptRecommendation: (rec: MonthlyRecommendation, status: ReadingStatus) => BookEntry;
  onNavigate: (tab: ActiveTab) => void;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-parchment-200 dark:bg-espresso-800',
  1: 'bg-[#EED3C5] dark:bg-[#4F2D22]',
  2: 'bg-[#DF9E86] dark:bg-[#7A3F2D]',
  3: 'bg-[#C96C50] dark:bg-[#A85038]',
  4: 'bg-terracotta dark:bg-terracotta-light',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName,
  books,
  sessions,
  quotes,
  challenges,
  recommendations,
  onOpenSearch,
  onSelectBook,
  onOpenProgress,
  onAcceptRecommendation,
  onNavigate,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const nextYear = currentYear + 1;
  const [challengeYear, setChallengeYear] = useState<number>(
    now.getMonth() === 11 ? nextYear : currentYear
  );

  const activeChallenge: AnnualChallenge = challenges.find((c) => c.year === challengeYear) || {
    id: `chal-${challengeYear}`,
    year: challengeYear,
    targetBooks: 24,
    targetPages: 8000,
    dailyPagesGoal: 25,
    updatedAt: new Date().toISOString(),
  };

  const pace = computeChallengePace(books, sessions, activeChallenge);
  const streak = computeReadingStreak(sessions);
  const heatmap = buildReadingHeatmap(sessions, 18);

  const thisMonth = currentMonthKey();
  const activeMonthPicks = recommendations
    .filter((r) => r.status === 'suggested' || r.status === 'saved_for_later')
    .sort((a, b) => {
      // Prioritize current month, then latest month, then priority
      const aCurr = a.month === thisMonth ? 0 : 1;
      const bCurr = b.month === thisMonth ? 0 : 1;
      if (aCurr !== bCurr) return aCurr - bCurr;
      if (a.month !== b.month) return b.month.localeCompare(a.month);
      return (a.priority ?? 99) - (b.priority ?? 99);
    })
    .slice(0, 3);
  const spotlightMonthLabel = activeMonthPicks[0]?.month
    ? formatMonthLabel(activeMonthPicks[0].month)
    : formatMonthLabel(thisMonth);

  const currentlyReading = books.filter((b) => b.status === 'currently_reading');
  const wantToRead = books.filter((b) => b.status === 'want_to_read').slice(0, 6);
  const recentlyFinished = getFinishedReadsForYear(books, currentYear).slice(0, 5);
  const randomQuote = quotes.length > 0 ? quotes[0] : null;
  const quoteBook = randomQuote ? books.find((b) => b.id === randomQuote.bookId) : null;

  // Ring geometry
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - pace.percentComplete / 100);

  const dailyGoal = activeChallenge.dailyPagesGoal || 25;
  const dailyPct = Math.min(100, Math.round((streak.pagesToday / dailyGoal) * 100));

  return (
    <div className="space-y-6 animate-fadeUp">
      {/* Warm Editorial Hero Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terracotta dark:text-terracotta-light font-semibold">
            {new Date().toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight mt-0.5">
            {getGreeting()}, {userName}.
          </h1>
          <p className="text-sm text-ink-muted dark:text-[#A89989] mt-1">
            {currentlyReading.length > 0
              ? `You have ${currentlyReading.length} ${currentlyReading.length === 1 ? 'book' : 'books'} open on your desk.`
              : 'Your reading desk is clear — pick up something new today.'}
          </p>
        </div>
        <button type="button" onClick={onOpenSearch} className="shelf-btn-primary shrink-0">
          <BookPlus className="w-4 h-4" />
          <span>Search & Add Book</span>
        </button>
      </div>

      {/* Top Grid: Currently Reading + Annual Challenge Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Currently Reading (2 cols) */}
        <section className="lg:col-span-2 shelf-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-terracotta dark:text-terracotta-light" />
              <h2 className="font-serif text-lg font-bold">Currently Reading</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline inline-flex items-center gap-1"
            >
              All Shelves <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {currentlyReading.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-parchment-400 dark:border-espresso-700 p-8 text-center space-y-3">
              <p className="font-serif text-lg font-medium text-ink-muted dark:text-[#C5B7A7]">
                Nothing on your nightstand yet
              </p>
              <p className="text-xs text-ink-soft max-w-xs mx-auto">
                Search by title or ISBN to start tracking pages, streaks, and favorite quotes.
              </p>
              <button type="button" onClick={onOpenSearch} className="shelf-btn-secondary text-xs">
                <Plus className="w-3.5 h-3.5" /> Find Your Next Read
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {currentlyReading.map((book) => (
                <div
                  key={book.id}
                  className="p-4 rounded-2xl bg-parchment-100/70 dark:bg-espresso-850 border border-parchment-300/70 dark:border-espresso-700/70 flex gap-4 group hover:border-terracotta/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectBook(book)}
                    className="shrink-0 hover:scale-[1.03] transition-transform"
                  >
                    <BookCover
                      title={book.title}
                      author={book.authors[0]}
                      coverUrl={book.coverUrl}
                      size="md"
                    />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectBook(book)}
                        className="text-left block w-full"
                      >
                        <h3 className="font-serif font-bold text-base leading-snug line-clamp-2 group-hover:text-terracotta dark:group-hover:text-terracotta-light transition-colors">
                          {book.title}
                        </h3>
                        <p className="text-xs text-ink-muted dark:text-[#A89989] truncate mt-0.5">
                          {book.authors.join(', ')}
                        </p>
                      </button>
                    </div>

                    <div className="space-y-2 mt-3">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="font-semibold text-terracotta dark:text-terracotta-light">
                          {book.progressPercent}%
                        </span>
                        <span className="text-ink-soft">
                          {book.pageCount
                            ? `p. ${book.currentPage} / ${book.pageCount}`
                            : `${book.currentPage} pages`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-parchment-300/80 dark:bg-espresso-700 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-terracotta to-amberbook transition-all duration-300"
                          style={{ width: `${Math.max(3, book.progressPercent)}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProgress(book)}
                        className="w-full py-1.5 rounded-lg bg-parchment-50 dark:bg-espresso-900 hover:bg-terracotta hover:text-white border border-parchment-300 dark:border-espresso-700 text-xs font-semibold transition-colors"
                      >
                        Log Progress
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Annual Challenge Progress Ring */}
        <section className="shelf-card p-5 flex flex-col justify-between hover:border-terracotta/40 transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-amberbook dark:text-amberbook-light" />
              <h2 className="font-serif text-lg font-bold">{challengeYear} Challenge</h2>
            </div>
            <div className="flex items-center gap-1">
              {now.getMonth() === 11 && (
                <button
                  type="button"
                  onClick={() =>
                    setChallengeYear((y) => (y === nextYear ? currentYear : nextYear))
                  }
                  className="px-2 py-0.5 rounded-md bg-parchment-200 dark:bg-espresso-800 text-[10px] font-mono text-ink-muted hover:text-terracotta"
                  title="Switch between 2027 and 2026 challenge"
                >
                  {challengeYear === nextYear ? `${currentYear}` : `${nextYear} ✦`}
                </button>
              )}
              <span
                className={`shelf-pill text-[11px] font-mono font-semibold ${
                  pace.paceStatus === 'completed' || pace.paceStatus === 'ahead'
                    ? 'bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light'
                    : pace.paceStatus === 'behind'
                    ? 'bg-terracotta-soft dark:bg-terracotta/20 text-terracotta dark:text-terracotta-light'
                    : 'bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light'
                }`}
              >
                {pace.paceStatus === 'upcoming'
                  ? `In ${pace.daysUntilStart}d`
                  : pace.paceStatus === 'completed'
                  ? 'Goal Met!'
                  : pace.paceStatus === 'ahead'
                  ? `${Math.abs(pace.deltaBooks)} ahead`
                  : pace.paceStatus === 'behind'
                  ? `${Math.abs(pace.deltaBooks)} behind`
                  : 'On track'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('challenges')}
            className="flex items-center justify-center py-4 group"
          >
            <div className="relative w-32 h-32 flex items-center justify-center group-hover:scale-[1.03] transition-transform">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  className="text-parchment-200 dark:text-espresso-800"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="text-terracotta dark:text-terracotta-light transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-serif text-2xl font-bold leading-none">
                  {pace.booksCompleted}
                  <span className="text-sm font-normal text-ink-soft">/{pace.targetBooks}</span>
                </span>
                <span className="text-[10px] font-mono uppercase tracking-wider text-ink-soft mt-1">
                  books
                </span>
              </div>
            </div>
          </button>

          <div className="space-y-1.5 pt-2 border-t border-parchment-300/70 dark:border-espresso-700/70 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-ink-muted dark:text-[#A89989]">Pages read</span>
              <span className="font-mono font-semibold">
                {pace.pagesReadThisYear.toLocaleString()}
                {pace.targetPages ? ` / ${pace.targetPages.toLocaleString()}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-muted dark:text-[#A89989]">
                {pace.paceStatus === 'upcoming' ? 'Target pace' : 'Pace needed'}
              </span>
              <span className="font-mono font-semibold">
                {pace.remainingBooks === 0
                  ? 'Done!'
                  : `${pace.booksPerMonthNeeded} books / mo`}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Curated Monthly Recommendations Spotlight */}
      <section className="shelf-card p-5 space-y-4 bg-gradient-to-r from-parchment-50 via-parchment-50 to-terracotta-soft/25 dark:from-espresso-900 dark:via-espresso-900 dark:to-terracotta/10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-terracotta dark:text-terracotta-light" />
            <h2 className="font-serif text-lg font-bold">
              Curated For You · {spotlightMonthLabel}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('challenges')}
            className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline inline-flex items-center gap-1"
          >
            All Picks & Agent Sync <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {activeMonthPicks.length === 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-parchment-100/80 dark:bg-espresso-850 border border-dashed border-parchment-400 dark:border-espresso-700 text-xs">
            <p className="text-ink-muted dark:text-[#B9AA9A]">
              No picks in your <code className="font-mono">Recommendations</code> sheet for{' '}
              {spotlightMonthLabel} yet. Point your curator agent at{' '}
              <code className="font-mono">?action=agent_context</code> to populate personalized monthly picks here!
            </p>
            <button
              type="button"
              onClick={() => onNavigate('challenges')}
              className="shelf-btn-secondary py-1.5 px-3 text-xs shrink-0"
            >
              Configure Picks
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {activeMonthPicks.map((rec) => {
              const cover =
                rec.coverUrl ||
                (rec.isbn13 ? getOpenLibraryCoverUrl(rec.isbn13, 'L') : undefined);
              return (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-2xl bg-parchment-50/90 dark:bg-espresso-850 border border-parchment-300/80 dark:border-espresso-700/80 flex flex-col justify-between gap-3"
                >
                  <div className="flex gap-3">
                    <BookCover
                      title={rec.title}
                      author={rec.authors[0]}
                      coverUrl={cover}
                      size="sm"
                    />
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-serif font-bold text-sm leading-snug line-clamp-2">
                        {rec.title}
                      </h3>
                      <p className="text-[11px] text-ink-soft truncate">
                        {rec.authors.join(', ')}
                      </p>
                      {rec.matchedChallenge && (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light text-[10px] font-semibold">
                          {rec.matchedChallenge}
                        </span>
                      )}
                    </div>
                  </div>
                  {(rec.matchReason || rec.pitch) && (
                    <p className="text-[11px] text-ink-muted dark:text-[#C5B7A7] line-clamp-2 leading-relaxed">
                      {rec.matchReason || rec.pitch}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onAcceptRecommendation(rec, 'want_to_read')}
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-terracotta hover:bg-terracotta-hover text-white text-[11px] font-semibold transition-colors"
                    >
                      + Want to Read
                    </button>
                    <button
                      type="button"
                      onClick={() => onAcceptRecommendation(rec, 'currently_reading')}
                      className="py-1.5 px-2.5 rounded-lg bg-parchment-200 dark:bg-espresso-800 hover:bg-parchment-300 dark:hover:bg-espresso-700 text-[11px] font-semibold"
                    >
                      Start
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Middle Row: Daily Reading Streak & Heatmap + Featured Quote */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 shelf-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-terracotta dark:text-terracotta-light" />
              <h2 className="font-serif text-lg font-bold">Reading Habit & Streak</h2>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span>
                <strong className="text-terracotta dark:text-terracotta-light text-sm">
                  {streak.currentStreak}d
                </strong>{' '}
                streak
              </span>
              <span className="text-ink-soft">
                Best: <strong className="text-ink dark:text-[#F5EDE2]">{streak.longestStreak}d</strong>
              </span>
              <span className="text-ink-soft">
                7d: <strong className="text-ink dark:text-[#F5EDE2]">{streak.pagesThisWeek}p</strong>
              </span>
            </div>
          </div>

          {/* Today's Habit Goal Bar */}
          <div className="p-3.5 rounded-xl bg-parchment-100/80 dark:bg-espresso-850 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs">
              <TrendingUp className="w-4 h-4 text-sage dark:text-sage-light shrink-0" />
              <span>
                Today: <strong className="font-mono">{streak.pagesToday}</strong> /{' '}
                <span className="font-mono">{dailyGoal}</span> pages
                {streak.minutesToday > 0 && ` • ${streak.minutesToday} min`}
              </span>
            </div>
            <div className="flex-1 max-w-xs h-2 rounded-full bg-parchment-300 dark:bg-espresso-700 overflow-hidden">
              <div
                className="h-full rounded-full bg-sage dark:bg-sage-light transition-all duration-300"
                style={{ width: `${dailyPct}%` }}
              />
            </div>
          </div>

          {/* Heatmap Grid */}
          <div className="overflow-x-auto pb-1">
            <div
              className="grid grid-flow-col gap-1.5"
              style={{ gridTemplateRows: 'repeat(7, minmax(0, 1fr))' }}
            >
              {heatmap.map((day) => (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.pages} pages${day.minutes ? `, ${day.minutes} min` : ''}`}
                  className={`w-3.5 h-3.5 rounded-[4px] ${HEATMAP_COLORS[day.level]} transition-transform hover:scale-125`}
                />
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-soft">
            <span>Last 18 weeks</span>
            <div className="flex items-center gap-1">
              <span>Less</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span key={lvl} className={`w-2.5 h-2.5 rounded-[3px] ${HEATMAP_COLORS[lvl]}`} />
              ))}
              <span>More</span>
            </div>
          </div>
        </section>

        {/* Favorite / Latest Quote Card */}
        <section className="shelf-card p-5 flex flex-col justify-between bg-gradient-to-br from-parchment-50 to-parchment-200/40 dark:from-espresso-900 dark:to-espresso-850">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Quote className="w-4 h-4 text-amberbook dark:text-amberbook-light" />
              <h2 className="font-serif text-lg font-bold">From Your Margin Notes</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('quotes')}
              className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline"
            >
              Journal
            </button>
          </div>

          {randomQuote ? (
            <div className="my-4 space-y-3">
              <blockquote className="font-serif italic text-base leading-relaxed text-ink dark:text-[#F5EDE2]">
                “{randomQuote.text}”
              </blockquote>
              <div className="text-xs text-ink-muted dark:text-[#A89989]">
                — <span className="font-semibold">{quoteBook?.title || 'Saved Book'}</span>
                {randomQuote.page && <span className="font-mono"> · p. {randomQuote.page}</span>}
              </div>
            </div>
          ) : (
            <div className="my-6 text-center space-y-2">
              <Sparkles className="w-6 h-6 mx-auto text-amberbook/70" />
              <p className="font-serif italic text-sm text-ink-muted dark:text-[#A89989]">
                “A room without books is like a body without a soul.”
              </p>
              <p className="text-[11px] text-ink-soft">
                Save your favorite passages inside any book to see them here.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-parchment-300/70 dark:border-espresso-700/70 flex items-center justify-between text-xs text-ink-soft font-mono">
            <span>{quotes.length} saved quotes</span>
            <span>{books.length} books total</span>
          </div>
        </section>
      </div>

      {/* Bottom Row: Recently Finished & Up Next */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Up Next Queue */}
        <section className="shelf-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold">Up Next (Want to Read)</h2>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline"
            >
              View TBR
            </button>
          </div>
          {wantToRead.length === 0 ? (
            <p className="text-xs text-ink-soft py-4">
              Your Want to Read list is empty. Search for a book to queue it up!
            </p>
          ) : (
            <div className="flex gap-3.5 overflow-x-auto pb-2">
              {wantToRead.map((book) => (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => onSelectBook(book)}
                  className="w-24 shrink-0 text-left group space-y-1.5"
                >
                  <BookCover
                    title={book.title}
                    author={book.authors[0]}
                    coverUrl={book.coverUrl}
                    size="md"
                    className="group-hover:-translate-y-1 transition-transform"
                  />
                  <p className="text-xs font-semibold line-clamp-1 group-hover:text-terracotta dark:group-hover:text-terracotta-light">
                    {book.title}
                  </p>
                  <p className="text-[11px] text-ink-soft truncate">{book.authors[0]}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recently Finished */}
        <section className="shelf-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold">Finished in {currentYear}</h2>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline"
            >
              Year Insights
            </button>
          </div>
          {recentlyFinished.length === 0 ? (
            <p className="text-xs text-ink-soft py-4">
              Books you finish in {currentYear} will appear here with your ratings.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentlyFinished.map((item, idx) => (
                <button
                  key={`${item.book.id}-${idx}`}
                  type="button"
                  onClick={() => onSelectBook(item.book)}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-parchment-200/60 dark:hover:bg-espresso-800 transition-colors text-left"
                >
                  <BookCover
                    title={item.book.title}
                    author={item.book.authors[0]}
                    coverUrl={item.book.coverUrl}
                    size="xs"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-serif font-semibold text-sm truncate">{item.book.title}</p>
                    <p className="text-xs text-ink-soft truncate">{item.book.authors[0]}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {item.rating ? (
                      <StarRating value={item.rating} readonly size="xs" showNumeric />
                    ) : (
                      <span className="text-[11px] font-mono text-ink-soft">Unrated</span>
                    )}
                    <p className="text-[10px] font-mono text-ink-soft mt-0.5">{item.finishedAt}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
