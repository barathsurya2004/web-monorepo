import type { SportStream } from '@/types/stream';

export interface SportMeta {
  label: string;
  accent: string;
  glow: string;
}

const SPORT_META: Record<string, SportMeta> = {
  all: {
    label: 'All Sports',
    accent: '#FFFFFF',
    glow: 'rgba(255, 255, 255, 0.06)',
  },
  soccer: {
    label: 'Soccer',
    accent: '#34D399',
    glow: 'rgba(52, 211, 153, 0.11)',
  },
  basketball: {
    label: 'Basketball',
    accent: '#FB923C',
    glow: 'rgba(251, 146, 60, 0.11)',
  },
  hockey: {
    label: 'Hockey',
    accent: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.11)',
  },
  football: {
    label: 'Football',
    accent: '#A78BFA',
    glow: 'rgba(167, 139, 250, 0.11)',
  },
  baseball: {
    label: 'Baseball',
    accent: '#F87171',
    glow: 'rgba(248, 113, 113, 0.11)',
  },
  combat: {
    label: 'Combat',
    accent: '#FB7185',
    glow: 'rgba(251, 113, 133, 0.12)',
  },
  racing: {
    label: 'Racing',
    accent: '#FBBF24',
    glow: 'rgba(251, 191, 36, 0.11)',
  },
  tennis: {
    label: 'Tennis',
    accent: '#A3E635',
    glow: 'rgba(163, 230, 53, 0.10)',
  },
  cricket: {
    label: 'Cricket',
    accent: '#2DD4BF',
    glow: 'rgba(45, 212, 191, 0.11)',
  },
};

export function getSportMeta(category: string): SportMeta {
  const key = category.toLowerCase();
  if (SPORT_META[key]) return SPORT_META[key];
  return {
    label: key.charAt(0).toUpperCase() + key.slice(1),
    accent: '#E4E4E7',
    glow: 'rgba(255, 255, 255, 0.07)',
  };
}

/**
 * Determine if a match is currently live based on timestamp or active viewers.
 * Streams go up shortly before match_timestamp; once match_timestamp has passed
 * (or viewers > 0 within 15 min of start), treat it as live.
 */
export function isStreamLive(stream: SportStream, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!stream.match_timestamp) return true;
  if (stream.match_timestamp <= nowSec) return true;
  if ((stream.viewers ?? 0) > 0 && stream.match_timestamp - nowSec <= 900) return true;
  return false;
}

export function formatViewers(count?: number): string {
  if (!count || count <= 0) return '0';
  if (count >= 1000) {
    const k = count / 1000;
    return `${k >= 10 ? k.toFixed(0) : k.toFixed(1)}K`;
  }
  return String(count);
}

export function formatKickoffTime(timestampSec: number): string {
  if (!timestampSec) return 'Live';
  const date = new Date(timestampSec * 1000);
  const now = new Date();
  const diffMin = Math.round((date.getTime() - now.getTime()) / 60_000);

  if (diffMin <= 0) {
    const elapsedMin = Math.abs(diffMin);
    if (elapsedMin < 60) return `Started ${elapsedMin}m ago`;
    const h = Math.floor(elapsedMin / 60);
    const m = elapsedMin % 60;
    return m > 0 ? `Live · ${h}h ${m}m` : `Live · ${h}h`;
  }

  if (diffMin < 60) {
    return `In ${diffMin}m`;
  }

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (isSameDay) return `Today · ${timeStr}`;

  const dayStr = date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${dayStr} · ${timeStr}`;
}

export function formatClockTime(timestampSec: number): string {
  if (!timestampSec) return '';
  return new Date(timestampSec * 1000).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}
