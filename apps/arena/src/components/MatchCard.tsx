import { useState } from 'react';
import { Bookmark, Eye, Play, Star, Tv } from 'lucide-react';
import type { SportStream } from '@/types/stream';
import {
  formatKickoffTime,
  formatViewers,
  getSportMeta,
  isStreamLive,
} from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface MatchCardProps {
  stream: SportStream;
  isFavorite: boolean;
  isPinned?: boolean;
  isPlaying?: boolean;
  nowSec: number;
  onToggleFavorite: (streamKey: string) => void;
  onWatch: (stream: SportStream) => void;
}

export function MatchCard({
  stream,
  isFavorite,
  isPinned = false,
  isPlaying = false,
  nowSec,
  onToggleFavorite,
  onWatch,
}: MatchCardProps) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const meta = getSportMeta(stream.category);
  const live = isStreamLive(stream, nowSec);
  const hasTeams = Boolean(stream.team1 && stream.team2);

  return (
    <article
      onClick={() => onWatch(stream)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onWatch(stream);
        }
      }}
      className={`group flex flex-col overflow-hidden rounded-lg border bg-obsidian-900 transition-all duration-200 focus:outline-none focus:ring-1 focus:ring-white/40 cursor-pointer ${
        isPlaying
          ? 'border-emerald-400/60'
          : isPinned
            ? 'border-amber-400/35 hover:border-amber-400/60'
            : 'border-white/[0.08] hover:border-white/25'
      }`}
    >
      {/* Top 16:9 Broadcast Stage */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-obsidian-950">
        {hasTeams && stream.team1 && stream.team2 ? (
          <div className="relative flex h-full w-full items-center justify-center broadcast-grid px-6">
            {/* Subtle diffused crest ambient wash */}
            {stream.team1.logo && (
              <img
                src={stream.team1.logo}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -left-8 top-1/2 h-32 w-32 -translate-y-1/2 object-contain opacity-[0.08] blur-xl"
              />
            )}
            {stream.team2.logo && (
              <img
                src={stream.team2.logo}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 top-1/2 h-32 w-32 -translate-y-1/2 object-contain opacity-[0.08] blur-xl"
              />
            )}

            <div className="relative z-10 flex w-full items-center justify-around gap-3 transition-transform duration-300 group-hover:scale-[1.03]">
              <TeamLogo
                name={stream.team1.name}
                logo={stream.team1.logo}
                size="lg"
                bare
              />
              <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-zinc-600">
                VS
              </span>
              <TeamLogo
                name={stream.team2.name}
                logo={stream.team2.logo}
                size="lg"
                bare
              />
            </div>
          </div>
        ) : stream.thumbnail_url && !thumbFailed ? (
          <>
            <img
              src={stream.thumbnail_url}
              alt={stream.name}
              loading="lazy"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/35" />
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center broadcast-grid text-zinc-600">
            <Tv className="h-7 w-7" />
          </div>
        )}

        {/* Top-left Broadcast Bug */}
        <div className="absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5">
          {isPinned && (
            <span
              className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-[3px] bg-amber-400 text-black"
              title="Followed team"
            >
              <Star className="h-2.5 w-2.5 fill-black" />
            </span>
          )}
          {isPlaying ? (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-emerald-500 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-black">
              Playing
            </span>
          ) : live ? (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-live px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-livePulse" />
              Live
            </span>
          ) : (
            <span className="inline-flex items-center rounded-[3px] bg-black/75 border border-white/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-zinc-300 backdrop-blur-sm">
              {formatKickoffTime(stream.match_timestamp)}
            </span>
          )}
        </div>

        {/* Top-right Viewer Telemetry */}
        {(stream.viewers ?? 0) > 0 && (
          <div className="absolute right-2.5 top-2.5 z-20 inline-flex items-center gap-1 rounded-[3px] bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 tabular-nums backdrop-blur-sm">
            <Eye className="h-2.5 w-2.5 text-zinc-400" />
            {formatViewers(stream.viewers)}
          </div>
        )}

        {/* Subtle Hover Play Indicator */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/25">
          <div className="flex h-10 w-10 scale-90 items-center justify-center rounded-full bg-white text-black opacity-0 shadow-lg transition-all duration-200 group-hover:scale-100 group-hover:opacity-100">
            <Play className="h-4 w-4 translate-x-[1px] fill-black" />
          </div>
        </div>
      </div>

      {/* Bottom Editorial Info Strip */}
      <div className="flex flex-1 flex-col justify-between gap-2 border-t border-white/[0.06] p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              {stream.league || meta.label}
            </p>
            <h3 className="mt-0.5 truncate text-[13.5px] font-semibold text-zinc-100 group-hover:text-white">
              {stream.name}
            </h3>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(stream.stream_key);
            }}
            className={`-mr-1 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${
              isFavorite
                ? 'text-white'
                : 'text-zinc-600 hover:bg-white/[0.06] hover:text-zinc-300'
            }`}
            aria-label={isFavorite ? 'Remove from saved' : 'Save match'}
            title={isFavorite ? 'Remove from saved' : 'Save match'}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isFavorite ? 'fill-white' : ''}`} />
          </button>
        </div>
      </div>
    </article>
  );
}
