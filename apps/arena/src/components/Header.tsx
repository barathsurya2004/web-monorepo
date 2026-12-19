import { useEffect, useRef } from 'react';
import { Bookmark, RefreshCw, Search, Star, X } from 'lucide-react';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  liveCount: number;
  favoritesOnly: boolean;
  favoritesCount: number;
  followedTeamsCount: number;
  onToggleFavoritesOnly: () => void;
  onOpenFollowTeams: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onLogoClick: () => void;
  onOpenCommandPalette: () => void;
  isWatching: boolean;
}

export function Header({
  searchQuery,
  onSearchChange,
  liveCount,
  favoritesOnly,
  favoritesCount,
  followedTeamsCount,
  onToggleFavoritesOnly,
  onOpenFollowTeams,
  isRefreshing,
  onRefresh,
  onLogoClick,
  onOpenCommandPalette,
  isWatching,
}: HeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-obsidian-950/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Crisp Broadcast Wordmark + Live Counter */}
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={onLogoClick}
            className="group flex items-center gap-2 focus:outline-none"
          >
            <span className="h-2 w-2 rounded-[2px] bg-live animate-livePulse" />
            <span className="font-display text-2xl font-extrabold uppercase tracking-[0.06em] text-white leading-none">
              ARENA
            </span>
          </button>

          <div className="hidden md:flex items-center gap-2 border-l border-white/[0.08] pl-5 text-xs text-zinc-400">
            <span className="font-mono font-semibold text-white tabular-nums">
              {liveCount}
            </span>
            <span className="uppercase tracking-[0.12em] text-[10px] text-zinc-500">
              Live Feeds
            </span>
          </div>
        </div>

        {/* Center: Clean Search Bar (browse mode) */}
        {!isWatching && (
          <div className="relative hidden sm:flex flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter teams, leagues..."
              className="h-8 w-full rounded-md border border-white/[0.08] bg-obsidian-900 pl-8 pr-10 text-xs text-zinc-100 placeholder:text-zinc-500 transition-colors focus:border-white/25 focus:bg-obsidian-850 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-white"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-zinc-600">
                /
              </kbd>
            )}
          </div>
        )}

        {/* Right: Minimal Utility Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden sm:inline-flex h-8 items-center gap-2 rounded-md border border-white/[0.08] bg-obsidian-900 px-2.5 text-xs text-zinc-400 transition-colors hover:border-white/20 hover:text-white"
            title="Quick jump to any match (⌘K)"
          >
            <Search className="h-3 w-3" />
            <span className="hidden lg:inline">Jump</span>
            <kbd className="font-mono text-[10px] text-zinc-500">⌘K</kbd>
          </button>

          {!isWatching && (
            <button
              type="button"
              onClick={onOpenFollowTeams}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                followedTeamsCount > 0
                  ? 'border-amber-400/35 bg-amber-400/10 text-amber-200 hover:bg-amber-400/15'
                  : 'border-white/[0.08] bg-obsidian-900 text-zinc-400 hover:border-white/20 hover:text-white'
              }`}
              title="Follow teams to pin their schedule"
            >
              <Star
                className={`h-3.5 w-3.5 ${
                  followedTeamsCount > 0 ? 'fill-amber-400 text-amber-400' : ''
                }`}
              />
              <span className="hidden sm:inline">Teams</span>
              {followedTeamsCount > 0 && (
                <span className="font-mono text-[10px] tabular-nums opacity-80">
                  {followedTeamsCount}
                </span>
              )}
            </button>
          )}

          {!isWatching && (
            <button
              type="button"
              onClick={onToggleFavoritesOnly}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                favoritesOnly
                  ? 'border-white/30 bg-white text-black'
                  : 'border-white/[0.08] bg-obsidian-900 text-zinc-400 hover:border-white/20 hover:text-white'
              }`}
              title="Saved matches"
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-black' : ''}`}
              />
              <span className="hidden sm:inline">Saved</span>
              {favoritesCount > 0 && (
                <span className="font-mono text-[10px] tabular-nums opacity-75">
                  {favoritesCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-obsidian-900 text-zinc-400 transition-colors hover:border-white/20 hover:text-white disabled:opacity-40"
            title="Refresh streams"
            aria-label="Refresh streams"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Mobile Search */}
      {!isWatching && (
        <div className="border-t border-white/[0.06] px-4 py-2 sm:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter teams, leagues..."
              className="h-8 w-full rounded-md border border-white/[0.08] bg-obsidian-900 pl-8 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
