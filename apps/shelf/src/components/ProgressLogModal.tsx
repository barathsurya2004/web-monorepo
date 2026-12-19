import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Clock, X } from 'lucide-react';
import { BookEntry } from '../types';
import { todayIsoDate } from '../utils/analytics';
import { BookCover } from './BookCover';

interface ProgressLogModalProps {
  book: BookEntry;
  onClose: () => void;
  onLog: (opts: {
    newPage?: number;
    newPercent?: number;
    minutesRead?: number;
    date?: string;
    note?: string;
    markFinished?: boolean;
  }) => void;
}

export const ProgressLogModal: React.FC<ProgressLogModalProps> = ({
  book,
  onClose,
  onLog,
}) => {
  const hasPageCount = Boolean(book.pageCount && book.pageCount > 0);
  const [mode, setMode] = useState<'page' | 'percent'>(hasPageCount ? 'page' : 'percent');
  const [pageVal, setPageVal] = useState<string>(String(book.currentPage || 0));
  const [percentVal, setPercentVal] = useState<string>(String(book.progressPercent || 0));
  const [minutesVal, setMinutesVal] = useState<string>('');
  const [date, setDate] = useState<string>(todayIsoDate());
  const [note, setNote] = useState<string>('');

  const pageNum = Math.max(0, Number(pageVal) || 0);
  const deltaPages = Math.max(0, pageNum - (book.currentPage || 0));

  const handleSubmit = (e: React.FormEvent, markFinished = false) => {
    e.preventDefault();
    onLog({
      newPage: mode === 'page' ? pageNum : undefined,
      newPercent: mode === 'percent' ? Number(percentVal) || 0 : undefined,
      minutesRead: minutesVal ? Number(minutesVal) : undefined,
      date,
      note: note.trim() || undefined,
      markFinished,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/60 backdrop-blur-sm p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="shelf-card w-full max-w-md p-6 space-y-5 animate-fadeUp shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BookCover
              title={book.title}
              author={book.authors[0]}
              coverUrl={book.coverUrl}
              size="xs"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-wider text-terracotta dark:text-terracotta-light font-semibold">
                Log Reading Session
              </p>
              <h3 className="font-serif text-lg font-bold truncate">{book.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-soft hover:text-ink dark:hover:text-white hover:bg-parchment-200 dark:hover:bg-espresso-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-4">
          {/* Mode Toggle */}
          <div className="flex p-1 rounded-xl bg-parchment-200 dark:bg-espresso-800">
            <button
              type="button"
              onClick={() => setMode('page')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mode === 'page'
                  ? 'bg-parchment-50 dark:bg-espresso-900 text-ink dark:text-white shadow-sm'
                  : 'text-ink-muted dark:text-[#A89989]'
              }`}
            >
              By Page Number
            </button>
            <button
              type="button"
              onClick={() => setMode('percent')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mode === 'percent'
                  ? 'bg-parchment-50 dark:bg-espresso-900 text-ink dark:text-white shadow-sm'
                  : 'text-ink-muted dark:text-[#A89989]'
              }`}
            >
              By Percentage (%)
            </button>
          </div>

          {mode === 'page' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-ink-muted dark:text-[#C5B7A7]">
                  Current Page
                </label>
                {book.pageCount && (
                  <span className="font-mono text-ink-soft">
                    of {book.pageCount} pages ({deltaPages > 0 ? `+${deltaPages} today` : 'no change'})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={book.pageCount || 10000}
                  value={pageVal}
                  onChange={(e) => setPageVal(e.target.value)}
                  className="shelf-input font-mono text-base font-semibold"
                  autoFocus
                />
                <div className="flex gap-1">
                  {[10, 25, 50].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() =>
                        setPageVal(
                          String(
                            book.pageCount
                              ? Math.min(book.pageCount, pageNum + inc)
                              : pageNum + inc
                          )
                        )
                      }
                      className="px-2.5 py-2.5 rounded-xl bg-parchment-200 dark:bg-espresso-800 hover:bg-parchment-300 dark:hover:bg-espresso-700 font-mono text-xs font-semibold"
                    >
                      +{inc}
                    </button>
                  ))}
                </div>
              </div>
              {book.pageCount && book.pageCount > 0 && (
                <input
                  type="range"
                  min={0}
                  max={book.pageCount}
                  value={Math.min(book.pageCount, pageNum)}
                  onChange={(e) => setPageVal(e.target.value)}
                  className="w-full accent-terracotta"
                />
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-ink-muted dark:text-[#C5B7A7]">
                  Progress Percentage
                </label>
                <span className="font-mono font-semibold text-terracotta dark:text-terracotta-light">
                  {percentVal}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Number(percentVal) || 0}
                onChange={(e) => setPercentVal(e.target.value)}
                className="w-full accent-terracotta"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted dark:text-[#C5B7A7] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Minutes (optional)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                placeholder="e.g. 35"
                value={minutesVal}
                onChange={(e) => setMinutesVal(e.target.value)}
                className="shelf-input font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted dark:text-[#C5B7A7]">
                Session Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="shelf-input font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-muted dark:text-[#C5B7A7]">
              Quick Note (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Great twist in Chapter 12..."
              className="shelf-input"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button type="submit" className="shelf-btn-primary flex-1">
              <BookOpen className="w-4 h-4" />
              <span>Save Progress</span>
            </button>
            <button
              type="button"
              onClick={(e) => handleSubmit(e, true)}
              className="shelf-btn-secondary text-sage dark:text-sage-light border-sage/30 hover:bg-sage-soft dark:hover:bg-sage/20"
              title="Mark book as finished"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Finished!</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
