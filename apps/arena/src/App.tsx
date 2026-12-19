import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  LayoutGrid,
  List,
  Radio,
  RefreshCw,
  SearchX,
} from 'lucide-react';
import {
  fetchCategories,
  fetchStreamByKey,
  fetchStreams,
} from '@/api/streamfree';
import { CategoryRail } from '@/components/CategoryRail';
import { CommandPalette } from '@/components/CommandPalette';
import { FixtureRow } from '@/components/FixtureRow';
import { FollowedScheduleSection } from '@/components/FollowedScheduleSection';
import { FollowTeamsModal } from '@/components/FollowTeamsModal';
import { Header } from '@/components/Header';
import { HeroSpotlight } from '@/components/HeroSpotlight';
import { LeagueRail } from '@/components/LeagueRail';
import { LoadingSkeletons } from '@/components/LoadingSkeletons';
import { MatchCard } from '@/components/MatchCard';
import { PlayerView } from '@/components/PlayerView';
import { RecentlyWatchedStrip } from '@/components/RecentlyWatchedStrip';
import { useNowSeconds } from '@/hooks/useClockTick';
import { useFavorites } from '@/hooks/useFavorites';
import { useFollowedTeams } from '@/hooks/useFollowedTeams';
import { useRecentlyWatched } from '@/hooks/useRecentlyWatched';
import type { SportStream } from '@/types/stream';
import { getSportMeta, isStreamLive } from '@/utils/sports';

type SortMode = 'popular' | 'time';
type StatusFilter = 'all' | 'live' | 'upcoming';
type ViewMode = 'grid' | 'list';

function parseWatchKeyFromHash(): string | null {
  const hash = window.location.hash;
  if (!hash.startsWith('#watch/')) return null;
  const key = decodeURIComponent(hash.slice('#watch/'.length)).trim();
  return key || null;
}

