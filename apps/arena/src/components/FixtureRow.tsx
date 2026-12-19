import { Bookmark, Eye, Play, Star, Tv } from 'lucide-react';
import type { SportStream } from '@/types/stream';
import {
  formatKickoffTime,
  formatViewers,
  getSportMeta,
  isStreamLive,
} from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface FixtureRowProps {
  stream: SportStream;
  isFavorite: boolean;
  isPinned?: boolean;
  isPlaying?: boolean;
  nowSec: number;
  onToggleFavorite: (streamKey: string) => void;
  onWatch: (stream: SportStream) => void;
}

export function FixtureRow({
  stream,
  isFavorite,
  isPinned = false,
  isPlaying = false,
  nowSec,
  onToggleFavorite,
  onWatch,
}: FixtureRowProps) {
  const meta = getSportMeta(stream.category);
  const live = isStreamLive(stream, nowSec);
  const hasTeams = Boolean(stream.team1 && stream.team2);

  return (
    <div
      onClick={() => onWatch(stream)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onWatch(stream);
        }
      }}
      className={`group flex items-center justify-between gap-4 px-4 py-3 transition-colors cursor-pointer focus:outline-none focus:bg-white/[0.05] ${
        isPlaying ? 'bg-emerald-500/[0.06]' : 'hover:bg-white/[0.03]'
      }`}
    >
      {/* Left: Status / Time + League */}
      <div className="flex w-28 sm:w-36 shrink-0 flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          {isPinned && (
            <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
          )}
          {isPlaying ? (
            <span className="rounded-[2px] bg-emerald-500 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-black">
              Playing
            </span>
          ) : live ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-live">
              <span className="h-1.5 w-1.5 rounded-full bg-live animate-livePulse" />
              Live
            </span>
          ) : (
            <span className="font-mono text-[11px] text-zinc-400">
              {formatKickoffTime(stream.match_timestamp)}
            </span>
          )}
        </div>
        <span className="truncate text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
          {stream.league || meta.label}
        </span>
      </div>

      {/* Center: Matchup */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {hasTeams && stream.team1 && stream.team2 ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <TeamLogo name={stream.team1.name} logo={stream.team1.logo} size="xs" bare />
              <span className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                {stream.team1.name}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-zinc-600">vs</span>
            <div className="flex min-w-0 items-center gap-2">
              <TeamLogo name={stream.team2.name} logo={stream.team2.logo} size="xs" bare />
              <span className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                {stream.team2.name}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2.5">
            <Tv className="h-4 w-4 shrink-0 text-zinc-500" />
            <span className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
              {stream.name}
            </span>
          </div>
        )}
      </div>

      {/* Right: Viewers + Bookmark + Watch */}
      <div className="flex shrink-0 items-center gap-3">
        {(stream.viewers ?? 0) > 0 && (
          <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 tabular-nums">
            <Eye className="h-3 w-3" />
            {formatViewers(stream.viewers)}
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(stream.stream_key);
          }}
          className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
            isFavorite
              ? 'text-white'
              : 'text-zinc-600 hover:bg-white/[0.06] hover:text-zinc-300'
          }`}
          aria-label={isFavorite ? 'Remove from saved' : 'Save match'}
        >
          <Bookmark className={`h-3.5 w-3.5 ${isFavorite ? 'fill-white' : ''}`} />
        </button>

        <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 text-[11px] font-medium text-zinc-300 transition-colors group-hover:border-white group-hover:bg-white group-hover:text-black">
          <Play className="h-2.5 w-2.5 fill-current" />
          <span className="hidden sm:inline">Watch</span>
        </span>
      </div>
    </div>
  );
}
