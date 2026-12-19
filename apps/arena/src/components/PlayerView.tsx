import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Eye,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Moon,
  PictureInPicture2,
  Radio,
  RotateCw,
  Share2,
  Signal,
  Star,
  Sun,
  X,
} from 'lucide-react';
import { fetchStreamSources } from '@/api/streamfree';
import type { FollowedTeam } from '@/hooks/useFollowedTeams';
import type { SportStream, StreamSource } from '@/types/stream';
import {
  formatKickoffTime,
  formatViewers,
  getSportMeta,
  isStreamLive,
} from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface PlayerViewProps {
  stream: SportStream;
  isMini: boolean;
  relatedStreams: SportStream[];
  isFavorite: boolean;
  isTeamFollowed: (name?: string) => boolean;
  onToggleFollowTeam: (team: FollowedTeam) => void;
  onToggleFavorite: (streamKey: string) => void;
  onMinimize: () => void;
  onExpand: () => void;
  onClose: () => void;
  onSelectStream: (stream: SportStream) => void;
}

interface MiniRect {
  x: number;
  y: number;
  width: number;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

const MINI_RECT_STORAGE_KEY = 'arena_miniplayer_rect_v1';
const HEADER_HEIGHT = 36;
const MIN_WIDTH = 280;
const EDGE_MARGIN = 12;

function getMaxWidth(): number {
  if (typeof window === 'undefined') return 720;
  return Math.max(MIN_WIDTH, Math.min(760, window.innerWidth - EDGE_MARGIN * 2));
}

function getHeightForWidth(width: number): number {
  return Math.round((width * 9) / 16) + HEADER_HEIGHT;
}

function clampRect(rect: MiniRect): MiniRect {
  if (typeof window === 'undefined') return rect;
  const maxW = getMaxWidth();
  const width = Math.min(Math.max(rect.width, MIN_WIDTH), maxW);
  const height = getHeightForWidth(width);
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - height - EDGE_MARGIN);
  return {
    width,
    x: Math.min(Math.max(rect.x, EDGE_MARGIN), maxX),
    y: Math.min(Math.max(rect.y, EDGE_MARGIN), maxY),
  };
}

function getInitialMiniRect(): MiniRect {
  const defaultWidth = typeof window !== 'undefined' && window.innerWidth < 640 ? 300 : 400;
  const defaultHeight = getHeightForWidth(defaultWidth);
  const fallback: MiniRect = {
    width: defaultWidth,
    x:
      typeof window !== 'undefined'
        ? Math.max(EDGE_MARGIN, window.innerWidth - defaultWidth - 20)
        : 20,
    y:
      typeof window !== 'undefined'
        ? Math.max(EDGE_MARGIN, window.innerHeight - defaultHeight - 20)
        : 20,
  };

  try {
    const raw = localStorage.getItem(MINI_RECT_STORAGE_KEY);
    if (!raw) return clampRect(fallback);
    const parsed = JSON.parse(raw) as Partial<MiniRect>;
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number'
    ) {
      return clampRect({ x: parsed.x, y: parsed.y, width: parsed.width });
    }
  } catch {
    // ignore
  }
  return clampRect(fallback);
}