export function App() {
  const [streams, setStreams] = useState<SportStream[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLeague, setSelectedLeague] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('popular');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [commandOpen, setCommandOpen] = useState(false);
  const [followModalOpen, setFollowModalOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [activeKey, setActiveKey] = useState<string | null>(() =>
    parseWatchKeyFromHash()
  );
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [directStream, setDirectStream] = useState<SportStream | null>(null);

  const nowSec = useNowSeconds(30_000);
  const { favorites, toggleFavorite, isFavorite } = useFavorites();
  const {
    followedTeams,
    isTeamFollowed,
    toggleFollowTeam,
    streamMatchesFollowedTeam,
  } = useFollowedTeams();
  const { recentKeys, recordWatched, clearRecent } = useRecentlyWatched();

  // Sync browser back/forward hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const nextKey = parseWatchKeyFromHash();
      if (nextKey) {
        setActiveKey(nextKey);
        setIsMiniPlayer(false);
      } else {
        setIsMiniPlayer(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const loadData = useCallback(async (forceRefresh = false, silent = false) => {
    if (!silent) {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
    }

    try {
      const [streamsRes, cats] = await Promise.all([
        fetchStreams({ forceRefresh }),
        fetchCategories({ forceRefresh }),
      ]);
      setStreams(streamsRes.data.streams ?? []);
      setLastUpdated(streamsRes.fetchedAt);
      setCategories(cats);
    } catch (err) {
      if (!silent) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load live sports streams.'
        );
      }
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Silent background auto-refresh every 90s when tab is visible
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData(true, true);
      }
    }, 90_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, loadData]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset league filter whenever sport changes
  useEffect(() => {
    setSelectedLeague('all');
  }, [selectedCategory]);

  // Resolve active stream from list or fetch directly if opened via deep link
  const activeStream = useMemo(() => {
    if (!activeKey) return null;
    const found = streams.find((s) => s.stream_key === activeKey);
    if (found) return found;
    if (directStream?.stream_key === activeKey) return directStream;
    return null;
  }, [activeKey, streams, directStream]);

  useEffect(() => {
    if (!activeKey || activeStream) return;
    const controller = new AbortController();
    fetchStreamByKey(activeKey, controller.signal)
      .then((s) => setDirectStream(s))
      .catch(() => {
        // Stream may have ended or returned 404
      });
    return () => controller.abort();
  }, [activeKey, activeStream]);

  const handleWatch = useCallback(
    (stream: SportStream) => {
      setActiveKey(stream.stream_key);
      setIsMiniPlayer(false);
      recordWatched(stream.stream_key);
      window.location.hash = `watch/${encodeURIComponent(stream.stream_key)}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [recordWatched]
  );

  const handleMinimize = useCallback(() => {
    setIsMiniPlayer(true);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const handleExpand = useCallback(() => {
    if (!activeKey) return;
    setIsMiniPlayer(false);
    window.location.hash = `watch/${encodeURIComponent(activeKey)}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeKey]);

  const handleClosePlayer = useCallback(() => {
    setActiveKey(null);
    setIsMiniPlayer(false);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  // Category counts
  const countsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of streams) {
      const key = s.category.toLowerCase();
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [streams]);

  // Derived categories list (API categories + any extra category present in streams)
  const displayCategories = useMemo(() => {
    const set = new Set<string>(categories.map((c) => c.toLowerCase()));
    for (const s of streams) {
      if (s.category) set.add(s.category.toLowerCase());
    }
    return Array.from(set);
  }, [categories, streams]);

  const liveCount = useMemo(
    () => streams.filter((s) => isStreamLive(s, nowSec)).length,
    [streams, nowSec]
  );

  // Recently watched streams that are currently available
  const recentStreams = useMemo(() => {
    const map = new Map(streams.map((s) => [s.stream_key, s]));
    return recentKeys
      .map((k) => map.get(k))
      .filter((s): s is SportStream => Boolean(s));
  }, [streams, recentKeys]);

  // Leagues available within the selected sport
  const leaguesInCategory = useMemo(() => {
    if (selectedCategory === 'all') return [];
    const counts = new Map<string, number>();
    for (const s of streams) {
      if (s.category.toLowerCase() !== selectedCategory) continue;
      if (!s.league) continue;
      counts.set(s.league, (counts.get(s.league) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [streams, selectedCategory]);

  // All live & upcoming streams involving followed teams (sorted live first, then kickoff time)
  const followedStreams = useMemo(() => {
    if (followedTeams.length === 0) return [];
    return streams
      .filter((s) => Boolean(streamMatchesFollowedTeam(s)))
      .sort((a, b) => {
        const aLive = isStreamLive(a, nowSec) ? 1 : 0;
        const bLive = isStreamLive(b, nowSec) ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        return (a.match_timestamp || 0) - (b.match_timestamp || 0);
      });
  }, [streams, followedTeams, streamMatchesFollowedTeam, nowSec]);

  // Filtered & sorted streams (auto-pinning followed teams to the top!)
  const filteredStreams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = streams.filter((s) => {
      if (selectedCategory !== 'all' && s.category.toLowerCase() !== selectedCategory) {
        return false;
      }
      if (selectedLeague !== 'all' && s.league !== selectedLeague) {
        return false;
      }
      if (favoritesOnly && !favorites.includes(s.stream_key)) {
        return false;
      }
      if (statusFilter === 'live' && !isStreamLive(s, nowSec)) {
        return false;
      }
      if (statusFilter === 'upcoming' && isStreamLive(s, nowSec)) {
        return false;
      }
      if (q) {
        const haystack = [
          s.name,
          s.league,
          s.category,
          s.team1?.name,
          s.team2?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      // Auto-pin followed teams to the top
      const aPinned = streamMatchesFollowedTeam(a) ? 1 : 0;
      const bPinned = streamMatchesFollowedTeam(b) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;

      if (sortMode === 'time') {
        return (a.match_timestamp || 0) - (b.match_timestamp || 0);
      }
      // Popular: live first, then viewers descending, then earliest kickoff
      const aLive = isStreamLive(a, nowSec) ? 1 : 0;
      const bLive = isStreamLive(b, nowSec) ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      const viewerDiff = (b.viewers ?? 0) - (a.viewers ?? 0);
      if (viewerDiff !== 0) return viewerDiff;
      return (a.match_timestamp || 0) - (b.match_timestamp || 0);
    });
  }, [streams, selectedCategory, selectedLeague, favoritesOnly, favorites, statusFilter, searchQuery, sortMode, nowSec, streamMatchesFollowedTeam]);

  // Top featured streams for Hero Spotlight (only shown when browsing without search/favorites filter)
  const featuredStreams = useMemo(() => {
    if (searchQuery.trim() || favoritesOnly) return [];
    const pool =
      selectedCategory === 'all'
        ? streams
        : streams.filter((s) => s.category.toLowerCase() === selectedCategory);
    return [...pool]
      .sort((a, b) => {
        const aLive = isStreamLive(a) ? 1 : 0;
        const bLive = isStreamLive(b) ? 1 : 0;
        if (aLive !== bLive) return bLive - aLive;
        return (b.viewers ?? 0) - (a.viewers ?? 0);
      })
      .slice(0, 4);
  }, [streams, selectedCategory, searchQuery, favoritesOnly]);

  // Related streams for PlayerView (same category first, then highest viewers)
  const relatedStreams = useMemo(() => {
    if (!activeStream) return [];
    return streams
      .filter((s) => s.stream_key !== activeStream.stream_key)
      .sort((a, b) => {
        const aSame = a.category === activeStream.category ? 1 : 0;
        const bSame = b.category === activeStream.category ? 1 : 0;
        if (aSame !== bSame) return bSame - aSame;
        return (b.viewers ?? 0) - (a.viewers ?? 0);
      });
  }, [streams, activeStream]);

  const isFullWatchView = Boolean(activeStream && !isMiniPlayer);

  const activeSportMeta = getSportMeta(
    isFullWatchView && activeStream ? activeStream.category : selectedCategory
  );

  return (
    <div className="relative min-h-screen bg-obsidian-950 text-zinc-100">
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        liveCount={liveCount}
        favoritesOnly={favoritesOnly}
        favoritesCount={favorites.length}
        followedTeamsCount={followedTeams.length}
        onToggleFavoritesOnly={() => setFavoritesOnly((v) => !v)}
        onOpenFollowTeams={() => setFollowModalOpen(true)}
        isRefreshing={refreshing}
        onRefresh={() => loadData(true)}
        onLogoClick={() => {
          if (activeStream && !isMiniPlayer) {
            handleMinimize();
          }
          setSelectedCategory('all');
          setSelectedLeague('all');
          setSearchQuery('');
          setFavoritesOnly(false);
        }}
        onOpenCommandPalette={() => setCommandOpen(true)}
        isWatching={isFullWatchView}
      />

      <main className="relative z-10 mx-auto max-w-[1440px] px-4 pb-20 pt-5 sm:px-6 lg:px-8">
        {/* Persistent Player — stays mounted across full & mini modes for uninterrupted playback */}
        {activeStream && (
          <PlayerView
            stream={activeStream}
            isMini={isMiniPlayer}
            relatedStreams={relatedStreams}
            isFavorite={isFavorite(activeStream.stream_key)}
            isTeamFollowed={isTeamFollowed}
            onToggleFollowTeam={toggleFollowTeam}
            onToggleFavorite={toggleFavorite}
            onMinimize={handleMinimize}
            onExpand={handleExpand}
            onClose={handleClosePlayer}
            onSelectStream={handleWatch}
          />
        )}

        {!isFullWatchView && (
          <div className="space-y-7">
            {/* Category Filter Bar */}
            {displayCategories.length > 0 && (
              <div className="space-y-3">
                <CategoryRail
                  categories={displayCategories}
                  selectedCategory={selectedCategory}
                  onSelectCategory={setSelectedCategory}
                  countsByCategory={countsByCategory}
                  totalCount={streams.length}
                />
                {selectedCategory !== 'all' && leaguesInCategory.length >= 2 && (
                  <LeagueRail
                    leagues={leaguesInCategory}
                    selectedLeague={selectedLeague}
                    onSelectLeague={setSelectedLeague}
                    totalCount={countsByCategory[selectedCategory] ?? 0}
                  />
                )}
              </div>
            )}

            {/* Your Teams Schedule (Auto-pinned on Home Page) */}
            {!loading &&
              followedTeams.length > 0 &&
              !searchQuery.trim() &&
              !favoritesOnly && (
                <FollowedScheduleSection
                  followedTeams={followedTeams}
                  streams={followedStreams}
                  activeStreamKey={activeStream?.stream_key}
                  nowSec={nowSec}
                  onWatch={handleWatch}
                  onManageTeams={() => setFollowModalOpen(true)}
                />
              )}

            {/* Recently Watched Strip */}
            {!loading &&
              recentStreams.length > 0 &&
              !searchQuery.trim() &&
              !favoritesOnly && (
                <RecentlyWatchedStrip
                  streams={recentStreams}
                  activeStreamKey={activeStream?.stream_key}
                  nowSec={nowSec}
                  onWatch={handleWatch}
                  onClear={clearRecent}
                />
              )}

            {/* Loading / Error / Content */}
            {loading ? (
              <LoadingSkeletons />
            ) : error && streams.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-white/[0.07] bg-obsidian-850/70 px-6 py-20 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10 text-red-400">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Unable to load streams
                </h2>
                <p className="mt-1.5 max-w-sm text-sm text-zinc-400">{error}</p>
                <button
                  type="button"
                  onClick={() => loadData(true)}
                  className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-obsidian-950 transition hover:bg-zinc-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Try Again
                </button>
              </div>
            ) : (
              <>
                {/* Featured Match Spotlight */}
                {featuredStreams.length > 0 && (
                  <HeroSpotlight
                    streams={featuredStreams}
                    nowSec={nowSec}
                    onWatch={handleWatch}
                  />
                )}

                {/* Section Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3 pt-1">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="font-display text-2xl font-bold uppercase tracking-[0.04em] text-white leading-none">
                      {favoritesOnly
                        ? 'Saved Broadcasts'
                        : searchQuery.trim()
                          ? `Results for "${searchQuery.trim()}"`
                          : selectedLeague !== 'all'
                            ? selectedLeague
                            : selectedCategory === 'all'
                              ? 'Live & Upcoming'
                              : activeSportMeta.label}
                    </h2>
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      {filteredStreams.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Status filter */}
                    <div className="flex items-center rounded-md border border-white/[0.08] bg-obsidian-900 p-0.5">
                      {(['all', 'live', 'upcoming'] as StatusFilter[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setStatusFilter(mode)}
                          className={`rounded-[4px] px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                            statusFilter === mode
                              ? 'bg-white/[0.12] text-white'
                              : 'text-zinc-500 hover:text-zinc-300'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    {/* Sort toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setSortMode((m) => (m === 'popular' ? 'time' : 'popular'))
                      }
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.08] bg-obsidian-900 px-2.5 text-[11px] font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-white"
                      title="Switch sort order"
                    >
                      <ArrowUpDown className="h-3 w-3" />
                      {sortMode === 'popular' ? 'Popular' : 'Kickoff'}
                    </button>

                    {/* Grid / Schedule List toggle */}
                    <div className="flex items-center rounded-md border border-white/[0.08] bg-obsidian-900 p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`flex h-6 w-6 items-center justify-center rounded-[4px] transition-colors ${
                          viewMode === 'grid'
                            ? 'bg-white/[0.12] text-white'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                        title="Broadcast grid view"
                        aria-label="Broadcast grid view"
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        className={`flex h-6 w-6 items-center justify-center rounded-[4px] transition-colors ${
                          viewMode === 'list'
                            ? 'bg-white/[0.12] text-white'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                        title="Fixture list view"
                        aria-label="Fixture list view"
                      >
                        <List className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Matches Grid or Fixture List */}
                {filteredStreams.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.07] bg-obsidian-900 px-6 py-16 text-center">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-400">
                      {searchQuery.trim() ? (
                        <SearchX className="h-5 w-5" />
                      ) : (
                        <Radio className="h-5 w-5" />
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-zinc-200">
                      No broadcasts found
                    </h3>
                    <p className="mt-1 max-w-xs text-xs text-zinc-500">
                      {favoritesOnly
                        ? 'Bookmark any match to keep it pinned here.'
                        : 'Try switching sports, clearing your filter, or checking back closer to kickoff.'}
                    </p>
                    {(searchQuery || favoritesOnly || selectedCategory !== 'all' || selectedLeague !== 'all' || statusFilter !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setFavoritesOnly(false);
                          setSelectedCategory('all');
                          setSelectedLeague('all');
                          setStatusFilter('all');
                        }}
                        className="mt-5 rounded-md border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {filteredStreams.map((stream) => (
                      <MatchCard
                        key={stream.stream_key}
                        stream={stream}
                        isFavorite={isFavorite(stream.stream_key)}
                        isPinned={Boolean(streamMatchesFollowedTeam(stream))}
                        isPlaying={activeStream?.stream_key === stream.stream_key}
                        nowSec={nowSec}
                        onToggleFavorite={toggleFavorite}
                        onWatch={handleWatch}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-obsidian-900 divide-y divide-white/[0.06]">
                    {filteredStreams.map((stream) => (
                      <FixtureRow
                        key={stream.stream_key}
                        stream={stream}
                        isFavorite={isFavorite(stream.stream_key)}
                        isPinned={Boolean(streamMatchesFollowedTeam(stream))}
                        isPlaying={activeStream?.stream_key === stream.stream_key}
                        nowSec={nowSec}
                        onToggleFavorite={toggleFavorite}
                        onWatch={handleWatch}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Follow Teams Modal */}
      <FollowTeamsModal
        isOpen={followModalOpen}
        streams={streams}
        followedTeams={followedTeams}
        isTeamFollowed={isTeamFollowed}
        onToggleFollow={toggleFollowTeam}
        onClose={() => setFollowModalOpen(false)}
      />

      {/* Command Palette (Cmd+K / Ctrl+K) */}
      <CommandPalette
        isOpen={commandOpen}
        streams={streams}
        activeStream={activeStream}
        isMiniPlayer={isMiniPlayer}
        nowSec={nowSec}
        onClose={() => setCommandOpen(false)}
        onSelectStream={handleWatch}
        onToggleMini={() => (isMiniPlayer ? handleExpand() : handleMinimize())}
        onClosePlayer={handleClosePlayer}
      />

      {/* Minimal Footer */}
      <footer className="relative z-10 border-t border-white/[0.05] py-6">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 text-xs text-zinc-600 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <span className="font-display tracking-wider text-zinc-500">ARENA</span>
            <span className="hidden md:inline text-[11px] text-zinc-600">
              <kbd className="font-mono text-zinc-500">⌘K</kbd> quick jump ·{' '}
              <kbd className="font-mono text-zinc-500">L</kbd> cinema ·{' '}
              <kbd className="font-mono text-zinc-500">M</kbd> mini player ·{' '}
              <kbd className="font-mono text-zinc-500">T</kbd> theater
            </span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 transition-colors hover:text-zinc-300"
              title="Toggle automatic 90s background refresh"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  autoRefresh ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              Auto-refresh {autoRefresh ? 'on' : 'off'}
            </button>
            {lastUpdated && (
              <span className="font-mono text-[11px]">
                Updated{' '}
                {new Date(lastUpdated).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            )}
            <span>Powered by StreamFree API</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
export default App;
