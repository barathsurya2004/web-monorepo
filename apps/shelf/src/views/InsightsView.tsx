import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Lock,
  RefreshCw,
  Settings,
  Upload,
} from 'lucide-react';
import {
  BookEntry,
  BookFormat,
  FORMAT_LABELS,
  ReadingSession,
  SEARCH_LANGUAGE_OPTIONS,
  ShelfDataSnapshot,
  ShelfSettings,
  ThemePreference,
} from '../types';
import { computeYearlyInsights } from '../utils/analytics';
import { downloadJsonBackup, parseGoodreadsCsv } from '../services/goodreadsImport';
import {
  getAppsScriptUrl,
  getGoogleSheetId,
  getGoogleSheetUrl,
  saveSheetConnectionConfig,
  SyncMode,
  verifyAndUnlockSheets,
} from '../services/storage';
import { BookCover } from '../components/BookCover';

interface InsightsViewProps {
  snapshot: ShelfDataSnapshot;
  syncMode: SyncMode;
  onRefreshSheets: (force: boolean) => Promise<void>;
  onLockVault: () => void;
  onConnectedSheets: (snapshot: ShelfDataSnapshot) => void;
  onUpdateSettings: (partial: Partial<ShelfSettings>) => void;
  onImportBooks: (books: BookEntry[]) => number;
  onRestoreSnapshot: (snapshot: ShelfDataSnapshot) => void;
  onSelectBook: (book: BookEntry) => void;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const InsightsView: React.FC<InsightsViewProps> = ({
  snapshot,
  syncMode,
  onRefreshSheets,
  onLockVault,
  onConnectedSheets,
  onUpdateSettings,
  onImportBooks,
  onRestoreSnapshot,
  onSelectBook,
}) => {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [subTab, setSubTab] = useState<'analytics' | 'settings'>('analytics');
  const [importMessage, setImportMessage] = useState<string | null>(null);

  // Google Sheets setup form inside Settings
  const [scriptUrl, setScriptUrl] = useState(() => getAppsScriptUrl());
  const [sheetId, setSheetId] = useState(() => getGoogleSheetId());
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectMsg, setConnectMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const insights = useMemo(
    () => computeYearlyInsights(snapshot.books, snapshot.sessions, selectedYear),
    [snapshot.books, snapshot.sessions, selectedYear]
  );

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear + 1, currentYear, currentYear - 1]);
    snapshot.books.forEach((b) =>
      b.readCycles.forEach((c) => {
        if (c.finishedAt) set.add(Number(c.finishedAt.slice(0, 4)));
      })
    );
    return Array.from(set)
      .filter((y) => y > 1990)
      .sort((a, b) => b - a);
  }, [snapshot.books, currentYear]);

  const maxMonthlyBooks = Math.max(1, ...insights.monthlyBooks);
  const maxRatingBucket = Math.max(1, ...insights.ratingBuckets.map((b) => b.count));

  const handleGoodreadsCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseGoodreadsCsv(text);
    const addedCount = onImportBooks(parsed);
    setImportMessage(
      `Imported ${addedCount} new book${addedCount === 1 ? '' : 's'} from Goodreads CSV (${
        parsed.length - addedCount
      } duplicates skipped).`
    );
    e.target.value = '';
  };

  const handleJsonRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ShelfDataSnapshot;
      if (!Array.isArray(parsed.books)) throw new Error('Invalid backup file');
      onRestoreSnapshot(parsed);
      setImportMessage(`Restored backup with ${parsed.books.length} books.`);
    } catch {
      setImportMessage('Could not parse JSON backup file.');
    }
    e.target.value = '';
  };

  const handleConnectSheets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scriptUrl.trim() || !apiKeyInput.trim()) return;
    setConnecting(true);
    setConnectMsg(null);
    try {
      saveSheetConnectionConfig(scriptUrl.trim(), sheetId.trim());
      const remoteSnap = await verifyAndUnlockSheets(apiKeyInput.trim(), scriptUrl.trim());
      onConnectedSheets(remoteSnap);
      setApiKeyInput('');
      setConnectMsg({ type: 'ok', text: 'Connected & synced with your Google Sheet!' });
    } catch (err: any) {
      setConnectMsg({
        type: 'err',
        text: err?.message || 'Could not connect. Check URL and API_KEY.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const sheetUrl = getGoogleSheetUrl();

  return (
    <div className="space-y-6 animate-fadeUp">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-terracotta dark:text-terracotta-light font-semibold">
            Reading Reflection & Vault
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">Insights & Settings</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex p-1 rounded-xl bg-parchment-200 dark:bg-espresso-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSubTab('analytics')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 ${
                subTab === 'analytics'
                  ? 'bg-parchment-50 dark:bg-espresso-900 shadow-sm'
                  : 'text-ink-soft'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Year in Review
            </button>
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 ${
                subTab === 'settings'
                  ? 'bg-parchment-50 dark:bg-espresso-900 shadow-sm'
                  : 'text-ink-soft'
              }`}
            >
              <Settings className="w-3.5 h-3.5" /> Sync & Settings
            </button>
          </div>
          {subTab === 'analytics' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-2 rounded-xl bg-parchment-50 dark:bg-espresso-900 border border-parchment-300 dark:border-espresso-700 font-mono text-xs font-semibold"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {subTab === 'analytics' ? (
        <div className="space-y-5">
          {/* Top KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            {[
              { label: 'Books Finished', value: String(insights.booksFinished) },
              { label: 'Total Pages', value: insights.totalPages.toLocaleString() },
              {
                label: 'Average Rating',
                value: insights.averageRating ? `${insights.averageRating} ★` : '—',
              },
              {
                label: 'Avg Book Length',
                value: insights.averagePages ? `${insights.averagePages}p` : '—',
              },
              { label: 'Unique Authors', value: String(insights.uniqueAuthors) },
            ].map((kpi) => (
              <div key={kpi.label} className="shelf-card p-4 space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-wider text-ink-soft">
                  {kpi.label}
                </p>
                <p className="font-serif text-2xl font-bold">{kpi.value}</p>
              </div>
            ))}
          </div>

          {/* Monthly Books Bar Chart */}
          <section className="shelf-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-bold">
                Monthly Reading Rhythm ({selectedYear})
              </h2>
              <span className="text-xs font-mono text-ink-soft">Books finished per month</span>
            </div>
            <div className="grid grid-cols-12 gap-2 items-end h-44 pt-4">
              {insights.monthlyBooks.map((count, i) => {
                const heightPct = count > 0 ? Math.max(12, Math.round((count / maxMonthlyBooks) * 100)) : 4;
                return (
                  <div key={MONTH_LABELS[i]} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[11px] font-mono font-semibold text-ink-muted">
                      {count > 0 ? count : ''}
                    </span>
                    <div
                      title={`${MONTH_LABELS[i]}: ${count} books, ${insights.monthlyPages[i]} pages`}
                      className={`w-full max-w-[32px] rounded-t-lg transition-all ${
                        count > 0
                          ? 'bg-gradient-to-t from-terracotta to-amberbook'
                          : 'bg-parchment-200 dark:bg-espresso-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="text-[10px] font-mono text-ink-soft">{MONTH_LABELS[i]}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Rating Distribution + Genres + Formats */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Ratings */}
            <section className="shelf-card p-5 space-y-3.5">
              <h3 className="font-serif text-lg font-bold">Rating Distribution</h3>
              <div className="space-y-2.5">
                {insights.ratingBuckets.map((b) => (
                  <div key={b.label} className="flex items-center gap-3 text-xs">
                    <span className="w-16 font-mono text-ink-muted shrink-0">{b.label}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-parchment-200 dark:bg-espresso-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amberbook dark:bg-amberbook-light"
                        style={{ width: `${Math.round((b.count / maxRatingBucket) * 100)}%` }}
                      />
                    </div>
                    <span className="w-6 text-right font-mono font-semibold">{b.count}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Top Genres */}
            <section className="shelf-card p-5 space-y-3.5">
              <h3 className="font-serif text-lg font-bold">Top Genres</h3>
              {insights.genreBreakdown.length === 0 ? (
                <p className="text-xs text-ink-soft">Finish books in {selectedYear} to see your genre mix.</p>
              ) : (
                <div className="space-y-2">
                  {insights.genreBreakdown.map((g) => (
                    <div key={g.genre} className="flex items-center justify-between text-xs">
                      <span className="truncate">{g.genre}</span>
                      <span className="font-mono font-semibold px-2 py-0.5 rounded-md bg-parchment-200 dark:bg-espresso-800">
                        {g.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Format & Records */}
            <section className="shelf-card p-5 space-y-4">
              <h3 className="font-serif text-lg font-bold">Formats & Highlights</h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                {insights.formatBreakdown.map((f) => (
                  <div
                    key={f.format}
                    className="p-2.5 rounded-xl bg-parchment-100 dark:bg-espresso-850"
                  >
                    <p className="font-serif text-xl font-bold">{f.count}</p>
                    <p className="text-[10px] font-mono text-ink-soft truncate">
                      {FORMAT_LABELS[f.format].split(' ')[0]}
                    </p>
                  </div>
                ))}
              </div>

              {insights.longestBook && (
                <button
                  type="button"
                  onClick={() => onSelectBook(insights.longestBook!)}
                  className="w-full p-2.5 rounded-xl bg-parchment-100/70 dark:bg-espresso-850 flex items-center gap-3 text-left hover:border-terracotta/40 border border-transparent"
                >
                  <BookCover
                    title={insights.longestBook.title}
                    coverUrl={insights.longestBook.coverUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono uppercase text-terracotta dark:text-terracotta-light">
                      Longest Read · {insights.longestBook.pageCount}p
                    </p>
                    <p className="font-serif font-semibold text-xs truncate">
                      {insights.longestBook.title}
                    </p>
                  </div>
                </button>
              )}
            </section>
          </div>

          {/* Standout Favorites */}
          {insights.highestRatedBooks.length > 0 && (
            <section className="shelf-card p-5 space-y-3">
              <h3 className="font-serif text-lg font-bold">
                Standout Reads of {selectedYear} (4.5★+)
              </h3>
              <div className="flex flex-wrap gap-4">
                {insights.highestRatedBooks.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectBook(b)}
                    className="w-24 text-left space-y-1.5 group"
                  >
                    <BookCover
                      title={b.title}
                      author={b.authors[0]}
                      coverUrl={b.coverUrl}
                      size="md"
                      className="group-hover:-translate-y-1 transition-transform"
                    />
                    <p className="text-xs font-semibold line-clamp-1">{b.title}</p>
                    <p className="text-[11px] font-mono text-amberbook">{b.rating} ★</p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* SETTINGS, GOOGLE SHEETS SYNC & IMPORT/EXPORT */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Google Sheets 2-Way Sync (Penne Architecture) */}
          <section className="shelf-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-sage dark:text-sage-light" />
                <h2 className="font-serif text-lg font-bold">Google Sheets 2-Way Sync</h2>
              </div>
              <span
                className={`shelf-pill text-[11px] font-mono font-semibold ${
                  syncMode === 'sheets'
                    ? 'bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light'
                    : 'bg-parchment-200 dark:bg-espresso-800 text-ink-soft'
                }`}
              >
                {syncMode === 'sheets' ? (
                  <>
                    <Cloud className="w-3.5 h-3.5" /> Connected
                  </>
                ) : (
                  <>
                    <CloudOff className="w-3.5 h-3.5" /> Local Only
                  </>
                )}
              </span>
            </div>

            <p className="text-xs text-ink-muted dark:text-[#A89989] leading-relaxed">
              Just like <span className="font-mono font-semibold">penne-dashboard</span>, Shelf uses
              your private Google Sheet + Apps Script (<code className="font-mono">apps/shelf/apps-script/Code.gs</code>)
              so your library syncs free across phone & laptop while your API key stays only on this device.
            </p>

            {syncMode === 'sheets' ? (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onRefreshSheets(true)}
                    className="shelf-btn-secondary text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Force Sync Now
                  </button>
                  {sheetUrl && (
                    <a
                      href={sheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="shelf-btn-secondary text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open Google Sheet
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={onLockVault}
                    className="shelf-btn-secondary text-xs text-terracotta dark:text-terracotta-light border-terracotta/30"
                  >
                    <Lock className="w-3.5 h-3.5" /> Lock Vault
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConnectSheets} className="space-y-3 pt-1">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">
                    Apps Script Web App URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={scriptUrl}
                    onChange={(e) => setScriptUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="shelf-input font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">
                    Google Sheet ID (optional — for quick link)
                  </label>
                  <input
                    type="text"
                    value={sheetId}
                    onChange={(e) => setSheetId(e.target.value)}
                    placeholder="1aBcDeFg..."
                    className="shelf-input font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">
                    Access Key (API_KEY in Script Properties) *
                  </label>
                  <input
                    type="password"
                    required
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="shelf_..."
                    className="shelf-input font-mono text-xs"
                  />
                </div>
                {connectMsg && (
                  <p
                    className={`text-xs ${
                      connectMsg.type === 'ok'
                        ? 'text-sage dark:text-sage-light'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {connectMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={connecting}
                  className="shelf-btn-primary text-xs"
                >
                  {connecting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Connecting...
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3.5 h-3.5" /> Connect & Sync Google Sheet
                    </>
                  )}
                </button>
              </form>
            )}
          </section>

          {/* Preferences + Import/Export */}
          <div className="space-y-5">
            <section className="shelf-card p-5 space-y-4">
              <h2 className="font-serif text-lg font-bold">Personal Preferences</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Your Name</label>
                  <input
                    value={snapshot.settings.userName}
                    onChange={(e) => onUpdateSettings({ userName: e.target.value })}
                    className="shelf-input text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Theme</label>
                  <select
                    value={snapshot.settings.theme}
                    onChange={(e) =>
                      onUpdateSettings({ theme: e.target.value as ThemePreference })
                    }
                    className="shelf-input text-xs"
                  >
                    <option value="light">Warm Parchment (Light)</option>
                    <option value="dark">Candlelit Study (Dark)</option>
                    <option value="system">System Preference</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">Default Book Format</label>
                  <select
                    value={snapshot.settings.defaultFormat}
                    onChange={(e) =>
                      onUpdateSettings({ defaultFormat: e.target.value as BookFormat })
                    }
                    className="shelf-input text-xs"
                  >
                    {(Object.keys(FORMAT_LABELS) as BookFormat[]).map((f) => (
                      <option key={f} value={f}>
                        {FORMAT_LABELS[f]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-ink-muted">
                    Default Search Language
                  </label>
                  <select
                    value={snapshot.settings.searchLanguage || 'en'}
                    onChange={(e) => onUpdateSettings({ searchLanguage: e.target.value })}
                    className="shelf-input text-xs"
                  >
                    {SEARCH_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={snapshot.settings.showSubRatings}
                      onChange={(e) =>
                        onUpdateSettings({ showSubRatings: e.target.checked })
                      }
                      className="rounded accent-terracotta"
                    />
                    <span>Show sub-ratings (Writing, Pacing...)</span>
                  </label>
                </div>
              </div>
            </section>

            <section className="shelf-card p-5 space-y-4">
              <h2 className="font-serif text-lg font-bold">Import & Portability</h2>
              <p className="text-xs text-ink-muted dark:text-[#A89989]">
                Migrate from Goodreads in one click or download a complete JSON backup of your library.
              </p>

              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleGoodreadsCsvUpload}
                className="hidden"
              />
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleJsonRestore}
                className="hidden"
              />

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="shelf-btn-primary text-xs"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Goodreads CSV
                </button>
                <button
                  type="button"
                  onClick={() => downloadJsonBackup(snapshot)}
                  className="shelf-btn-secondary text-xs"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON Backup
                </button>
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="shelf-btn-secondary text-xs"
                >
                  <Upload className="w-3.5 h-3.5" /> Restore JSON
                </button>
              </div>

              {importMessage && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-sage-soft dark:bg-sage/20 text-sage dark:text-sage-light text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{importMessage}</span>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
