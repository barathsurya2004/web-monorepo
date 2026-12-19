import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Maximize2,
  PictureInPicture2,
  Play,
  Radio,
  Search,
  X,
} from 'lucide-react';
import type { SportStream } from '@/types/stream';
import { formatViewers, getSportMeta, isStreamLive } from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface CommandPaletteProps {
  isOpen: boolean;
  streams: SportStream[];
  activeStream: SportStream | null;
  isMiniPlayer: boolean;
  nowSec: number;
  onClose: () => void;
  onSelectStream: (stream: SportStream) => void;
  onToggleMini: () => void;
  onClosePlayer: () => void;
}

export function CommandPalette({
  isOpen,
  streams,
  activeStream,
  isMiniPlayer,
  nowSec,
  onClose,
  onSelectStream,
  onToggleMini,
  onClosePlayer,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? streams.filter((s) => {
          const hay = [s.name, s.league, s.category, s.team1?.name, s.team2?.name]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : [...streams].sort((a, b) => {
          const aLive = isStreamLive(a, nowSec) ? 1 : 0;
          const bLive = isStreamLive(b, nowSec) ? 1 : 0;
          if (aLive !== bLive) return bLive - aLive;
          return (b.viewers ?? 0) - (a.viewers ?? 0);
        });

    return list.slice(0, 12);
  }, [streams, query, nowSec]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (matches.length > 0 ? (i + 1) % matches.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) =>
          matches.length > 0 ? (i - 1 + matches.length) % matches.length : 0
        );
      } else if (e.key === 'Enter' && matches[selectedIdx]) {
        e.preventDefault();
        onSelectStream(matches[selectedIdx]);
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, matches, selectedIdx, onSelectStream, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick switcher"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.12] bg-obsidian-900/95 shadow-[0_32px_100px_rgba(0,0,0,0.85)] animate-fadeUp"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any match, team, or league..."
            className="w-full bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-full p-1 text-zinc-500 hover:bg-white/[0.07] hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
            ESC
          </kbd>
        </div>

        {/* Active Player Quick Controls */}
        {activeStream && !query && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span className="truncate font-medium text-zinc-200">
                {activeStream.name}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onToggleMini();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/[0.1] hover:text-white"
              >
                {isMiniPlayer ? (
                  <>
                    <Maximize2 className="h-3 w-3" />
                    Expand
                  </>
                ) : (
                  <>
                    <PictureInPicture2 className="h-3 w-3" />
                    Mini Player
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClosePlayer();
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300"
              >
                <X className="h-3 w-3" />
                Stop
              </button>
            </div>
          </div>
        )}

        {/* Matches List */}
        <div className="max-h-[360px] overflow-y-auto p-2">
          {matches.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No matching streams found.
            </div>
          ) : (
            <div className="space-y-0.5">
              {matches.map((item, idx) => {
                const selected = idx === selectedIdx;
                const live = isStreamLive(item, nowSec);
                const meta = getSportMeta(item.category);

                return (
                  <button
                    key={item.stream_key}
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      onSelectStream(item);
                      onClose();
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      selected
                        ? 'bg-white/[0.09] text-white'
                        : 'text-zinc-300 hover:bg-white/[0.04]'
                    }`}
                  >
                    {item.team1 ? (
                      <TeamLogo name={item.team1.name} logo={item.team1.logo} size="sm" />
                    ) : (
                      <div
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04]"
                        style={{ color: meta.accent }}
                      >
                        <Radio className="h-3.5 w-3.5" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                        <span>{item.league || meta.label}</span>
                        {live && (
                          <span className="inline-flex items-center gap-1 text-red-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-live" />
                            LIVE
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {(item.viewers ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                          <Eye className="h-3 w-3" />
                          {formatViewers(item.viewers)}
                        </span>
                      )}
                      <Play
                        className={`h-3.5 w-3.5 fill-current ${
                          selected ? 'text-white' : 'text-zinc-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Shortcuts Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-obsidian-950/60 px-4 py-2 text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono text-zinc-400">↑↓</kbd> navigate
            </span>
            <span>
              <kbd className="font-mono text-zinc-400">↵</kbd> watch
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono text-zinc-400">M</kbd> mini
            </span>
            <span>
              <kbd className="font-mono text-zinc-400">T</kbd> theater
            </span>
            <span>
              <kbd className="font-mono text-zinc-400">R</kbd> reload
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
