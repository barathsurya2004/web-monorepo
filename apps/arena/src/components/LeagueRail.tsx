interface LeagueItem {
  name: string;
  count: number;
}

interface LeagueRailProps {
  leagues: LeagueItem[];
  selectedLeague: string;
  onSelectLeague: (league: string) => void;
  totalCount: number;
}

export function LeagueRail({
  leagues,
  selectedLeague,
  onSelectLeague,
  totalCount,
}: LeagueRailProps) {
  if (leagues.length < 2) return null;

  return (
    <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
      <button
        type="button"
        onClick={() => onSelectLeague('all')}
        className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
          selectedLeague === 'all'
            ? 'bg-white/[0.1] text-white'
            : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200'
        }`}
      >
        All Leagues
        <span className="ml-1.5 font-mono text-[10px] tabular-nums opacity-60">
          {totalCount}
        </span>
      </button>

      {leagues.map((league) => {
        const active = selectedLeague === league.name;
        return (
          <button
            key={league.name}
            type="button"
            onClick={() => onSelectLeague(league.name)}
            className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              active
                ? 'bg-white/[0.1] text-white'
                : 'text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200'
            }`}
          >
            {league.name}
            <span className="ml-1.5 font-mono text-[10px] tabular-nums opacity-60">
              {league.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
