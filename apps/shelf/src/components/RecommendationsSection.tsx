import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  BookPlus,
  Bot,
  Check,
  Copy,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AnnualChallenge,
  BookEntry,
  BookQuote,
  CustomChallenge,
  MonthlyRecommendation,
  ReadingStatus,
  RecommendationStatus,
} from '../types';
import { currentMonthKey, formatMonthLabel } from '../utils/analytics';
import { getOpenLibraryCoverUrl } from '../utils/isbn';
import { getAppsScriptUrl } from '../services/storage';
import { BookCover } from './BookCover';

interface RecommendationsSectionProps {
  books: BookEntry[];
  quotes: BookQuote[];
  challenges: AnnualChallenge[];
  goals: CustomChallenge[];
  recommendations: MonthlyRecommendation[];
  onAccept: (rec: MonthlyRecommendation, status: ReadingStatus) => BookEntry;
  onUpdateStatus: (recId: string, status: RecommendationStatus) => void;
  onDelete: (recId: string) => void;
  onImportBatch: (incoming: MonthlyRecommendation[], replaceMonth?: string) => number;
  onSelectBook: (book: BookEntry) => void;
}

function getNextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const next = new Date(y, m, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

export const RecommendationsSection: React.FC<RecommendationsSectionProps> = ({
  books,
  quotes,
  challenges,
  goals,
  recommendations,
  onAccept,
  onUpdateStatus,
  onDelete,
  onImportBatch,
  onSelectBook,
}) => {
  const thisMonth = currentMonthKey();
  const nextMonth = getNextMonthKey(thisMonth);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([thisMonth, nextMonth]);
    recommendations.forEach((r) => {
      if (r.month) set.add(r.month);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [recommendations, thisMonth, nextMonth]);

  // Default to the latest month that has recommendations, else current month
  const defaultMonth = useMemo(() => {
    const withPicks = availableMonths.find((m) =>
      recommendations.some((r) => r.month === m && r.status !== 'dismissed')
    );
    return withPicks || thisMonth;
  }, [availableMonths, recommendations, thisMonth]);

  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [showDismissed, setShowDismissed] = useState(false);
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [copiedProfile, setCopiedProfile] = useState(false);

  const monthRecs = useMemo(() => {
    return recommendations
      .filter((r) => r.month === selectedMonth)
      .filter((r) => showDismissed || r.status !== 'dismissed')
      .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
  }, [recommendations, selectedMonth, showDismissed]);

  const dismissedCount = useMemo(
    () =>
      recommendations.filter((r) => r.month === selectedMonth && r.status === 'dismissed').length,
    [recommendations, selectedMonth]
  );

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const handleCopyAgentProfile = () => {
    const payload = {
      targetMonth: selectedMonth,
      lovedBooks: books
        .filter((b) => (b.rating || 0) >= 4)
        .map((b) => ({
          title: b.title,
          authors: b.authors,
          rating: b.rating,
          genres: b.genres,
          moodTags: b.moodTags,
          review: b.review,
        })),
      currentlyReading: books
        .filter((b) => b.status === 'currently_reading')
        .map((b) => ({ title: b.title, authors: b.authors })),
      wantToRead: books
        .filter((b) => b.status === 'want_to_read')
        .map((b) => ({ title: b.title, authors: b.authors })),
      finishedTitles: books
        .filter((b) => b.status === 'finished')
        .map((b) => b.title),
      activeChallenges: challenges,
      customGoals: goals,
      favoriteQuotes: quotes.slice(0, 8).map((q) => q.text),
      outputFormatExample: [
        {
          title: 'Book Title',
          authors: ['Author Name'],
          isbn13: '9780000000000',
          pageCount: 320,
          publishedYear: 2022,
          genres: ['Sci-Fi'],
          moodTags: ['Thought-provoking'],
          pitch: 'One crisp sentence on what makes this book compelling.',
          matchReason: 'Why it specifically matches your history and ratings.',
          matchedChallenge: '2027 Reading Challenge',
          sourceAgent: 'Shelf Curator Agent',
        },
      ],
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
    setCopiedProfile(true);
    setTimeout(() => setCopiedProfile(false), 1800);
  };

  const handleImportAgentJson = (e: React.FormEvent) => {
    e.preventDefault();
    setImportFeedback(null);
    try {
      const parsed = JSON.parse(jsonInput);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.recommendations)
        ? parsed.recommendations
        : null;
      if (!list || list.length === 0) {
        throw new Error('Expected a JSON array of book recommendations.');
      }

      const nowIso = new Date().toISOString();
      const mapped: MonthlyRecommendation[] = list
        .filter((item: any) => item && item.title)
        .map((item: any, idx: number) => {
          const isbn13 = item.isbn13 ? String(item.isbn13).replace(/[^0-9X]/gi, '') : undefined;
          return {
            id: item.id || `rec-${Date.now().toString(36)}-${idx}`,
            month: String(item.month || selectedMonth).slice(0, 7),
            title: String(item.title).trim(),
            subtitle: item.subtitle ? String(item.subtitle) : undefined,
            authors: Array.isArray(item.authors)
              ? item.authors.map(String)
              : item.author
              ? [String(item.author)]
              : ['Unknown Author'],
            isbn13,
            coverUrl:
              item.coverUrl ||
              (isbn13 ? getOpenLibraryCoverUrl(isbn13, 'L') : undefined),
            pageCount: item.pageCount ? Number(item.pageCount) : undefined,
            publishedYear: item.publishedYear ? Number(item.publishedYear) : undefined,
            genres: Array.isArray(item.genres) ? item.genres.map(String) : [],
            moodTags: Array.isArray(item.moodTags) ? item.moodTags.map(String) : [],
            pitch: item.pitch ? String(item.pitch) : undefined,
            matchReason: item.matchReason ? String(item.matchReason) : undefined,
            matchedChallenge: item.matchedChallenge ? String(item.matchedChallenge) : undefined,
            priority: item.priority ? Number(item.priority) : idx + 1,
            status: 'suggested',
            sourceAgent: item.sourceAgent ? String(item.sourceAgent) : 'Curator Agent',
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        });

      const count = onImportBatch(mapped, replaceExisting ? selectedMonth : undefined);
      setImportFeedback(`Added ${count} picks for ${formatMonthLabel(selectedMonth)} & synced to Sheets.`);
      setJsonInput('');
    } catch (err: any) {
      setImportFeedback(err?.message || 'Invalid JSON format.');
    }
  };

  const scriptUrl = getAppsScriptUrl();

  return (
    <section className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-terracotta dark:text-terracotta-light" />
          <div>
            <h2 className="font-serif text-xl font-bold leading-tight">
              Monthly Recommendations
            </h2>
            <p className="text-xs text-ink-soft">
              Curated from your Google Sheet <code className="font-mono">Recommendations</code> tab
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 font-mono text-xs font-semibold"
          >
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
                {m === thisMonth ? ' (This Month)' : m === nextMonth ? ' (Next Month)' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setAgentModalOpen(true)}
            className="shelf-btn-secondary py-1.5 px-3 text-xs"
          >
            <Bot className="w-3.5 h-3.5 text-terracotta dark:text-terracotta-light" />
            <span>Agent Sync / Paste Picks</span>
          </button>
        </div>
      </div>

      {/* Recommendations List */}
      {monthRecs.length === 0 ? (
        <div className="shelf-card p-6 bg-gradient-to-br from-parchment-50 to-parchment-200/35 dark:from-espresso-900 dark:to-espresso-850 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-serif text-lg font-semibold">
              No recommendations queued for {formatMonthLabel(selectedMonth)} yet
            </p>
            <p className="text-xs text-ink-muted dark:text-[#A89989] max-w-xl leading-relaxed">
              Your curator agent can read your full reading profile via{' '}
              <code className="font-mono px-1.5 py-0.5 rounded bg-parchment-200 dark:bg-espresso-800">
                ?action=agent_context
              </code>{' '}
              and publish monthly picks directly into your Google Sheet{' '}
              <code className="font-mono">Recommendations</code> tab.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAgentModalOpen(true)}
            className="shelf-btn-primary text-xs shrink-0"
          >
            <Bot className="w-4 h-4" /> View Agent API / Paste JSON
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {monthRecs.map((rec, idx) => {
            const linkedBook = rec.bookId ? bookMap.get(rec.bookId) : undefined;
            const isAccepted = rec.status === 'accepted' || Boolean(linkedBook);
            const cover =
              rec.coverUrl ||
              (rec.isbn13 ? getOpenLibraryCoverUrl(rec.isbn13, 'L') : undefined);

            return (
              <article
                key={rec.id}
                className={`shelf-card p-4 sm:p-5 flex gap-4 transition-all ${
                  rec.status === 'dismissed' ? 'opacity-55' : ''
                }`}
              >
                <BookCover
                  title={rec.title}
                  author={rec.authors[0]}
                  coverUrl={cover}
                  size="md"
                />

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="shelf-pill bg-terracotta-soft dark:bg-terracotta/20 text-terracotta dark:text-terracotta-light font-mono text-[10px] font-semibold">
                        #{rec.priority || idx + 1} Pick
                      </span>
                      {rec.matchedChallenge && (
                        <span className="shelf-pill bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light text-[10px] font-semibold">
                          <Target className="w-3 h-3" /> {rec.matchedChallenge}
                        </span>
                      )}
                      {rec.sourceAgent && (
                        <span className="text-[10px] font-mono text-ink-soft ml-auto">
                          {rec.sourceAgent}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="font-serif text-lg font-bold leading-snug">{rec.title}</h3>
                      <p className="text-xs text-ink-muted dark:text-[#B9AA9A]">
                        {rec.authors.join(', ')}
                        {rec.publishedYear ? ` · ${rec.publishedYear}` : ''}
                        {rec.pageCount ? ` · ${rec.pageCount}p` : ''}
                      </p>
                    </div>

                    {rec.pitch && (
                      <p className="text-xs text-ink-muted dark:text-[#C5B7A7] leading-relaxed">
                        {rec.pitch}
                      </p>
                    )}

                    {rec.matchReason && (
                      <div className="p-2.5 rounded-xl bg-parchment-100/90 dark:bg-espresso-850 border border-parchment-300/70 dark:border-espresso-700/70 text-[11px] leading-relaxed">
                        <span className="font-mono uppercase tracking-wider text-[10px] font-semibold text-terracotta dark:text-terracotta-light block mb-0.5">
                          Why this fits you
                        </span>
                        <span className="text-ink dark:text-[#EFE5D8]">{rec.matchReason}</span>
                      </div>
                    )}

                    {(rec.genres.length > 0 || rec.moodTags.length > 0) && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rec.genres.slice(0, 3).map((g) => (
                          <span
                            key={g}
                            className="px-2 py-0.5 rounded-full bg-parchment-200/80 dark:bg-espresso-800 text-[10px] text-ink-muted dark:text-[#B9AA9A]"
                          >
                            {g}
                          </span>
                        ))}
                        {rec.moodTags.slice(0, 2).map((m) => (
                          <span
                            key={m}
                            className="px-2 py-0.5 rounded-full bg-amberbook-soft/70 dark:bg-amberbook/15 text-[10px] text-amberbook dark:text-amberbook-light"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isAccepted ? (
                      <button
                        type="button"
                        onClick={() => linkedBook && onSelectBook(linkedBook)}
                        className="shelf-pill bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light px-3 py-1.5 font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{linkedBook ? 'Open on Shelf' : 'Added to Shelf'}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onAccept(rec, 'want_to_read')}
                          className="shelf-btn-primary py-1.5 px-3 text-xs"
                        >
                          <BookPlus className="w-3.5 h-3.5" /> Want to Read
                        </button>
                        <button
                          type="button"
                          onClick={() => onAccept(rec, 'currently_reading')}
                          className="shelf-btn-secondary py-1.5 px-3 text-xs"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> Start Now
                        </button>
                        {rec.status !== 'dismissed' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(rec.id, 'dismissed')}
                            className="p-1.5 rounded-lg text-ink-soft hover:text-terracotta ml-auto"
                            title="Not for me (helps agent learn)"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(rec.id, 'suggested')}
                            className="text-xs font-semibold text-terracotta hover:underline ml-auto"
                          >
                            Restore
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(rec.id)}
                      className="p-1.5 rounded-lg text-ink-soft hover:text-red-500"
                      title="Delete recommendation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {dismissedCount > 0 && (
        <button
          type="button"
          onClick={() => setShowDismissed((prev) => !prev)}
          className="text-xs font-mono text-ink-soft hover:text-terracotta"
        >
          {showDismissed
            ? 'Hide dismissed picks'
            : `Show ${dismissedCount} dismissed pick${dismissedCount === 1 ? '' : 's'}`}
        </button>
      )}

      {/* Agent Integration & JSON Paste Modal */}
      {agentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4"
          onClick={() => setAgentModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="shelf-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl animate-fadeUp"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-terracotta dark:text-terracotta-light" />
                <h3 className="font-serif text-xl font-bold">Curator Agent Integration</h3>
              </div>
              <button type="button" onClick={() => setAgentModalOpen(false)}>
                <X className="w-4 h-4 text-ink-soft" />
              </button>
            </div>

            {/* Automated API Instructions */}
            <div className="p-4 rounded-2xl bg-parchment-100 dark:bg-espresso-850 space-y-2.5 text-xs">
              <p className="font-semibold text-ink dark:text-[#F5EDE2]">
                How your external AI agent reads your history & writes monthly picks:
              </p>
              <div className="space-y-1.5 font-mono text-[11px] text-ink-muted dark:text-[#C5B7A7]">
                <p>
                  <strong className="text-sage dark:text-sage-light">1. Read tastes & history:</strong>{' '}
                  GET {(scriptUrl || '<APPS_SCRIPT_URL>')}?action=agent_context&amp;key=&lt;API_KEY&gt;
                </p>
                <p>
                  <strong className="text-terracotta dark:text-terracotta-light">
                    2. Publish monthly picks:
                  </strong>{' '}
                  POST {'{ key, action: "replace_month_recommendations", payload: { month: "' + selectedMonth + '", recommendations: [...] } }'}
                </p>
                <p className="font-sans text-ink-soft">
                  Or write directly into the <code className="font-mono">Recommendations</code> tab in your Google Sheet — covers auto-resolve from <code className="font-mono">ISBN13</code>.
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleCopyAgentProfile}
                  className="shelf-btn-secondary py-1.5 px-3 text-xs"
                >
                  {copiedProfile ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-sage" /> Copied Reading Profile JSON!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Reading Profile JSON for Any Agent
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Manual / Paste Agent JSON Form */}
            <form onSubmit={handleImportAgentJson} className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-ink-muted">
                  Paste Agent JSON Recommendations for {formatMonthLabel(selectedMonth)}
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-soft cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="rounded accent-terracotta"
                  />
                  Replace existing picks for this month
                </label>
              </div>
              <textarea
                rows={7}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder={`[\n  {\n    "title": "Piranesi",\n    "authors": ["Susanna Clarke"],\n    "isbn13": "9781635575637",\n    "pageCount": 272,\n    "genres": ["Fantasy", "Mystery"],\n    "moodTags": ["Atmospheric", "Mind-bending"],\n    "pitch": "A labyrinthine house of infinite halls and tides hides a quiet mystery.",\n    "matchReason": "Matches your love for atmospheric, clever speculative fiction.",\n    "matchedChallenge": "2027 Reading Challenge"\n  }\n]`}
                className="shelf-input font-mono text-xs"
              />
              {importFeedback && (
                <p className="text-xs font-medium text-terracotta dark:text-terracotta-light">
                  {importFeedback}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAgentModalOpen(false)}
                  className="shelf-btn-secondary text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={!jsonInput.trim()}
                  className="shelf-btn-primary text-xs"
                >
                  <Upload className="w-3.5 h-3.5" /> Save Picks to Shelf & Sheet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
