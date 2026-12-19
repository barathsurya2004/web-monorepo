import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  Cloud,
  CloudOff,
  Home,
  Library,
  Loader2,
  Moon,
  Quote,
  RefreshCw,
  Search,
  Sun,
  Target,
} from 'lucide-react';
import { ActiveTab, BookEntry } from './types';
import { useLibrary } from './hooks/useLibrary';
import {
  lockVault,
  needsVaultUnlock,
  setLocalModeForced,
  verifyAndUnlockSheets,
} from './services/storage';
import { VaultLockScreen } from './components/VaultLockScreen';
import { BookSearchModal } from './components/BookSearchModal';
import { BookDetailDrawer } from './components/BookDetailDrawer';
import { ProgressLogModal } from './components/ProgressLogModal';
import { DashboardView } from './views/DashboardView';
import { LibraryView } from './views/LibraryView';
import { ChallengesView } from './views/ChallengesView';
import { QuotesView } from './views/QuotesView';
import { InsightsView } from './views/InsightsView';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Desk', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'challenges', label: 'Goals & Picks', icon: Target },
  { id: 'quotes', label: 'Quotes', icon: Quote },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
];

export default function App() {
  const [vaultLocked, setVaultLocked] = useState<boolean>(() => needsVaultUnlock());
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [progressBookId, setProgressBookId] = useState<string | null>(null);

  const library = useLibrary(!vaultLocked);
  const { data, syncMode, syncStatus, syncError } = library;

  // Apply warm light/dark theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    const pref = data.settings.theme;
    const applyDark =
      pref === 'dark' ||
      (pref === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', applyDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', applyDark ? '#14100D' : '#FAF6EE');
    }
  }, [data.settings.theme]);

  // Global Cmd/Ctrl+K shortcut to open book search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUnlock = async (key: string, customScriptUrl?: string) => {
    const snap = await verifyAndUnlockSheets(key, customScriptUrl);
    library.setData(snap);
    library.setSyncMode('sheets');
    setVaultLocked(false);
  };

  const handleContinueLocal = () => {
    setLocalModeForced(true);
    library.setSyncMode('local');
    setVaultLocked(false);
  };

  const handleLockVault = () => {
    lockVault();
    setSelectedBookId(null);
    setProgressBookId(null);
    setVaultLocked(true);
  };

  if (vaultLocked) {
    return (
      <VaultLockScreen
        onUnlock={handleUnlock}
        onContinueLocal={handleContinueLocal}
      />
    );
  }

  const selectedBook: BookEntry | undefined = selectedBookId
    ? data.books.find((b) => b.id === selectedBookId)
    : undefined;
  const progressBook: BookEntry | undefined = progressBookId
    ? data.books.find((b) => b.id === progressBookId)
    : undefined;

  const isDark =
    data.settings.theme === 'dark' ||
    (data.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-parchment-100 dark:bg-espresso-950 text-ink dark:text-[#F5EDE2] flex flex-col md:flex-row">
      {/* Desktop Warm Library Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-parchment-300/90 dark:border-espresso-700/80 bg-parchment-50/90 dark:bg-espresso-900/95 backdrop-blur px-4 py-6 justify-between z-30">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-espresso-900 dark:bg-espresso-800 border border-amberbook/60 flex items-center justify-center text-amberbook-light shadow-sm">
                <BookMarked className="w-5 h-5" />
              </div>
              <div>
                <span className="font-serif text-xl font-bold tracking-tight block leading-none">
                  Shelf
                </span>
                <span className="text-[10px] font-mono uppercase tracking-widest text-ink-soft">
                  Personal Library
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => library.updateSettings({ theme: isDark ? 'light' : 'dark' })}
              className="p-2 rounded-xl text-ink-soft hover:text-terracotta hover:bg-parchment-200 dark:hover:bg-espresso-800 transition-colors"
              title={isDark ? 'Switch to Warm Parchment' : 'Switch to Candlelit Dark'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Quick Search Trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-parchment-100 dark:bg-espresso-850 hover:border-terracotta/50 border border-parchment-300 dark:border-espresso-700 flex items-center justify-between text-xs text-ink-soft transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-terracotta dark:text-terracotta-light" />
              <span>Search books / ISBN...</span>
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-parchment-200 dark:bg-espresso-800">
              ⌘K
            </kbd>
          </button>

          {/* Navigation */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    active
                      ? 'bg-terracotta text-white shadow-sm'
                      : 'text-ink-muted dark:text-[#B9AA9A] hover:bg-parchment-200/70 dark:hover:bg-espresso-800 hover:text-ink dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.id === 'library' && data.books.length > 0 && (
                    <span
                      className={`ml-auto font-mono text-[11px] ${
                        active ? 'text-white/80' : 'text-ink-soft'
                      }`}
                    >
                      {data.books.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sync Status Footer */}
        <div className="pt-4 border-t border-parchment-300/80 dark:border-espresso-700/80 space-y-2 px-1">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-muted dark:text-[#A89989]">
              {syncMode === 'sheets' ? (
                syncStatus === 'syncing' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amberbook" />
                    <span>Syncing Sheet...</span>
                  </>
                ) : (
                  <>
                    <Cloud className="w-3.5 h-3.5 text-sage dark:text-sage-light" />
                    <span>Google Sheets</span>
                  </>
                )
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-ink-soft" />
                  <span>Local Mode</span>
                </>
              )}
            </span>
            {syncMode === 'sheets' && (
              <button
                type="button"
                onClick={() => library.refreshFromSheets(true)}
                className="p-1 rounded-lg text-ink-soft hover:text-terracotta"
                title="Sync now"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {syncError && (
            <p className="text-[10px] text-terracotta dark:text-terracotta-light leading-snug">
              {syncError}
            </p>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 px-4 py-3 bg-parchment-50/95 dark:bg-espresso-900/95 backdrop-blur border-b border-parchment-300/80 dark:border-espresso-700/80 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-espresso-900 dark:bg-espresso-800 border border-amberbook/60 flex items-center justify-center text-amberbook-light">
            <BookMarked className="w-4 h-4" />
          </div>
          <span className="font-serif text-lg font-bold">Shelf</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="p-2 rounded-xl bg-terracotta text-white"
            aria-label="Search and add book"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => library.updateSettings({ theme: isDark ? 'light' : 'dark' })}
            className="p-2 rounded-xl bg-parchment-200 dark:bg-espresso-800 text-ink-muted"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {library.isInitialLoading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-ink-soft">
              <Loader2 className="w-7 h-7 animate-spin text-terracotta" />
              <p className="text-xs font-mono">Loading your library from Google Sheets...</p>
            </div>
          ) : (
            <>
              {activeTab === 'home' && (
                <DashboardView
                  userName={data.settings.userName}
                  books={data.books}
                  sessions={data.sessions}
                  quotes={data.quotes}
                  challenges={data.challenges}
                  recommendations={data.recommendations}
                  onOpenSearch={() => setSearchOpen(true)}
                  onSelectBook={(b) => setSelectedBookId(b.id)}
                  onOpenProgress={(b) => setProgressBookId(b.id)}
                  onAcceptRecommendation={library.acceptRecommendation}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'library' && (
                <LibraryView
                  books={data.books}
                  lists={data.lists}
                  onSelectBook={(b) => setSelectedBookId(b.id)}
                  onOpenSearch={() => setSearchOpen(true)}
                  onUpsertList={library.upsertList}
                  onDeleteList={library.deleteList}
                />
              )}

              {activeTab === 'challenges' && (
                <ChallengesView
                  books={data.books}
                  sessions={data.sessions}
                  quotes={data.quotes}
                  challenges={data.challenges}
                  goals={data.goals}
                  recommendations={data.recommendations}
                  onUpsertAnnualChallenge={library.upsertAnnualChallenge}
                  onUpsertCustomChallenge={library.upsertCustomChallenge}
                  onDeleteCustomChallenge={library.deleteCustomChallenge}
                  onAcceptRecommendation={library.acceptRecommendation}
                  onUpdateRecommendationStatus={library.updateRecommendationStatus}
                  onDeleteRecommendation={library.deleteRecommendation}
                  onImportRecommendations={library.importRecommendationsBatch}
                  onSelectBook={(b) => setSelectedBookId(b.id)}
                />
              )}

              {activeTab === 'quotes' && (
                <QuotesView
                  books={data.books}
                  quotes={data.quotes}
                  onAddQuote={library.addQuote}
                  onDeleteQuote={library.deleteQuote}
                  onSelectBook={(b) => setSelectedBookId(b.id)}
                />
              )}

              {activeTab === 'insights' && (
                <InsightsView
                  snapshot={data}
                  syncMode={syncMode}
                  onRefreshSheets={library.refreshFromSheets}
                  onLockVault={handleLockVault}
                  onConnectedSheets={(snap) => {
                    library.setData(snap);
                    library.setSyncMode('sheets');
                  }}
                  onUpdateSettings={library.updateSettings}
                  onImportBooks={library.importBooksBatch}
                  onRestoreSnapshot={library.restoreSnapshot}
                  onSelectBook={(b) => setSelectedBookId(b.id)}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-parchment-50/95 dark:bg-espresso-900/95 backdrop-blur border-t border-parchment-300/90 dark:border-espresso-700/80 px-2 py-1.5 flex items-center justify-around">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[10px] font-semibold transition-colors ${
                active
                  ? 'text-terracotta dark:text-terracotta-light'
                  : 'text-ink-soft'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Modals & Drawers */}
      {searchOpen && (
        <BookSearchModal
          existingBooks={data.books}
          defaultFormat={data.settings.defaultFormat}
          defaultLanguage={data.settings.searchLanguage || 'en'}
          onChangeDefaultLanguage={(lang) => library.updateSettings({ searchLanguage: lang })}
          onClose={() => setSearchOpen(false)}
          onAddBook={(res, opts) => library.addBookFromSearch(res, opts)}
          onUpdateBook={library.upsertBook}
        />
      )}

      {selectedBook && (
        <BookDetailDrawer
          book={selectedBook}
          lists={data.lists}
          sessions={data.sessions}
          quotes={data.quotes}
          showSubRatings={data.settings.showSubRatings}
          onClose={() => setSelectedBookId(null)}
          onUpdateBook={library.upsertBook}
          onDeleteBook={library.deleteBook}
          onOpenProgress={(b) => setProgressBookId(b.id)}
          onToggleList={library.toggleBookInList}
          onAddQuote={library.addQuote}
          onDeleteQuote={library.deleteQuote}
          onDeleteSession={library.deleteSession}
        />
      )}

      {progressBook && (
        <ProgressLogModal
          book={progressBook}
          onClose={() => setProgressBookId(null)}
          onLog={(opts) => library.logReadingProgress(progressBook.id, opts)}
        />
      )}
    </div>
  );
}
