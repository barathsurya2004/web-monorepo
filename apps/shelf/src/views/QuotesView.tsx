import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, Quote, Search, Trash2, X } from 'lucide-react';
import { BookEntry, BookQuote } from '../types';
import { formatShortDate } from '../utils/analytics';
import { BookCover } from '../components/BookCover';

interface QuotesViewProps {
  books: BookEntry[];
  quotes: BookQuote[];
  onAddQuote: (quote: Omit<BookQuote, 'id' | 'createdAt'>) => void;
  onDeleteQuote: (quoteId: string) => void;
  onSelectBook: (book: BookEntry) => void;
}

export const QuotesView: React.FC<QuotesViewProps> = ({
  books,
  quotes,
  onAddQuote,
  onDeleteQuote,
  onSelectBook,
}) => {
  const [search, setSearch] = useState('');
  const [bookFilter, setBookFilter] = useState('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [selectedBookId, setSelectedBookId] = useState(books[0]?.id || '');
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const [reflection, setReflection] = useState('');

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const filteredQuotes = useMemo(() => {
    return quotes.filter((q) => {
      if (bookFilter !== 'all' && q.bookId !== bookFilter) return false;
      if (!search.trim()) return true;
      const needle = search.toLowerCase();
      const b = bookMap.get(q.bookId);
      return (
        q.text.toLowerCase().includes(needle) ||
        (q.reflection || '').toLowerCase().includes(needle) ||
        (b?.title || '').toLowerCase().includes(needle) ||
        (b?.authors.join(' ') || '').toLowerCase().includes(needle)
      );
    });
  }, [quotes, bookFilter, search, bookMap]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBookId = selectedBookId || books[0]?.id;
    if (!targetBookId || !text.trim()) return;
    onAddQuote({
      bookId: targetBookId,
      text: text.trim(),
      page: page ? Number(page) : undefined,
      reflection: reflection.trim() || undefined,
    });
    setText('');
    setPage('');
    setReflection('');
    setComposerOpen(false);
  };

  const handleCopy = (q: BookQuote) => {
    const b = bookMap.get(q.bookId);
    const formatted = `“${q.text}” — ${b?.title || 'Book'}${
      b?.authors[0] ? ` (${b.authors[0]})` : ''
    }${q.page ? `, p. ${q.page}` : ''}`;
    navigator.clipboard?.writeText(formatted);
    setCopiedId(q.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5 animate-fadeUp">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terracotta dark:text-terracotta-light font-semibold">
            Commonplace Book
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">Quotes & Margin Notes</h1>
        </div>
        <button
          type="button"
          disabled={books.length === 0}
          onClick={() => {
            if (!selectedBookId && books[0]) setSelectedBookId(books[0].id);
            setComposerOpen(true);
          }}
          className="shelf-btn-primary text-xs"
        >
          <Plus className="w-4 h-4" /> Save New Quote
        </button>
      </div>

      {/* Filter Bar */}
      <div className="shelf-card p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search passages, reflections, books..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs focus:outline-none focus:ring-2 focus:ring-terracotta/25"
          />
        </div>
        <select
          value={bookFilter}
          onChange={(e) => setBookFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-parchment-100 dark:bg-espresso-850 text-xs font-medium max-w-[220px]"
        >
          <option value="all">All Books ({quotes.length})</option>
          {books
            .filter((b) => quotes.some((q) => q.bookId === b.id))
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
        </select>
      </div>

      {/* Quotes Masonry / List */}
      {filteredQuotes.length === 0 ? (
        <div className="shelf-card p-12 text-center space-y-3">
          <Quote className="w-8 h-8 mx-auto text-amberbook/70" />
          <p className="font-serif text-xl font-semibold text-ink-muted dark:text-[#C5B7A7]">
            Your commonplace journal awaits
          </p>
          <p className="text-xs text-ink-soft max-w-sm mx-auto">
            Capture lines that move you, clever insights, and margin reflections from the books you read.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredQuotes.map((q) => {
            const book = bookMap.get(q.bookId);
            return (
              <article
                key={q.id}
                className="shelf-card p-5 flex flex-col justify-between gap-4 bg-gradient-to-br from-parchment-50 to-parchment-100/60 dark:from-espresso-900 dark:to-espresso-850"
              >
                <div className="space-y-3">
                  <blockquote className="font-serif italic text-base leading-relaxed">
                    “{q.text}”
                  </blockquote>
                  {q.reflection && (
                    <p className="text-xs text-ink-muted dark:text-[#C5B7A7] pl-3 border-l-2 border-terracotta/50">
                      {q.reflection}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-parchment-300/70 dark:border-espresso-700/70 flex items-center justify-between gap-2">
                  {book ? (
                    <button
                      type="button"
                      onClick={() => onSelectBook(book)}
                      className="flex items-center gap-2.5 min-w-0 text-left group"
                    >
                      <BookCover
                        title={book.title}
                        author={book.authors[0]}
                        coverUrl={book.coverUrl}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate group-hover:text-terracotta dark:group-hover:text-terracotta-light">
                          {book.title}
                        </p>
                        <p className="text-[11px] font-mono text-ink-soft truncate">
                          {book.authors[0]}
                          {q.page ? ` · p. ${q.page}` : ` · ${formatShortDate(q.createdAt)}`}
                        </p>
                      </div>
                    </button>
                  ) : (
                    <span className="text-xs text-ink-soft">Saved quote</span>
                  )}

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(q)}
                      className="p-1.5 rounded-lg text-ink-soft hover:text-terracotta hover:bg-parchment-200 dark:hover:bg-espresso-800"
                      title="Copy quote"
                    >
                      {copiedId === q.id ? (
                        <Check className="w-3.5 h-3.5 text-sage" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteQuote(q.id)}
                      className="p-1.5 rounded-lg text-ink-soft hover:text-red-500 hover:bg-parchment-200 dark:hover:bg-espresso-800"
                      title="Delete quote"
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

      {/* Save Quote Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4"
          onClick={() => setComposerOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="shelf-card w-full max-w-md p-6 space-y-4 shadow-2xl animate-fadeUp"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold">Save a Quote</h3>
              <button type="button" onClick={() => setComposerOpen(false)}>
                <X className="w-4 h-4 text-ink-soft" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Book</label>
              <select
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                className="shelf-input text-xs"
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} — {b.authors[0]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Passage *</label>
              <textarea
                required
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type or paste the quote..."
                className="shelf-input font-serif italic"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                value={page}
                onChange={(e) => setPage(e.target.value)}
                placeholder="Page #"
                className="shelf-input font-mono text-xs"
              />
              <input
                type="text"
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="Your reflection (optional)"
                className="shelf-input text-xs col-span-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="shelf-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="shelf-btn-primary">
                Save Quote
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
