import { useState } from 'react';
import { Eye, Play } from 'lucide-react';
import type { SportStream } from '@/types/stream';
import {
  formatKickoffTime,
  formatViewers,
  getSportMeta,
  isStreamLive,
} from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface HeroSpotlightProps {
  streams: SportStream[];
  nowSec: number;
  onWatch: (stream: SportStream) => void;
}

export function HeroSpotlight({ streams, nowSec, onWatch }: HeroSpotlightProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [bgFailed, setBgFailed] = useState<Record<string, boolean>>({});

  if (streams.length === 0) return null;

  const safeIndex = activeIndex < streams.length ? activeIndex : 0;
  const featured = streams[safeIndex];
  const meta = getSportMeta(featured.category);
  const live = isStreamLive(featured, nowSec);
  const hasTeams = Boolean(featured.team1 && featured.team2);
  const showThumbBg = Boolean(featured.thumbnail_url && !bgFailed[featured.stream_key]);

  return (
    <section
      aria-label="Featured broadcast"
      className="relative overflow-hidden rounded-xl border border-white/[0.09] bg-obsidian-900"
    >
      {/* Dramatic Broadcast Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {showThumbBg ? (
          <img
            src={featured.thumbnail_url}
            alt=""
            onError={() =>
              setBgFailed((prev) => ({ ...prev, [featured.stream_key]: true }))
            }
            className="h-full w-full object-cover opacity-30 scale-105 blur-[2px] transition-all duration-700"
          />
        ) : hasTeams && featured.team1 && featured.team2 ? (
          <div className="relative h-full w-full broadcast-grid opacity-80">
            {featured.team1.logo && (
              <img
                src={featured.team1.logo}
                alt=""
                className="absolute -left-16 top-1/2 h-80 w-80 -translate-y-1/2 object-contain opacity-[0.07] blur-2xl"
              />
            )}
            {featured.team2.logo && (
              <img
                src={featured.team2.logo}
                alt=""
                className="absolute -right-16 top-1/2 h-80 w-80 -translate-y-1/2 object-contain opacity-[0.07] blur-2xl"
              />
            )}
          </div>
        ) : (
          <div className="h-full w-full broadcast-grid opacity-70" />
        )}

        {/* Editorial dark scrim */}
        <div className="absolute inset-0 bg-gradient-to-r from-obsidian-950 via-obsidian-950/90 to-obsidian-950/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian-950 via-transparent to-obsidian-950/40" />
      </div>

      {/* Main Content Stage */}
      <div className="relative z-10 grid grid-cols-1 items-center gap-8 p-6 sm:p-8 lg:grid-cols-[1.25fr_0.75fr] lg:p-10">
        {/* Left: Broadcast Telemetry & Condensed Headline */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            {live ? (
              <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-live px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-livePulse" />
                Live
              </span>
            ) : (
              <span className="inline-flex items-center rounded-[3px] border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
                {formatKickoffTime(featured.match_timestamp)}
              </span>
            )}

            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
              {featured.league || meta.label}
            </span>

            {(featured.viewers ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 border-l border-white/[0.12] pl-3 font-mono text-[11px] text-zinc-400 tabular-nums">
                <Eye className="h-3 w-3 text-zinc-500" />
                {formatViewers(featured.viewers)}
              </span>
            )}
          </div>

          <h1 className="mt-4 font-display text-4xl font-extrabold uppercase tracking-[0.01em] text-white sm:text-5xl lg:text-[54px] leading-[0.98]">
            {featured.name}
          </h1>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onWatch(featured)}
              className="inline-flex h-10 items-center gap-2.5 rounded-md bg-white px-5 text-xs font-bold uppercase tracking-[0.1em] text-black transition-all hover:bg-zinc-200 active:scale-[0.99]"
            >
              <Play className="h-3.5 w-3.5 fill-black" />
              Watch Broadcast
            </button>
            <span className="font-mono text-[11px] text-zinc-500">
              {featured.additional_sources.length > 0
                ? `${featured.additional_sources.length + 1} HD Feeds`
                : '1080p Feed'}
            </span>
          </div>
        </div>

        {/* Right: Clean Matchup Crest Stage */}
        {hasTeams && featured.team1 && featured.team2 && (
          <div className="flex items-center justify-start lg:justify-end">
            <div className="flex items-center gap-6 sm:gap-9">
              <div className="flex flex-col items-center gap-2.5 w-24 text-center">
                <TeamLogo
                  name={featured.team1.name}
                  logo={featured.team1.logo}
                  size="xl"
                  bare
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300 line-clamp-1">
                  {featured.team1.name}
                </span>
              </div>

              <div className="flex flex-col items-center">
                <span className="h-8 w-px bg-white/[0.12]" />
                <span className="my-1.5 font-mono text-[10px] font-semibold tracking-[0.2em] text-zinc-500">
                  VS
                </span>
                <span className="h-8 w-px bg-white/[0.12]" />
              </div>

              <div className="flex flex-col items-center gap-2.5 w-24 text-center">
                <TeamLogo
                  name={featured.team2.name}
                  logo={featured.team2.logo}
                  size="xl"
                  bare
                />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-300 line-clamp-1">
                  {featured.team2.name}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Broadcast Switcher Ticker */}
      {streams.length > 1 && (
        <div className="relative z-10 grid grid-cols-2 border-t border-white/[0.08] bg-obsidian-950/75 sm:grid-cols-4 divide-x divide-white/[0.06]">
          {streams.map((item, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={item.stream_key}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`group relative flex flex-col gap-0.5 px-4 py-3 text-left transition-colors ${
                  active ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                }`}
              >
                {active && (
                  <span className="absolute inset-x-0 top-0 h-[2px] bg-white" />
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                    0{idx + 1}
                  </span>
                  <span className="truncate text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                    {item.league || getSportMeta(item.category).label}
                  </span>
                </div>
                <span
                  className={`truncate text-xs font-medium ${
                    active ? 'text-white' : 'text-zinc-400 group-hover:text-zinc-200'
                  }`}
                >
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
