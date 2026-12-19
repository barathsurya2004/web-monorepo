import React, { useEffect, useRef, useState } from 'react';
import {
  Barcode,
  BookmarkPlus,
  BookOpen,
  BookPlus,
  Camera,
  Check,
  CheckCircle2,
  Globe,
  Loader2,
  PenLine,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BookEntry,
  BookFormat,
  BookSearchResult,
  FORMAT_LABELS,
  PRESET_GENRES,
  ReadingStatus,
  SEARCH_LANGUAGE_OPTIONS,
  STATUS_LABELS,
} from '../types';
import { fetchOpenLibraryDescription, searchBooksHybrid } from '../services/bookApi';
import { todayIsoDate } from '../utils/analytics';
import { BookCover } from './BookCover';
import { StarRating } from './StarRating';

interface BookSearchModalProps {
  existingBooks: BookEntry[];
  defaultFormat: BookFormat;
  defaultLanguage: string;
  onChangeDefaultLanguage: (lang: string) => void;
  onClose: () => void;
  onAddBook: (
    result: BookSearchResult,
    options: { status: ReadingStatus; format: BookFormat; owned: boolean }
  ) => BookEntry;
  onUpdateBook: (book: BookEntry) => void;
}

export const BookSearchModal: React.FC<BookSearchModalProps> = ({
  existingBooks,
  defaultFormat,
  defaultLanguage,
  onChangeDefaultLanguage,
  onClose,
  onAddBook,
  onUpdateBook,
}) => {
  const [tab, setTab] = useState<'search' | 'manual'>('search');
  const [query, setQuery] = useState('');
  const [searchLanguage, setSearchLanguage] = useState<string>(defaultLanguage || 'en');
  const [results, setResults] = useState<BookSearchResult[]>([]);
  const [detectedIsbn, setDetectedIsbn] = useState<string | null>(null);
  const [sourcesUsed, setSourcesUsed] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Add options
  const [selectedStatus, setSelectedStatus] = useState<ReadingStatus>('want_to_read');
  const [selectedFormat, setSelectedFormat] = useState<BookFormat>(defaultFormat);
  const [owned, setOwned] = useState(false);
  const [addedByKey, setAddedByKey] = useState<Record<string, string>>({});
  const [previewBook, setPreviewBook] = useState<BookSearchResult | null>(null);

  // Barcode scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Manual entry form
  const [mTitle, setMTitle] = useState('');
  const [mAuthor, setMAuthor] = useState('');
  const [mIsbn, setMIsbn] = useState('');
  const [mPages, setMPages] = useState('');
  const [mYear, setMYear] = useState('');
  const [mCover, setMCover] = useState('');
  const [mGenres, setMGenres] = useState<string[]>([]);
  const [mDesc, setMDesc] = useState('');

  // Debounced hybrid book search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setDetectedIsbn(null);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const res = await searchBooksHybrid(trimmed, {
          language: searchLanguage,
          signal: controller.signal,
        });
        setResults(res.results);
        setDetectedIsbn(res.detectedIsbn);
        setSourcesUsed(res.sourcesUsed);
        if (res.results.length === 0 && res.warnings.length > 0) {
          setSearchError(res.warnings[0]);
        }
      } catch (err: any) {
        if (!controller.signal.aborted) {
          setSearchError(err?.message || 'Could not reach book search APIs.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 360);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchLanguage]);

  // Enrich description when opening preview if missing
  useEffect(() => {
    if (!previewBook || previewBook.description || !previewBook.openLibraryKey) return;
    let active = true;
    fetchOpenLibraryDescription(previewBook.openLibraryKey).then((desc) => {
      if (active && desc) {
        setPreviewBook((prev) => (prev ? { ...prev, description: desc } : null));
      }
    });
    return () => {
      active = false;
    };
  }, [previewBook?.key]);

  // Cleanup camera stream
  const stopScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => () => stopScanner(), []);

  const startScanner = async () => {
    setScannerError(null);
    const BarcodeDetectorCtor = (window as any).BarcodeDetector;
    if (!BarcodeDetectorCtor) {
      setScannerError(
        'Camera barcode scanning requires a browser with BarcodeDetector support (Chrome / Edge / Android). You can still type or paste any ISBN directly!'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      setTimeout(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const detector = new BarcodeDetectorCtor({ formats: ['ean_13', 'ean_8', 'upc_a'] });
        const scanLoop = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              setQuery(barcodes[0].rawValue);
              stopScanner();
              return;
            }
          } catch {
            // continue scanning
          }
          requestAnimationFrame(scanLoop);
        };
        requestAnimationFrame(scanLoop);
      }, 100);
    } catch {
      setScannerError('Camera permission denied or unavailable.');
    }
  };

  const findExistingBook = (item: BookSearchResult): BookEntry | undefined => {
    const addedId = addedByKey[item.key];
    if (addedId) {
      const byId = existingBooks.find((b) => b.id === addedId);
      if (byId) return byId;
    }
    return existingBooks.find(
      (b) =>
        (item.isbn13 && b.isbn13 === item.isbn13) ||
        (b.title.toLowerCase() === item.title.toLowerCase() &&
          (b.authors[0] || '').toLowerCase() === (item.authors[0] || '').toLowerCase())
    );
  };

  const handleQuickAdd = (item: BookSearchResult, status: ReadingStatus) => {
    const created = onAddBook(item, { status, format: selectedFormat, owned });
    setAddedByKey((prev) => ({ ...prev, [item.key]: created.id }));
  };

  const handleQuickSwitchStatus = (book: BookEntry, nextStatus: ReadingStatus) => {
    const today = todayIsoDate();
    const readCycles = [...(book.readCycles || [])];
    let currentPage = book.currentPage;
    let progressPercent = book.progressPercent;

    if (nextStatus === 'finished') {
      currentPage = book.pageCount || currentPage;
      progressPercent = 100;
      const openIdx = readCycles.findIndex((c) => !c.finishedAt);
      if (openIdx >= 0) {
        readCycles[openIdx] = { ...readCycles[openIdx], finishedAt: today };
      } else if (!readCycles.some((c) => c.finishedAt)) {
        readCycles.push({
          id: `cyc-${Date.now().toString(36)}`,
          startedAt: today,
          finishedAt: today,
          format: book.format,
          rating: book.rating,
        });
      }
    } else if (nextStatus === 'currently_reading' && !readCycles.some((c) => !c.finishedAt)) {
      readCycles.push({
        id: `cyc-${Date.now().toString(36)}`,
        startedAt: today,
        format: book.format,
      });
    }

    onUpdateBook({
      ...book,
      status: nextStatus,
      currentPage,
      progressPercent,
      readCycles,
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return;
    const manualResult: BookSearchResult = {
      key: `manual:${Date.now()}`,
      source: 'open_library',
      title: mTitle.trim(),
      authors: mAuthor
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      isbn13: mIsbn.replace(/[^0-9X]/gi, '').length === 13 ? mIsbn.replace(/[^0-9X]/gi, '') : undefined,
      isbn10: mIsbn.replace(/[^0-9X]/gi, '').length === 10 ? mIsbn.replace(/[^0-9X]/gi, '') : undefined,
      pageCount: mPages ? Number(mPages) : undefined,
      publishedYear: mYear ? Number(mYear) : undefined,
      coverUrl: mCover.trim() || undefined,
      genres: mGenres,
      description: mDesc.trim() || undefined,
    };
    if (manualResult.authors.length === 0) manualResult.authors = ['Unknown Author'];
    onAddBook(manualResult, { status: selectedStatus, format: selectedFormat, owned });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-espresso-950/65 backdrop-blur-sm p-3 sm:p-5 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="shelf-card w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-fadeUp"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-parchment-300 dark:border-espresso-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-serif text-xl font-bold">Add to Your Shelf</h2>
            <div className="flex p-0.5 rounded-lg bg-parchment-200 dark:bg-espresso-800 text-xs">
              <button
                type="button"
                onClick={() => setTab('search')}
                className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                  tab === 'search'
                    ? 'bg-parchment-50 dark:bg-espresso-900 text-ink dark:text-white shadow-sm'
                    : 'text-ink-muted dark:text-[#A89989]'
                }`}
              >
                <Search className="w-3.5 h-3.5" /> Search API
              </button>
              <button
                type="button"
                onClick={() => setTab('manual')}
                className={`px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
                  tab === 'manual'
                    ? 'bg-parchment-50 dark:bg-espresso-900 text-ink dark:text-white shadow-sm'
                    : 'text-ink-muted dark:text-[#A89989]'
                }`}
              >
                <PenLine className="w-3.5 h-3.5" /> Manual Entry
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-ink-soft hover:text-ink dark:hover:text-white hover:bg-parchment-200 dark:hover:bg-espresso-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Format & Ownership Bar */}
        <div className="px-5 py-2.5 bg-parchment-200/50 dark:bg-espresso-850 border-b border-parchment-300/80 dark:border-espresso-700/80 flex flex-wrap items-center gap-2.5 text-xs">
          {tab === 'manual' && (
            <>
              <span className="font-mono uppercase tracking-wider text-[10px] font-semibold text-ink-soft">
                Shelf:
              </span>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value as ReadingStatus)}
                className="px-2.5 py-1.5 rounded-lg bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 font-medium text-xs"
              >
                {(Object.keys(STATUS_LABELS) as ReadingStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </>
          )}

          <span className="font-mono uppercase tracking-wider text-[10px] font-semibold text-ink-soft">
            Format:
          </span>
          <select
            value={selectedFormat}
            onChange={(e) => setSelectedFormat(e.target.value as BookFormat)}
            className="px-2.5 py-1.5 rounded-lg bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 font-medium text-xs"
          >
            {(Object.keys(FORMAT_LABELS) as BookFormat[]).map((fmt) => (
              <option key={fmt} value={fmt}>
                {FORMAT_LABELS[fmt]}
              </option>
            ))}
          </select>

          {tab === 'search' && (
            <div className="inline-flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-terracotta dark:text-terracotta-light" />
              <select
                value={searchLanguage}
                onChange={(e) => {
                  setSearchLanguage(e.target.value);
                  onChangeDefaultLanguage(e.target.value);
                }}
                aria-label="Search language"
                className="px-2.5 py-1.5 rounded-lg bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 font-medium text-xs"
              >
                {SEARCH_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 cursor-pointer ml-auto select-none font-medium text-ink-muted dark:text-[#C5B7A7]">
            <input
              type="checkbox"
              checked={owned}
              onChange={(e) => setOwned(e.target.checked)}
              className="rounded accent-terracotta"
            />
            <span>I own this copy</span>
          </label>
        </div>

        {tab === 'search' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Search Input + Barcode Button */}
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-soft absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by book title, author, or ISBN-10 / ISBN-13..."
                  className="shelf-input pl-10 pr-10"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={scannerOpen ? stopScanner : startScanner}
                className="shelf-btn-secondary px-3.5 shrink-0"
                title="Scan physical book ISBN barcode"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden sm:inline">Scan ISBN</span>
              </button>
            </div>

            {/* Detected ISBN Badge / Sources */}
            {(detectedIsbn || sourcesUsed.length > 0) && query.trim().length >= 2 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                {detectedIsbn && (
                  <span className="shelf-pill bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light">
                    <Barcode className="w-3.5 h-3.5" />
                    ISBN detected: {detectedIsbn}
                  </span>
                )}
                {sourcesUsed.length > 0 && (
                  <span className="text-ink-soft">
                    Sources: {sourcesUsed.join(' + ')}
                  </span>
                )}
              </div>
            )}

            {/* Live Camera Scanner */}
            {scannerOpen && (
              <div className="rounded-2xl overflow-hidden border border-parchment-300 dark:border-espresso-700 bg-black relative">
                <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between text-white text-xs">
                  <span>Point camera at the ISBN barcode on the back cover</span>
                  <button
                    type="button"
                    onClick={stopScanner}
                    className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {scannerError && (
              <p className="text-xs text-terracotta dark:text-terracotta-light bg-terracotta-soft/60 dark:bg-terracotta/15 px-3.5 py-2.5 rounded-xl">
                {scannerError}
              </p>
            )}

            {/* Preview Drawer inside Modal */}
            {previewBook ? (
              <div className="space-y-4 animate-fadeIn">
                <button
                  type="button"
                  onClick={() => setPreviewBook(null)}
                  className="text-xs font-semibold text-terracotta dark:text-terracotta-light hover:underline"
                >
                  ← Back to search results
                </button>
                <div className="flex flex-col sm:flex-row gap-5">
                  <BookCover
                    title={previewBook.title}
                    author={previewBook.authors[0]}
                    coverUrl={previewBook.coverUrl}
                    size="lg"
                  />
                  <div className="flex-1 space-y-2.5">
                    <div>
                      <h3 className="font-serif text-2xl font-bold leading-snug">
                        {previewBook.title}
                      </h3>
                      {previewBook.subtitle && (
                        <p className="text-sm text-ink-muted dark:text-[#B9AA9A]">
                          {previewBook.subtitle}
                        </p>
                      )}
                      <p className="text-sm font-medium mt-1">
                        by {previewBook.authors.join(', ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-mono text-ink-muted dark:text-[#A89989]">
                      {previewBook.publishedYear && <span>{previewBook.publishedYear}</span>}
                      {previewBook.pageCount && <span>• {previewBook.pageCount} pages</span>}
                      {previewBook.isbn13 && <span>• ISBN {previewBook.isbn13}</span>}
                    </div>
                    {previewBook.genres.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {previewBook.genres.map((g) => (
                          <span
                            key={g}
                            className="shelf-pill bg-parchment-200 dark:bg-espresso-800 text-ink-muted dark:text-[#C5B7A7]"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    )}
                    {previewBook.description && (
                      <p className="text-xs leading-relaxed text-ink-muted dark:text-[#C5B7A7] max-h-40 overflow-y-auto pr-1">
                        {previewBook.description}
                      </p>
                    )}
                    <div className="pt-2 space-y-2.5">
                      {(() => {
                        const existing = findExistingBook(previewBook);
                        if (existing) {
                          return (
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="shelf-pill bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light px-3 py-1.5 font-semibold">
                                <Check className="w-4 h-4" />
                                {existing.status === 'finished'
                                  ? 'Read'
                                  : STATUS_LABELS[existing.status]}
                              </span>
                              <select
                                value={existing.status}
                                onChange={(e) =>
                                  handleQuickSwitchStatus(
                                    existing,
                                    e.target.value as ReadingStatus
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-parchment-200 dark:bg-espresso-800 text-xs font-medium"
                              >
                                <option value="want_to_read">Want to Read</option>
                                <option value="currently_reading">Currently Reading</option>
                                <option value="finished">Read</option>
                                <option value="paused">Paused</option>
                                <option value="dnf">Did Not Finish</option>
                              </select>
                              {existing.status === 'finished' && (
                                <div className="flex items-center gap-1.5 pl-1">
                                  <span className="text-[11px] font-mono text-ink-soft">Rate:</span>
                                  <StarRating
                                    value={existing.rating}
                                    onChange={(val) => onUpdateBook({ ...existing, rating: val })}
                                    size="sm"
                                    showNumeric
                                  />
                                </div>
                              )}
                            </div>
                          );
                        }
                        return (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(previewBook, 'want_to_read')}
                              className="shelf-btn-primary text-xs py-2"
                            >
                              <BookmarkPlus className="w-4 h-4" />
                              <span>Want to Read</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(previewBook, 'finished')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sage hover:bg-[#325747] text-white font-semibold text-xs shadow-sm active:scale-[0.98] transition-all"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Read</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(previewBook, 'currently_reading')}
                              className="shelf-btn-secondary text-xs py-2"
                            >
                              <BookOpen className="w-4 h-4" />
                              <span>Reading</span>
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>
            ) : isSearching ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-ink-soft">
                <Loader2 className="w-6 h-6 animate-spin text-terracotta" />
                <p className="text-xs font-mono">Searching Google Books & Open Library...</p>
              </div>
            ) : searchError && results.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm text-terracotta dark:text-terracotta-light">{searchError}</p>
                <button
                  type="button"
                  onClick={() => setTab('manual')}
                  className="shelf-btn-secondary text-xs"
                >
                  Add manually instead
                </button>
              </div>
            ) : results.length > 0 ? (
              <div className="divide-y divide-parchment-300/70 dark:divide-espresso-700/70">
                {results.map((item) => {
                  const existing = findExistingBook(item);
                  return (
                    <div
                      key={item.key}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 group"
                    >
                      <div className="flex items-center gap-3.5 flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => setPreviewBook(item)}
                          className="shrink-0 hover:scale-[1.03] transition-transform"
                        >
                          <BookCover
                            title={item.title}
                            author={item.authors[0]}
                            coverUrl={item.coverUrl}
                            size="sm"
                          />
                        </button>

                        <div
                          className="flex-1 min-w-0 cursor-pointer"
                          onClick={() => setPreviewBook(item)}
                        >
                          <h4 className="font-serif font-semibold text-base leading-snug truncate group-hover:text-terracotta dark:group-hover:text-terracotta-light transition-colors">
                            {item.title}
                          </h4>
                          <p className="text-xs text-ink-muted dark:text-[#B9AA9A] truncate">
                            {item.authors.join(', ')}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-mono text-ink-soft">
                            {item.publishedYear && <span>{item.publishedYear}</span>}
                            {item.pageCount && <span>• {item.pageCount}p</span>}
                            {item.isbn13 && <span>• {item.isbn13}</span>}
                            {item.language && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${
                                  item.language !== 'en'
                                    ? 'bg-amberbook-soft dark:bg-amberbook/20 text-amberbook dark:text-amberbook-light'
                                    : 'bg-parchment-200 dark:bg-espresso-800 text-ink-soft'
                                }`}
                              >
                                {item.language}
                              </span>
                            )}
                            {item.genres[0] && (
                              <span className="px-1.5 py-0.5 rounded bg-parchment-200 dark:bg-espresso-800 text-[10px]">
                                {item.genres[0]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-wrap items-center gap-1.5 sm:justify-end">
                        {existing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {existing.status === 'finished' && (
                              <StarRating
                                value={existing.rating}
                                onChange={(val) => onUpdateBook({ ...existing, rating: val })}
                                size="xs"
                                showNumeric
                              />
                            )}
                            <span className="shelf-pill bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light px-2.5 py-1 font-semibold">
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {existing.status === 'finished'
                                  ? 'Read'
                                  : existing.status === 'currently_reading'
                                  ? 'Reading'
                                  : STATUS_LABELS[existing.status]}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(item, 'want_to_read')}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-terracotta hover:bg-terracotta-hover dark:bg-terracotta-light dark:hover:bg-terracotta text-white font-semibold text-xs shadow-sm active:scale-[0.98] transition-all"
                              title="Add to Want to Read"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>Want to Read</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(item, 'finished')}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sage hover:bg-[#325747] text-white font-semibold text-xs shadow-sm active:scale-[0.98] transition-all"
                              title="Mark as already Read"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Read</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(item, 'currently_reading')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-parchment-200/90 hover:bg-parchment-300 dark:bg-espresso-800 dark:hover:bg-espresso-700 text-ink dark:text-[#F5EDE2] font-medium text-xs border border-parchment-300 dark:border-espresso-700 active:scale-[0.98] transition-all"
                              title="Start reading now"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">Reading</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-parchment-200 dark:bg-espresso-800 flex items-center justify-center text-terracotta dark:text-terracotta-light">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="font-serif text-lg font-semibold">
                    Search millions of books for free
                  </p>
                  <p className="text-xs text-ink-muted dark:text-[#A89989] max-w-sm mx-auto">
                    Type a book title, author name, or paste an ISBN-10 / ISBN-13. Powered by Google Books + Open Library.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  {['Project Hail Mary', 'Atomic Habits', '9780143127741', 'Dune Frank Herbert'].map(
                    (sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setQuery(sample)}
                        className="px-3 py-1.5 rounded-full text-xs bg-parchment-200/80 dark:bg-espresso-800 hover:bg-parchment-300 dark:hover:bg-espresso-700 text-ink-muted dark:text-[#C5B7A7] transition-colors"
                      >
                        Try “{sample}”
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Manual Entry Form */
          <form onSubmit={handleManualSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-ink-muted">Book Title *</label>
                <input
                  required
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  placeholder="e.g. The Design of Everyday Things"
                  className="shelf-input"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Author(s)</label>
                <input
                  value={mAuthor}
                  onChange={(e) => setMAuthor(e.target.value)}
                  placeholder="Comma-separated authors"
                  className="shelf-input"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">ISBN (optional)</label>
                <input
                  value={mIsbn}
                  onChange={(e) => setMIsbn(e.target.value)}
                  placeholder="ISBN-10 or ISBN-13"
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Page Count</label>
                <input
                  type="number"
                  min={1}
                  value={mPages}
                  onChange={(e) => setMPages(e.target.value)}
                  placeholder="e.g. 340"
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">Published Year</label>
                <input
                  type="number"
                  value={mYear}
                  onChange={(e) => setMYear(e.target.value)}
                  placeholder="e.g. 2021"
                  className="shelf-input font-mono"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-ink-muted">Cover Image URL (optional)</label>
                <input
                  type="url"
                  value={mCover}
                  onChange={(e) => setMCover(e.target.value)}
                  placeholder="https://..."
                  className="shelf-input"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink-muted">Genres</label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_GENRES.slice(0, 12).map((g) => {
                  const active = mGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setMGenres((prev) =>
                          active ? prev.filter((x) => x !== g) : [...prev, g]
                        )
                      }
                      className={`shelf-pill border ${
                        active
                          ? 'bg-terracotta text-white border-terracotta'
                          : 'bg-parchment-200/70 dark:bg-espresso-800 border-transparent text-ink-muted dark:text-[#C5B7A7]'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">Synopsis / Notes</label>
              <textarea
                rows={3}
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                placeholder="Optional description..."
                className="shelf-input resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="shelf-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="shelf-btn-primary">
                <BookPlus className="w-4 h-4" />
                <span>Add Book to Shelf</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
