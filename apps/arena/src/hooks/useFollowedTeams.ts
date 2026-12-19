import { useCallback, useEffect, useState } from 'react';
import type { SportStream } from '@/types/stream';

const FOLLOWED_TEAMS_KEY = 'arena_followed_teams_v1';

export interface FollowedTeam {
  name: string;
  logo?: string;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function useFollowedTeams() {
  const [followedTeams, setFollowedTeams] = useState<FollowedTeam[]>(() => {
    try {
      const raw = localStorage.getItem(FOLLOWED_TEAMS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (x): x is FollowedTeam =>
          typeof x === 'object' && x !== null && typeof x.name === 'string' && x.name.trim().length > 0
      );
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(FOLLOWED_TEAMS_KEY, JSON.stringify(followedTeams));
    } catch {
      // Ignore storage errors
    }
  }, [followedTeams]);

  const isTeamFollowed = useCallback(
    (name?: string) => {
      if (!name) return false;
      const target = normalizeName(name);
      return followedTeams.some((t) => normalizeName(t.name) === target);
    },
    [followedTeams]
  );

  const toggleFollowTeam = useCallback((team: FollowedTeam) => {
    const cleanName = team.name.trim();
    if (!cleanName) return;
    const target = normalizeName(cleanName);

    setFollowedTeams((prev) => {
      const exists = prev.some((t) => normalizeName(t.name) === target);
      if (exists) {
        return prev.filter((t) => normalizeName(t.name) !== target);
      }
      return [{ name: cleanName, logo: team.logo }, ...prev];
    });
  }, []);

  const streamMatchesFollowedTeam = useCallback(
    (stream: SportStream): FollowedTeam | null => {
      if (followedTeams.length === 0) return null;
      const t1 = stream.team1?.name ? normalizeName(stream.team1.name) : '';
      const t2 = stream.team2?.name ? normalizeName(stream.team2.name) : '';
      const full = normalizeName(stream.name);

      for (const team of followedTeams) {
        const needle = normalizeName(team.name);
        if (!needle) continue;
        if (t1 === needle || t2 === needle || full.includes(needle)) {
          return team;
        }
      }
      return null;
    },
    [followedTeams]
  );

  return {
    followedTeams,
    isTeamFollowed,
    toggleFollowTeam,
    streamMatchesFollowedTeam,
  };
}
