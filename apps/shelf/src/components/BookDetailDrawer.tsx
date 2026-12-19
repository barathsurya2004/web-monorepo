import React, { useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Calendar,
  Edit3,
  Heart,
  Plus,
  Quote,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BookEntry,
  BookFormat,
  BookQuote,
  CustomList,
  FORMAT_LABELS,
  PRESET_GENRES,
  PRESET_MOOD_TAGS,
  ReadingSession,
  ReadingStatus,
  STATUS_LABELS,
} from '../types';
import { formatShortDate, todayIsoDate } from '../utils/analytics';
import { formatIsbn } from '../utils/isbn';
import { BookCover } from './BookCover';
import { StarRating } from './StarRating';

interface BookDetailDrawerProps {
  book: BookEntry;
  lists: CustomList[];
  sessions: ReadingSession[];
  quotes: BookQuote[];
  showSubRatings: boolean;
  onClose: () => void;
  onUpdateBook: (book: BookEntry) => void;
  onDeleteBook: (bookId: string) => void;
  onOpenProgress: (book: BookEntry) => void;
  onToggleList: (bookId: string, listId: string) => void;
  onAddQuote: (quote: Omit<BookQuote, 'id' | 'createdAt'>) => void;
  onDeleteQuote: (quoteId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

export const BookDetailDrawer: React.FC<BookDetailDrawerProps> = ({
  book,
  lists,
  sessions,
  quotes,
  showSubRatings,
  onClose,
  onUpdateBook,
  onDeleteBook,
  onOpenProgress,
  onToggleList,
  onAddQuote,
  onDeleteQuote,
  onDeleteSession,
}) => {
  const [innerTab, setInnerTab] = useState<'overview' | 'journal' | 'history' | 'edit'>('overview');
  const [quoteText, setQuoteText] = useState('');
  const [quotePage, setQuotePage] = useState('');
  const [quoteReflection, setQuoteReflection] = useState('');
  const [customGenre, setCustomGenre] = useState('');

  // Metadata edit state
  const [editTitle, setEditTitle] = useState(book.title);
  const [editAuthors, setEditAuthors] = useState(book.authors.join(', '));
  const [editPages, setEditPages] = useState(book.pageCount ? String(book.pageCount) : '');
  const [editYear, setEditYear] = useState(book.publishedYear ? String(book.publishedYear) : '');
  const [editCover, setEditCover] = useState(book.coverUrl || '');
  const [editIsbn13, setEditIsbn13] = useState(book.isbn13 || '');

  const bookSessions = sessions.filter((s) => s.bookId === book.id);
  const bookQuotes = quotes.filter((q) => q.bookId === book.id);

  const handleStatusChange = (nextStatus: ReadingStatus) => {
    const today = todayIsoDate();
    const readCycles = [...(book.readCycles || [])];
    let currentPage = book.currentPage;
    let progressPercent = book.progressPercent;

    if (nextStatus === 'currently_reading' && !readCycles.some((c) => !c.finishedAt)) {
      readCycles.push({
        id: `cyc-${Date.now().toString(36)}`,
        startedAt: today,
        format: book.format,
      });
    } else if (nextStatus === 'finished') {
      currentPage = book.pageCount || currentPage;
      progressPercent = 100;
      const openIdx = readCycles.findIndex((c) => !c.finishedAt);
      if (openIdx >= 0) {
        readCycles[openIdx] = { ...readCycles[openIdx], finishedAt: today };
      } else {
        readCycles.push({
          id: `cyc-${Date.now().toString(36)}`,
          startedAt: today,
          finishedAt: today,
          format: book.format,
          rating: book.rating,
        });
      }
    }

    onUpdateBook({
      ...book,
      status: nextStatus,
      currentPage,
      progressPercent,
      readCycles,
    });
  };

  const handleStartReRead = () => {
    const today = todayIsoDate();
    onUpdateBook({
      ...book,
      status: 'currently_reading',
      currentPage: 0,
      progressPercent: 0,
      readCycles: [
        ...book.readCycles,
        {
          id: `cyc-${Date.now().toString(36)}`,
          startedAt: today,
          format: book.format,
        },
      ],
    });
  };

  const handleSaveQuote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteText.trim()) return;
    onAddQuote({
      bookId: book.id,
      text: quoteText.trim(),
      page: quotePage ? Number(quotePage) : undefined,
      reflection: quoteReflection.trim() || undefined,
    });
    setQuoteText('');
    setQuotePage('');
    setQuoteReflection('');
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const pagesNum = editPages ? Number(editPages) : undefined;
    const pct =
      pagesNum && pagesNum > 0
        ? Math.min(100, Math.round((book.currentPage / pagesNum) * 100))
        : book.progressPercent;
    onUpdateBook({
      ...book,
      title: editTitle.trim() || book.title,
      authors: editAuthors
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      pageCount: pagesNum,
      publishedYear: editYear ? Number(editYear) : undefined,
      coverUrl: editCover.trim() || undefined,
      isbn13: editIsbn13.trim() || undefined,
      progressPercent: pct,
    });
    setInnerTab('overview');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-espresso-950/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-parchment-50 dark:bg-espresso-900 h-full overflow-y-auto shadow-2xl border-l border-parchment-300 dark:border-espresso-700 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Bar */}
        <div className="sticky top-0 z-20 px-5 py-3.5 bg-parchment-50/95 dark:bg-espresso-900/95 backdrop-blur border-b border-parchment-300/80 dark:border-espresso-700/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateBook({ ...book, favorite: !book.favorite })}
              className={`p-2 rounded-xl border transition-colors ${
                book.favorite
                  ? 'bg-terracotta-soft dark:bg-terracotta/20 border-terracotta/40 text-terracotta dark:text-terracotta-light'
                  : 'border-parchment-300 dark:border-espresso-700 text-ink-soft hover:text-terracotta'
              }`}
              title={book.favorite ? 'Remove from favorites' : 'Mark as favorite'}
            >
              <Heart className={`w-4 h-4 ${book.favorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setInnerTab(innerTab === 'edit' ? 'overview' : 'edit')}
              className={`p-2 rounded-xl border transition-colors ${
                innerTab === 'edit'
                  ? 'bg-parchment-200 dark:bg-espresso-800 border-terracotta/40 text-terracotta'
                  : 'border-parchment-300 dark:border-espresso-700 text-ink-soft hover:text-ink'
              }`}
              title="Edit book metadata"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-ink-soft hover:text-ink dark:hover:text-white hover:bg-parchment-200 dark:hover:bg-espresso-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hero Book Summary */}
        <div className="p-5 pb-4 flex gap-5 border-b border-parchment-300/70 dark:border-espresso-700/70">
          <BookCover
            title={book.title}
            author={book.authors[0]}
            coverUrl={book.coverUrl}
            size="lg"
          />
          <div className="flex-1 min-w-0 space-y-2.5">
            <div>
              <h2 className="font-serif text-2xl font-bold leading-snug">{book.title}</h2>
              <p className="text-sm text-ink-muted dark:text-[#C5B7A7] mt-0.5">
                {book.authors.join(', ')}
              </p>
              <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-mono text-ink-soft">
                {book.publishedYear && <span>{book.publishedYear}</span>}
                {book.pageCount && <span>• {book.pageCount} pages</span>}
                {book.isbn13 && <span>• {formatIsbn(book.isbn13)}</span>}
              </div>
            </div>

            {/* Status & Format Controls */}
            <div className="flex flex-wrap gap-2 pt-1">
              <select
                value={book.status}
                onChange={(e) => handleStatusChange(e.target.value as ReadingStatus)}
                className="px-3 py-1.5 rounded-xl bg-terracotta text-white text-xs font-semibold cursor-pointer"
              >
                {(Object.keys(STATUS_LABELS) as ReadingStatus[]).map((st) => (
                  <option key={st} value={st} className="bg-espresso-900 text-white">
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>

              <select
                value={book.format}
                onChange={(e) =>
                  onUpdateBook({ ...book, format: e.target.value as BookFormat })
                }
                className="px-2.5 py-1.5 rounded-xl bg-parchment-200 dark:bg-espresso-800 text-xs font-medium"
              >
                {(Object.keys(FORMAT_LABELS) as BookFormat[]).map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {FORMAT_LABELS[fmt]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => onUpdateBook({ ...book, owned: !book.owned })}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                  book.owned
                    ? 'bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light border-sage/30'
                    : 'bg-parchment-100 dark:bg-espresso-850 text-ink-soft border-parchment-300 dark:border-espresso-700'
                }`}
              >
                {book.owned ? '✓ Owned' : 'Not Owned'}
              </button>
            </div>

