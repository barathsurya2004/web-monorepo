import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import type { FollowedTeam } from '@/hooks/useFollowedTeams';
import type { SportStream } from '@/types/stream';
import { getSportMeta } from '@/utils/sports';
import { TeamLogo } from './TeamLogo';

interface FollowTeamsModalProps {
  isOpen: boolean;
  streams: SportStream[];
  followedTeams: FollowedTeam[];
  isTeamFollowed: (name?: string) => boolean;
  onToggleFollow: (team: FollowedTeam) => void;
  onClose: () => void;
}

interface DiscoveredTeam {
  name: string;
  logo?: string;
  league?: string;
  category: string;
}

export function FollowTeamsModal({
  isOpen,
  streams,
  followedTeams,
  isTeamFollowed,
  onToggleFollow,
  onClose,
}: FollowTeamsModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Extract unique teams from live & upcoming schedule
  const availableTeams = useMemo<DiscoveredTeam[]>(() => {
    const map = new Map<string, DiscoveredTeam>();
    for (const s of streams) {
      for (const team of [s.team1, s.team2]) {
        if (!team?.name) continue;
        const key = team.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            name: team.name.trim(),
            logo: team.logo,
            league: s.league,
            category: s.category,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [streams]);

  const filteredTeams = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return availableTeams;
    return availableTeams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.league && t.league.toLowerCase().includes(q)) ||
        t.category.toLowerCase().includes(q)
    );
  }, [availableTeams, query]);

  const trimmedQuery = query.trim();
  const exactMatchExists = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return (
      availableTeams.some((t) => t.name.toLowerCase() === q) ||
      followedTeams.some((t) => t.name.toLowerCase() === q)
    );
  }, [trimmedQuery, availableTeams, followedTeams]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[10vh] backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Follow teams"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-white/[0.12] bg-obsidian-900 shadow-[0_32px_100px_rgba(0,0,0,0.9)] animate-fadeUp"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-[0.04em] text-white leading-none">
              Following Teams
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Followed teams auto-pin to the top of your home schedule.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Currently Followed Chips */}
        {followedTeams.length > 0 && (
          <div className="border-b border-white/[0.06] bg-obsidian-950/60 px-5 py-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              Following ({followedTeams.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {followedTeams.map((team) => (
                <button
                  key={team.name}
                  type="button"
                  onClick={() => onToggleFollow(team)}
                  className="group inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-200 transition-colors hover:border-red-400/40 hover:bg-red-500/10 hover:text-red-200"
                  title={`Unfollow ${team.name}`}
                >
                  {team.logo ? (
                    <img
                      src={team.logo}
                      alt=""
                      className="h-3.5 w-3.5 object-contain"
                    />
                  ) : (
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  )}
                  <span>{team.name}</span>
                  <X className="h-3 w-3 opacity-60 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search / Add Custom Team */}
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-5 py-3">
          <Search className="h-4 w-4 shrink-0 text-zinc-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && trimmedQuery && !exactMatchExists) {
                e.preventDefault();
                onToggleFollow({ name: trimmedQuery });
                setQuery('');
              }
            }}
            placeholder="Search teams on today's slate or type any team name..."
            className="w-full bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-zinc-500 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Custom team add option */}
        {trimmedQuery && !exactMatchExists && (
          <div className="border-b border-white/[0.06] px-3 py-2">
            <button
              type="button"
              onClick={() => {
                onToggleFollow({ name: trimmedQuery });
                setQuery('');
              }}
              className="flex w-full items-center justify-between rounded-md bg-white/[0.05] px-3 py-2 text-left text-xs font-medium text-white transition-colors hover:bg-white/[0.1]"
            >
              <span className="flex items-center gap-2">
                <Plus className="h-3.5 w-3.5 text-amber-400" />
                Follow &ldquo;{trimmedQuery}&rdquo;
              </span>
              <span className="font-mono text-[10px] text-zinc-400">Custom</span>
            </button>
          </div>
        )}

        {/* Teams List */}
        <div className="max-h-[320px] overflow-y-auto divide-y divide-white/[0.05]">
          {filteredTeams.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-zinc-500">
              No teams match &ldquo;{trimmedQuery}&rdquo; on today&apos;s schedule. Press Enter to follow it anyway.
            </div>
          ) : (
            filteredTeams.map((team) => {
              const followed = isTeamFollowed(team.name);
              return (
                <button
                  key={team.name}
                  type="button"
                  onClick={() => onToggleFollow({ name: team.name, logo: team.logo })}
                  className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <TeamLogo name={team.name} logo={team.logo} size="xs" bare />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-100">
                        {team.name}
                      </p>
                      <p className="truncate text-[10px] uppercase tracking-[0.08em] text-zinc-500">
                        {team.league || getSportMeta(team.category).label}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                      followed
                        ? 'border-amber-400/40 bg-amber-400/15 text-amber-300'
                        : 'border-white/[0.1] bg-obsidian-950 text-zinc-400'
                    }`}
                  >
                    {followed ? (
                      <>
                        <Check className="h-3 w-3" />
                        Following
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" />
                        Follow
                      </>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
