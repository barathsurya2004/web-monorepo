import { History, Play, Radio } from 'lucide-react';
import type { SportStream } from '@/types/stream';
import { getSportMeta, isStreamLive } from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface RecentlyWatchedStripProps {
  streams: SportStream[];
  activeStreamKey?: string | null;
  nowSec: number;
  onWatch: (stream: SportStream) => void;
  onClear: () => void;
}

export function RecentlyWatchedStrip({
  streams,
  activeStreamKey,
  nowSec,
  onWatch,
  onClear,
}: RecentlyWatchedStripProps) {
  if (streams.length === 0) return null;

  return (
    <section aria-label="Recently watched" className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
          <History className="h-3 w-3" />
          <span>Continue Watching</span>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="text-[11px] font-medium text-zinc-600 transition-colors hover:text-zinc-300"
        >
          Clear
        </button>
      </div>

      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        {streams.map((stream) => {
          const live = isStreamLive(stream, nowSec);
          const meta = getSportMeta(stream.category);
          const isPlaying = activeStreamKey === stream.stream_key;

          return (
            <button
              key={stream.stream_key}
              type="button"
              onClick={() => onWatch(stream)}
              className={`group flex shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                isPlaying
                  ? 'border-emerald-400/50 bg-emerald-500/[0.06]'
                  : 'border-white/[0.08] bg-obsidian-900 hover:border-white/25 hover:bg-obsidian-850'
              }`}
            >
              {stream.team1 ? (
                <TeamLogo name={stream.team1.name} logo={stream.team1.logo} size="xs" bare />
              ) : (
                <Radio className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              )}

              <div className="min-w-0 max-w-[180px]">
                <p className="truncate text-xs font-medium text-zinc-200 group-hover:text-white">
                  {stream.name}
                </p>
                <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
                  {live && <span className="h-1.5 w-1.5 rounded-full bg-live" />}
                  <span className="truncate">{stream.league || meta.label}</span>
                </div>
              </div>

              <Play
                className={`h-2.5 w-2.5 shrink-0 fill-current transition-colors ${
                  isPlaying
                    ? 'text-emerald-400'
                    : 'text-zinc-600 group-hover:text-white'
                }`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
