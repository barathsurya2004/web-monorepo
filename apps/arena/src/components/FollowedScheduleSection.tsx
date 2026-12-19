import { Eye, Play, Plus, Star } from 'lucide-react';
import type { FollowedTeam } from '@/hooks/useFollowedTeams';
import type { SportStream } from '@/types/stream';
import {
  formatKickoffTime,
  formatViewers,
  getSportMeta,
  isStreamLive,
} from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface FollowedScheduleSectionProps {
  followedTeams: FollowedTeam[];
  streams: SportStream[];
  activeStreamKey?: string | null;
  nowSec: number;
  onWatch: (stream: SportStream) => void;
  onManageTeams: () => void;
}

export function FollowedScheduleSection({
  followedTeams,
  streams,
  activeStreamKey,
  nowSec,
  onWatch,
  onManageTeams,
}: FollowedScheduleSectionProps) {
  if (followedTeams.length === 0) return null;

  return (
    <section
      aria-label="Your teams schedule"
      className="overflow-hidden rounded-lg border border-amber-400/20 bg-obsidian-900"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-amber-400/[0.04] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
          <h2 className="font-display text-base font-bold uppercase tracking-[0.06em] text-white leading-none">
            Your Teams
          </h2>
          <span className="font-mono text-[11px] text-amber-300/80 tabular-nums">
            {streams.length} {streams.length === 1 ? 'match' : 'matches'}
          </span>
        </div>

        <button
          type="button"
          onClick={onManageTeams}
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-obsidian-950/70 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
        >
          <Plus className="h-3 w-3" />
          Manage ({followedTeams.length})
        </button>
      </div>

      {/* Schedule Rows */}
      {streams.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs text-zinc-500">
          <span>
            No live or scheduled matches right now for{' '}
            <span className="text-zinc-300">
              {followedTeams.map((t) => t.name).join(', ')}
            </span>
            .
          </span>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
          {streams.map((stream) => {
            const live = isStreamLive(stream, nowSec);
            const meta = getSportMeta(stream.category);
            const isPlaying = activeStreamKey === stream.stream_key;
            const hasTeams = Boolean(stream.team1 && stream.team2);

            return (
              <div
                key={stream.stream_key}
                onClick={() => onWatch(stream)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onWatch(stream);
                  }
                }}
                className={`group flex items-center justify-between gap-4 px-4 py-3 transition-colors cursor-pointer ${
                  isPlaying ? 'bg-emerald-500/[0.06]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex w-28 sm:w-36 shrink-0 flex-col gap-0.5">
                  {isPlaying ? (
                    <span className="w-fit rounded-[2px] bg-emerald-500 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-black">
                      Playing
                    </span>
                  ) : live ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-live">
                      <span className="h-1.5 w-1.5 rounded-full bg-live animate-livePulse" />
                      Live Now
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-amber-300/90">
                      {formatKickoffTime(stream.match_timestamp)}
                    </span>
                  )}
                  <span className="truncate text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                    {stream.league || meta.label}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                  {hasTeams && stream.team1 && stream.team2 ? (
                    <>
                      <div className="flex min-w-0 items-center gap-2">
                        <TeamLogo
                          name={stream.team1.name}
                          logo={stream.team1.logo}
                          size="xs"
                          bare
                        />
                        <span className="truncate text-sm font-semibold text-white">
                          {stream.team1.name}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-600">
                        vs
                      </span>
                      <div className="flex min-w-0 items-center gap-2">
                        <TeamLogo
                          name={stream.team2.name}
                          logo={stream.team2.logo}
                          size="xs"
                          bare
                        />
                        <span className="truncate text-sm font-semibold text-white">
                          {stream.team2.name}
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="truncate text-sm font-semibold text-white">
                      {stream.name}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  {(stream.viewers ?? 0) > 0 && (
                    <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                      <Eye className="h-3 w-3" />
                      {formatViewers(stream.viewers)}
                    </span>
                  )}
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-md bg-white px-3 text-[11px] font-bold uppercase tracking-[0.06em] text-black transition-colors group-hover:bg-zinc-200">
                    <Play className="h-2.5 w-2.5 fill-black" />
                    Watch
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