            {/* Progress Bar */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-semibold text-terracotta dark:text-terracotta-light">
                  {book.progressPercent}% read
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProgress(book)}
                  className="text-xs font-sans font-semibold text-terracotta dark:text-terracotta-light hover:underline"
                >
                  + Log Progress
                </button>
              </div>
              <div className="h-2 rounded-full bg-parchment-200 dark:bg-espresso-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-terracotta to-amberbook transition-all"
                  style={{ width: `${book.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Inner Section Tabs */}
        <div className="px-5 pt-3 flex gap-4 border-b border-parchment-300/70 dark:border-espresso-700/70 text-xs font-semibold">
          {(
            [
              ['overview', 'Rating & Review'],
              ['journal', `Quotes (${bookQuotes.length})`],
              ['history', `Reads & Log (${book.readCycles.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setInnerTab(id)}
              className={`pb-2.5 border-b-2 transition-colors ${
                innerTab === id
                  ? 'border-terracotta text-terracotta dark:text-terracotta-light'
                  : 'border-transparent text-ink-soft hover:text-ink dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-5 space-y-6 flex-1">
          {innerTab === 'overview' && (
            <>
              {/* Rating Block */}
              <div className="p-4 rounded-2xl bg-parchment-100/80 dark:bg-espresso-850 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                    Your Rating (Half-Stars Supported)
                  </span>
                  <StarRating
                    value={book.rating}
                    onChange={(val) => onUpdateBook({ ...book, rating: val })}
                    size="md"
                    showNumeric
                  />
                </div>

                {showSubRatings && (
                  <div className="pt-3 border-t border-parchment-300/60 dark:border-espresso-700/60 grid grid-cols-2 gap-3">
                    {(
                      [
                        ['enjoyment', 'Enjoyment'],
                        ['writing', 'Writing'],
                        ['pacing', 'Pacing'],
                        ['depth', 'Depth'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between text-xs">
                        <span className="text-ink-muted dark:text-[#A89989]">{label}</span>
                        <StarRating
                          value={book.subRatings?.[key]}
                          onChange={(val) =>
                            onUpdateBook({
                              ...book,
                              subRatings: { ...(book.subRatings || {}), [key]: val },
                            })
                          }
                          size="xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Personal Review */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                  Personal Review & Thoughts
                </label>
                <textarea
                  rows={4}
                  value={book.review || ''}
                  onChange={(e) => onUpdateBook({ ...book, review: e.target.value })}
                  placeholder="What stood out? How did it make you feel? Would you recommend it?"
                  className="shelf-input resize-y"
                />
              </div>

              {/* How I found it */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                  Picked Up Because / Source Note
                </label>
                <input
                  type="text"
                  value={book.sourceNote || ''}
                  onChange={(e) => onUpdateBook({ ...book, sourceNote: e.target.value })}
                  placeholder="e.g. Recommended by a friend, spotted at Blossom Book House..."
                  className="shelf-input"
                />
              </div>

              {/* Mood / Vibe Tags */}
              <div className="space-y-2">
                <label className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                  Mood & Vibe Tags
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_MOOD_TAGS.map((tag) => {
                    const active = book.moodTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          onUpdateBook({
                            ...book,
                            moodTags: active
                              ? book.moodTags.filter((t) => t !== tag)
                              : [...book.moodTags, tag],
                          })
                        }
                        className={`shelf-pill border ${
                          active
                            ? 'bg-amberbook text-white border-amberbook'
                            : 'bg-parchment-200/60 dark:bg-espresso-800 border-transparent text-ink-muted dark:text-[#C5B7A7]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Lists Membership */}
              {lists.length > 0 && (
                <div className="space-y-2">
                  <label className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted flex items-center gap-1.5">
                    <Bookmark className="w-3.5 h-3.5" /> Custom Lists
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {lists.map((list) => {
                      const inList =
                        list.bookIds.includes(book.id) || book.listIds.includes(list.id);
                      return (
                        <button
                          key={list.id}
                          type="button"
                          onClick={() => onToggleList(book.id, list.id)}
                          className={`shelf-pill border ${
                            inList
                              ? 'bg-terracotta text-white border-terracotta'
                              : 'bg-parchment-100 dark:bg-espresso-850 border-parchment-300 dark:border-espresso-700 text-ink-muted'
                          }`}
                        >
                          {inList ? '✓ ' : '+ '}
                          {list.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Genres */}
              <div className="space-y-2">
                <label className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                  Genres
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...book.genres, ...PRESET_GENRES.slice(0, 10)])).map((g) => {
                    const active = book.genres.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          onUpdateBook({
                            ...book,
                            genres: active
                              ? book.genres.filter((x) => x !== g)
                              : [...book.genres, g],
                          })
                        }
                        className={`shelf-pill border ${
                          active
                            ? 'bg-espresso-900 dark:bg-[#F5EDE2] text-white dark:text-espresso-950 border-transparent'
                            : 'bg-parchment-200/50 dark:bg-espresso-800 border-transparent text-ink-muted dark:text-[#A89989]'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={customGenre}
                    onChange={(e) => setCustomGenre(e.target.value)}
                    placeholder="Add custom genre..."
                    className="shelf-input py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const g = customGenre.trim();
                      if (g && !book.genres.includes(g)) {
                        onUpdateBook({ ...book, genres: [...book.genres, g] });
                      }
                      setCustomGenre('');
                    }}
                    className="shelf-btn-secondary py-1.5 px-3 text-xs"
                  >
                    Add
                  </button>
                </div>
              </div>

              {book.description && (
                <div className="space-y-1.5 pt-2 border-t border-parchment-300/70 dark:border-espresso-700/70">
                  <p className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted">
                    Synopsis
                  </p>
                  <p className="text-xs leading-relaxed text-ink-muted dark:text-[#B9AA9A]">
                    {book.description}
                  </p>
                </div>
              )}
            </>
          )}

          {innerTab === 'journal' && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveQuote}
                className="p-4 rounded-2xl bg-parchment-100 dark:bg-espresso-850 space-y-3"
              >
                <p className="text-xs font-mono uppercase tracking-wider font-semibold text-terracotta dark:text-terracotta-light flex items-center gap-1.5">
                  <Quote className="w-3.5 h-3.5" /> Save a Passage or Highlight
                </p>
                <textarea
                  required
                  rows={3}
                  value={quoteText}
                  onChange={(e) => setQuoteText(e.target.value)}
                  placeholder="Type or paste a memorable line from the book..."
                  className="shelf-input font-serif italic"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={1}
                    value={quotePage}
                    onChange={(e) => setQuotePage(e.target.value)}
                    placeholder="Page #"
                    className="shelf-input font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={quoteReflection}
                    onChange={(e) => setQuoteReflection(e.target.value)}
                    placeholder="Your reflection (optional)"
                    className="shelf-input text-xs col-span-2"
                  />
                </div>
                <button type="submit" className="shelf-btn-primary text-xs">
                  <Plus className="w-3.5 h-3.5" /> Save Quote
                </button>
              </form>

              {bookQuotes.length === 0 ? (
                <p className="text-xs text-ink-soft text-center py-6">
                  No quotes saved for this book yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {bookQuotes.map((q) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl border border-parchment-300 dark:border-espresso-700 bg-parchment-50 dark:bg-espresso-900 space-y-2"
                    >
                      <blockquote className="font-serif italic text-sm leading-relaxed">
                        “{q.text}”
                      </blockquote>
                      {q.reflection && (
                        <p className="text-xs text-ink-muted dark:text-[#B9AA9A] pl-3 border-l-2 border-terracotta/50">
                          {q.reflection}
                        </p>
                      )}
                      <div className="flex items-center justify-between text-[11px] font-mono text-ink-soft pt-1">
                        <span>{q.page ? `Page ${q.page}` : formatShortDate(q.createdAt)}</span>
                        <button
                          type="button"
                          onClick={() => onDeleteQuote(q.id)}
                          className="hover:text-red-500"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {innerTab === 'history' && (
            <div className="space-y-6">
              {/* Read Cycles (Re-reads) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> Read & Re-Read History
                  </h3>
                  <button
                    type="button"
                    onClick={handleStartReRead}
                    className="shelf-btn-secondary py-1 px-2.5 text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Start Re-Read
                  </button>
                </div>

                {book.readCycles.length === 0 ? (
                  <p className="text-xs text-ink-soft">
                    No dated read cycles yet. Change status to Currently Reading or Finished to record dates.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {book.readCycles.map((cycle, idx) => (
                      <div
                        key={cycle.id}
                        className="p-3.5 rounded-xl bg-parchment-100 dark:bg-espresso-850 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-terracotta dark:text-terracotta-light">
                            Read #{idx + 1} · {FORMAT_LABELS[cycle.format]}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateBook({
                                ...book,
                                readCycles: book.readCycles.filter((c) => c.id !== cycle.id),
                              })
                            }
                            className="text-ink-soft hover:text-red-500 text-[11px]"
                          >
                            Delete
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] font-mono text-ink-soft block mb-0.5">
                              Started
                            </label>
                            <input
                              type="date"
                              value={cycle.startedAt || ''}
                              onChange={(e) => {
                                const next = [...book.readCycles];
                                next[idx] = { ...cycle, startedAt: e.target.value || undefined };
                                onUpdateBook({ ...book, readCycles: next });
                              }}
                              className="shelf-input py-1.5 text-xs font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-mono text-ink-soft block mb-0.5">
                              Finished
                            </label>
                            <input
                              type="date"
                              value={cycle.finishedAt || ''}
                              onChange={(e) => {
                                const next = [...book.readCycles];
                                next[idx] = { ...cycle, finishedAt: e.target.value || undefined };
                                onUpdateBook({ ...book, readCycles: next });
                              }}
                              className="shelf-input py-1.5 text-xs font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reading Sessions */}
              <div className="space-y-3 pt-4 border-t border-parchment-300/70 dark:border-espresso-700/70">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider font-semibold text-ink-muted flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" /> Reading Sessions ({bookSessions.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenProgress(book)}
                    className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline"
                  >
                    + Log Session
                  </button>
                </div>
                {bookSessions.length === 0 ? (
                  <p className="text-xs text-ink-soft">No sessions logged for this book yet.</p>
                ) : (
                  <div className="space-y-2">
                    {bookSessions.map((s) => (
                      <div
                        key={s.id}
                        className="p-3 rounded-xl border border-parchment-300/70 dark:border-espresso-700/70 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold">
                            +{s.pagesRead} pages
                            {s.minutesRead ? ` · ${s.minutesRead} min` : ''}
                          </p>
                          <p className="text-[11px] text-ink-soft">
                            {formatShortDate(s.date)}
                            {s.endPage ? ` · reached p. ${s.endPage}` : ''}
                            {s.note ? ` · “${s.note}”` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(s.id)}
                          className="p-1 text-ink-soft hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {innerTab === 'edit' && (
            <form onSubmit={handleSaveMeta} className="space-y-4">
              <p className="text-xs font-mono uppercase tracking-wider font-semibold text-terracotta dark:text-terracotta-light">
                Edit Book Metadata
              </p>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="shelf-input"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Authors (comma-separated)</label>
                <input
                  value={editAuthors}
                  onChange={(e) => setEditAuthors(e.target.value)}
                  className="shelf-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Page Count</label>
                  <input
                    type="number"
                    value={editPages}
                    onChange={(e) => setEditPages(e.target.value)}
                    className="shelf-input font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Published Year</label>
                  <input
                    type="number"
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    className="shelf-input font-mono"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">ISBN-13</label>
                <input
                  value={editIsbn13}
                  onChange={(e) => setEditIsbn13(e.target.value)}
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Cover Image URL</label>
                <input
                  type="url"
                  value={editCover}
                  onChange={(e) => setEditCover(e.target.value)}
                  className="shelf-input"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Remove "${book.title}" from your Shelf?`)) {
                      onDeleteBook(book.id);
                      onClose();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Book
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setInnerTab('overview')}
                    className="shelf-btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="shelf-btn-primary text-xs">
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