export function PlayerView({
  stream,
  isMini,
  relatedStreams,
  isFavorite,
  isTeamFollowed,
  onToggleFollowTeam,
  onToggleFavorite,
  onMinimize,
  onExpand,
  onClose,
  onSelectStream,
}: PlayerViewProps) {
  const [theaterMode, setTheaterMode] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [fetchedSources, setFetchedSources] = useState<StreamSource[] | null>(null);
  const [loadingSources, setLoadingSources] = useState(false);
  const [selectedUrl, setSelectedUrl] = useState<string>(stream.iframe);

  // Mini player geometry & drag/resize state
  const [miniRect, setMiniRect] = useState<MiniRect>(() => getInitialMiniRect());
  const [isInteracting, setIsInteracting] = useState(false);
  const interactionRef = useRef<{
    type: 'drag' | 'resize';
    corner?: ResizeCorner;
    startX: number;
    startY: number;
    startRect: MiniRect;
  } | null>(null);

  // Persist mini player rect
  useEffect(() => {
    try {
      localStorage.setItem(MINI_RECT_STORAGE_KEY, JSON.stringify(miniRect));
    } catch {
      // ignore
    }
  }, [miniRect]);

  // Keep mini player inside viewport on window resize
  useEffect(() => {
    const onWindowResize = () => {
      setMiniRect((prev) => clampRect(prev));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  // Global pointer move / up listeners while dragging or resizing
  useEffect(() => {
    if (!isInteracting) return;

    const handlePointerMove = (e: PointerEvent) => {
      const state = interactionRef.current;
      if (!state) return;

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;

      if (state.type === 'drag') {
        setMiniRect(
          clampRect({
            width: state.startRect.width,
            x: state.startRect.x + dx,
            y: state.startRect.y + dy,
          })
        );
      } else if (state.type === 'resize' && state.corner) {
        const startH = getHeightForWidth(state.startRect.width);
        const startRight = state.startRect.x + state.startRect.width;
        const startBottom = state.startRect.y + startH;

        let rawWidth = state.startRect.width;
        if (state.corner === 'se' || state.corner === 'ne') {
          rawWidth = state.startRect.width + dx;
        } else {
          rawWidth = state.startRect.width - dx;
        }

        const maxW = getMaxWidth();
        const clampedW = Math.min(Math.max(rawWidth, MIN_WIDTH), maxW);
        const newH = getHeightForWidth(clampedW);

        let nextX = state.startRect.x;
        let nextY = state.startRect.y;

        if (state.corner === 'nw' || state.corner === 'sw') {
          nextX = startRight - clampedW;
        }
        if (state.corner === 'nw' || state.corner === 'ne') {
          nextY = startBottom - newH;
        }

        setMiniRect(clampRect({ x: nextX, y: nextY, width: clampedW }));
      }
    };

    const handlePointerUp = () => {
      interactionRef.current = null;
      setIsInteracting(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isInteracting]);

  const startDrag = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      interactionRef.current = {
        type: 'drag',
        startX: e.clientX,
        startY: e.clientY,
        startRect: miniRect,
      };
      setIsInteracting(true);
    },
    [miniRect]
  );

  const startResize = useCallback(
    (corner: ResizeCorner) => (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      interactionRef.current = {
        type: 'resize',
        corner,
        startX: e.clientX,
        startY: e.clientY,
        startRect: miniRect,
      };
      setIsInteracting(true);
    },
    [miniRect]
  );

  // Reset source when stream changes
  useEffect(() => {
    setSelectedUrl(stream.iframe);
    setFetchedSources(null);
    setReloadNonce(0);

    const controller = new AbortController();
    setLoadingSources(true);

    fetchStreamSources(stream.stream_key, { signal: controller.signal })
      .then((res) => {
        if (res.sources && res.sources.length > 0) {
          setFetchedSources(res.sources);
        }
      })
      .catch(() => {
        // Fallback silently to stream.iframe + stream.additional_sources
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSources(false);
      });

    return () => controller.abort();
  }, [stream.stream_key, stream.iframe]);

  // Combine sources cleanly without duplicates
  const sources = useMemo<StreamSource[]>(() => {
    const list: StreamSource[] = [];
    const seen = new Set<string>();

    const push = (src: StreamSource) => {
      if (!src.url || seen.has(src.url)) return;
      seen.add(src.url);
      list.push(src);
    };

    if (fetchedSources && fetchedSources.length > 0) {
      fetchedSources.forEach(push);
    }

    push({ quality: 'FHD', url: stream.iframe, live: true });
    (stream.additional_sources ?? []).forEach(push);

    return list;
  }, [fetchedSources, stream.iframe, stream.additional_sources]);

  // Exit cinema mode automatically if minimized to mini player
  useEffect(() => {
    if (isMini && cinemaMode) {
      setCinemaMode(false);
    }
  }, [isMini, cinemaMode]);

  // Player keyboard shortcuts: T (theater), L (cinema lights off), M (mini/expand), R (reload), Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement?.tagName ?? '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if (key === 't' && !isMini) {
        e.preventDefault();
        setTheaterMode((t) => !t);
      } else if (key === 'l' && !isMini) {
        e.preventDefault();
        setCinemaMode((c) => !c);
      } else if (key === 'm') {
        e.preventDefault();
        if (isMini) onExpand();
        else onMinimize();
      } else if (key === 'r') {
        e.preventDefault();
        setReloadNonce((n) => n + 1);
      } else if (e.key === 'Escape' && !isMini) {
        e.preventDefault();
        if (cinemaMode) {
          setCinemaMode(false);
        } else {
          onMinimize();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMini, cinemaMode, onExpand, onMinimize]);

  const handleReload = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const handleShare = useCallback(async () => {
    const url = `${window.location.origin}${window.location.pathname}#watch/${encodeURIComponent(
      stream.stream_key
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard not available
    }
  }, [stream.stream_key]);

  const meta = getSportMeta(stream.category);
  const live = isStreamLive(stream);
  const hasTeams = Boolean(stream.team1 && stream.team2);
  const miniHeight = getHeightForWidth(miniRect.width);

  const isWide = theaterMode || cinemaMode;

  return (
    <div className={isMini ? '' : 'animate-fadeUp'}>
      {/* Cinema Mode Lights-Off Backdrop */}
      {!isMini && cinemaMode && (
        <div
          onClick={() => setCinemaMode(false)}
          className="fixed inset-0 z-40 bg-black/95 transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Full Mode Top Action Bar */}
      {!isMini && (
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-3 ${
            cinemaMode ? 'relative z-50' : ''
          }`}
        >
          <button
            type="button"
            onClick={cinemaMode ? () => setCinemaMode(false) : onMinimize}
            className="inline-flex h-8 items-center gap-2 rounded-md border border-white/[0.08] bg-obsidian-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {cinemaMode ? 'Exit Cinema' : 'All Broadcasts'}
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCinemaMode((c) => !c)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                cinemaMode
                  ? 'border-white bg-white text-black'
                  : 'border-white/[0.12] bg-obsidian-900 text-zinc-200 hover:border-white/25 hover:text-white'
              }`}
              title="Toggle Cinema Mode / Lights Off (L)"
            >
              {cinemaMode ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Lights On</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Cinema</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onMinimize}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-obsidian-900 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              title="Float stream in mini player (M)"
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mini Player</span>
            </button>

            <button
              type="button"
              onClick={handleReload}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-obsidian-900 px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              title="Reload player (R)"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reload</span>
            </button>

            {!cinemaMode && (
              <button
                type="button"
                onClick={() => setTheaterMode((t) => !t)}
                className={`hidden lg:inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  theaterMode
                    ? 'border-white bg-white text-black'
                    : 'border-white/[0.08] bg-obsidian-900 text-zinc-300 hover:border-white/20 hover:text-white'
                }`}
                title="Toggle theater mode (T)"
              >
                {theaterMode ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Default
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Theater
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleFavorite(stream.stream_key)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                isFavorite
                  ? 'border-white/30 bg-white text-black'
                  : 'border-white/[0.08] bg-obsidian-900 text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isFavorite ? 'fill-black' : ''}`} />
              <span className="hidden sm:inline">{isFavorite ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-obsidian-900 px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.08] bg-obsidian-900 text-zinc-400 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
              title="Close player"
              aria-label="Close player"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Layout Wrapper: stays structurally consistent so the iframe NEVER remounts */}
      <div
        className={
          isMini
            ? ''
            : `grid gap-6 ${
                isWide ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[1fr_320px]'
              }`
        }
      >
        {/* Left column (in full mode) / Transparent wrapper (in mini mode) */}
        <div className={isMini ? '' : 'min-w-0'}>
          {/* PERSISTENT VIDEO SHELL — switches between inline 16:9, cinema spotlight, and floating fixed mini player */}
          <div
            style={
              isMini
                ? {
                    left: `${miniRect.x}px`,
                    top: `${miniRect.y}px`,
                    width: `${miniRect.width}px`,
                    height: `${miniHeight}px`,
                  }
                : undefined
            }
            className={
              isMini
                ? `fixed z-50 flex flex-col overflow-hidden rounded-lg border bg-obsidian-900 shadow-[0_24px_70px_rgba(0,0,0,0.9)] select-none ${
                    isInteracting
                      ? 'border-white/35'
                      : 'border-white/[0.16]'
                  }`
                : `relative aspect-video w-full overflow-hidden rounded-lg border bg-black ${
                    cinemaMode
                      ? 'z-50 border-white/[0.14] shadow-[0_0_120px_rgba(0,0,0,1)]'
                      : 'border-white/[0.1] shadow-[0_24px_80px_rgba(0,0,0,0.8)]'
                  }`
            }
          >
            {/* Mini Player Draggable Header Bar */}
            {isMini && (
              <div
                onPointerDown={startDrag}
                className="flex h-9 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-white/[0.07] bg-obsidian-950/90 px-3 active:cursor-grabbing touch-none"
                title="Drag to move mini player"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  {live && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-live animate-livePulse" />
                  )}
                  <span className="truncate text-[11px] font-semibold text-zinc-200">
                    {stream.name}
                  </span>
                </div>

                <div
                  className="flex shrink-0 items-center gap-1"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={handleReload}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                    title="Reload stream"
                    aria-label="Reload stream"
                  >
                    <RotateCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onExpand}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                    title="Expand to full player"
                    aria-label="Expand to full player"
                  >
                    <Maximize2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-500/20 hover:text-red-300"
                    title="Close mini player"
                    aria-label="Close mini player"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Single Persistent Iframe Container */}
            <div className={isMini ? 'relative flex-1 bg-black' : 'relative h-full w-full bg-black'}>
              <iframe
                key={`${selectedUrl}-${reloadNonce}`}
                src={selectedUrl}
                title={stream.name}
                className={`h-full w-full border-0 ${isInteracting ? 'pointer-events-none' : ''}`}
                allow="fullscreen; picture-in-picture; autoplay"
                allowFullScreen
              />

              {/* Pointer shield while dragging/resizing so iframe never captures pointer events */}
              {isMini && isInteracting && (
                <div className="absolute inset-0 z-20 cursor-grabbing bg-black/5" />
              )}
            </div>

            {/* Corner Resize Handles (Mini Mode Only) */}
            {isMini && (
              <>
                <div
                  onPointerDown={startResize('nw')}
                  className="absolute left-0 top-0 z-30 h-3.5 w-3.5 cursor-nwse-resize touch-none"
                  title="Resize"
                />
                <div
                  onPointerDown={startResize('ne')}
                  className="absolute right-0 top-0 z-30 h-3.5 w-3.5 cursor-nesw-resize touch-none"
                  title="Resize"
                />
                <div
                  onPointerDown={startResize('sw')}
                  className="absolute bottom-0 left-0 z-30 h-4 w-4 cursor-nesw-resize touch-none"
                  title="Resize"
                />
                <div
                  onPointerDown={startResize('se')}
                  className="group absolute bottom-0 right-0 z-30 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 touch-none"
                  title="Drag to resize"
                >
                  <svg
                    viewBox="0 0 10 10"
                    className="h-2.5 w-2.5 text-white/40 transition-colors group-hover:text-white/90"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <path d="M9 3L3 9M9 6.5L6.5 9" />
                  </svg>
                </div>
              </>
            )}
          </div>

          {/* Full Mode Only: Source Switcher & Match Details */}
          {!isMini && (
            <>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-obsidian-900 px-4 py-2.5">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                  <Signal className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Feeds</span>
                  {loadingSources && (
                    <span className="font-mono text-[10px] font-normal lowercase text-zinc-500">
                      checking...
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {sources.map((src, idx) => {
                    const active = src.url === selectedUrl;
                    return (
                      <button
                        key={src.url}
                        type="button"
                        onClick={() => setSelectedUrl(src.url)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-white bg-white text-black'
                            : 'border-white/[0.08] bg-obsidian-950 text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            src.live
                              ? active
                                ? 'bg-emerald-600'
                                : 'bg-emerald-400'
                              : 'bg-zinc-500'
                          }`}
                        />
                        <span>Feed {idx + 1}</span>
                        {src.quality && (
                          <span
                            className={`font-mono text-[10px] ${
                              active ? 'text-black/65' : 'text-zinc-500'
                            }`}
                          >
                            {src.quality}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-white/[0.08] bg-obsidian-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      {live ? (
                        <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-live px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-livePulse" />
                          Live
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                          <Radio className="h-3 w-3" />
                          {formatKickoffTime(stream.match_timestamp)}
                        </span>
                      )}

                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                        {stream.league || meta.label}
                      </span>

                      {(stream.viewers ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 tabular-nums">
                          <Eye className="h-3 w-3 text-zinc-500" />
                          {formatViewers(stream.viewers)}
                        </span>
                      )}
                    </div>

                    <h1 className="mt-2 font-display text-3xl font-extrabold uppercase tracking-[0.02em] text-white leading-tight">
                      {stream.name}
                    </h1>
                  </div>

                  {hasTeams && stream.team1 && stream.team2 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {[stream.team1, stream.team2].map((team) => {
                        const followed = isTeamFollowed(team.name);
                        return (
                          <button
                            key={team.name}
                            type="button"
                            onClick={() =>
                              onToggleFollowTeam({ name: team.name, logo: team.logo })
                            }
                            className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              followed
                                ? 'border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/15'
                                : 'border-white/[0.08] bg-obsidian-950 text-zinc-300 hover:border-white/20 hover:text-white'
                            }`}
                            title={
                              followed
                                ? `Unfollow ${team.name}`
                                : `Follow ${team.name} to pin their schedule`
                            }
                          >
                            <TeamLogo name={team.name} logo={team.logo} size="xs" bare />
                            <span>{team.name}</span>
                            <Star
                              className={`h-3 w-3 ${
                                followed
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-zinc-500'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Full Mode Only: More Live Streams Rail */}
        {!isMini && (
          <aside className="min-w-0">
            <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-obsidian-900">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  More Live
                </h2>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {relatedStreams.length}
                </span>
              </div>

              {relatedStreams.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-zinc-500">
                  No other streams live right now.
                </p>
              ) : (
                <div
                  className={
                    theaterMode
                      ? 'grid grid-cols-1 divide-y divide-white/[0.05] sm:grid-cols-2 lg:grid-cols-3'
                      : 'divide-y divide-white/[0.05]'
                  }
                >
                  {relatedStreams.slice(0, 10).map((item) => {
                    const itemMeta = getSportMeta(item.category);
                    const itemLive = isStreamLive(item);
                    return (
                      <button
                        key={item.stream_key}
                        type="button"
                        onClick={() => onSelectStream(item)}
                        className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                      >
                        {item.team1 ? (
                          <TeamLogo name={item.team1.name} logo={item.team1.logo} size="xs" bare />
                        ) : (
                          <Radio className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-zinc-200 group-hover:text-white">
                            {item.name}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-zinc-500">
                            <span className="truncate uppercase tracking-[0.06em]">
                              {item.league || itemMeta.label}
                            </span>
                            {itemLive && (item.viewers ?? 0) > 0 && (
                              <span className="shrink-0 font-mono text-[10px] text-zinc-500 tabular-nums">
                                · {formatViewers(item.viewers)}
                              </span>
                            )}
                          </div>
                        </div>

                        {itemLive && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-live" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
