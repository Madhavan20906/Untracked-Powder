import type { Condition } from './types.ts';

/** Stored on the post (≤2KB) so the client can draw the mountain before any API call. */
export type FtPostData = {
  dayId: string;
  attempt: number;
  dayNumber: number;
  signName: string;
};

export type DayMeta = FtPostData & {
  name: string;
  condition: Condition;
  postId: string;
  createdAt: number;
  /** Hall of Fame: the day's Line of the Day, recorded when the next day opens */
  bestU?: string;
  bestIQ?: number;
};

export type UserStats = {
  streak: number;
  bestStreak: number;
  lastDayId: string;
  runs: number;
  sumIQ: number;
  perfects: number;
  freshCutsTotal: number;
  onboarded: boolean;
};

/** One rider's run, as stored and as returned. Lines are encoded strings (encoding.ts). */
export type RunRecord = {
  u: string;
  a?: string;
  line: string;
  score: number;
  iq: number;
  best: number;
  bestLine: string;
  freshCuts: number;
  freshPct: number;
  carves: number;
  jumps: number;
  riderNo: number;
  /** riders before you when you dropped in */
  ridersBefore: number;
  /** freshness tier per row at drop time, '0'–'3', 'j' for air (share card) */
  rowTiers: string;
  ts: number;
  shared?: 'user' | 'app';
  /** steps the rider erased while drawing (undo, clear, drag back); self-reported, shown but never ranked */
  rewinds?: number | undefined;
};

export type RunResult = RunRecord & { rank: number; riders: number; streak: number; week: number; weekRank: number };

/** One day of a rider's week; iq null = didn't ride. */
export type DayIQ = { dayId: string; iq: number | null };

/** iq is left out until the viewer has ridden today: scores unlock after your run, grooves are always public. */
export type RecentLine = { u: string; line: string; iq?: number | undefined; ts: number };

export type LbRow = { rank: number; u: string; a?: string; iq: number; score: number; line?: string; me?: boolean };
export type StreakRow = { rank: number; u: string; a?: string; streak: number; me?: boolean };
export type WeekRow = { rank: number; u: string; a?: string; week: number; me?: boolean };

export type InitResponse = {
  day: DayMeta;
  isToday: boolean;
  todayPostId?: string;
  tracks: number[];
  riders: number;
  recent: RecentLine[];
  me: { loggedIn: boolean; username?: string; snoovatar?: string; run?: RunResult; stats: UserStats; history: DayIQ[] };
  top: LbRow[];
  serverNow: number;
  nextDayAt: number;
  nextStormAt?: number;
  lastRefillAt?: number;
};

export type RunError = { error: 'closed' | 'login' | 'illegal' | 'exists' | 'busy'; message: string; run?: RunResult };

export type ArchiveDay = { dayId: string; dayNumber: number; name: string; condition: Condition; riders: number; postId: string; myIQ?: number; bestU?: string; bestIQ?: number };

export type DayData = { day: DayMeta; tracks: number[]; riders: number; recent: RecentLine[] };

export type RealtimeMsg =
  // no iq: realtime is a broadcast, and riders who haven't dropped in yet must not see scores
  | { kind: 'run'; u: string; line: string; riders: number; ts: number }
  | { kind: 'refill'; ts: number }
  | { kind: 'newday'; dayId: string; postId: string };

export const channelFor = (dayId: string): string => `ft_${dayId.replaceAll('-', '')}`;

/** Ranks for values sorted best-first; equal values share a rank (100, 100, 97 -> 1, 1, 3). */
export const sharedRanks = (sortedDesc: readonly number[]): number[] => sortedDesc.map((v) => sortedDesc.indexOf(v) + 1);

export const EMPTY_STATS: UserStats = {
  streak: 0, bestStreak: 0, lastDayId: '', runs: 0, sumIQ: 0, perfects: 0, freshCutsTotal: 0, onboarded: false,
};

/**
 * Spoiler-free share card: one emoji per row, quality not route.
 * Blank lines between parts (Reddit markdown joins single newlines). The rider's name is always
 * included because unapproved apps post runAs: 'USER' comments from the app account.
 */
export function shareCard(dayNumber: number, name: string, username: string, r: Pick<RunRecord, 'iq' | 'score' | 'freshCuts' | 'rowTiers' | 'rewinds'>): string {
  const em: Record<string, string> = { '0': '✨', '1': '❄️', '2': '🌫️', '3': '🟫', j: '🪂' };
  const row = [...r.rowTiers].map((t) => em[t] ?? '').join('') + '🏁';
  return `**u/${username}** rode Untracked Powder #${dayNumber} · ${name}\n\nLine IQ ${r.iq} · ${r.score.toLocaleString('en-US')} pts · ${r.freshCuts} fresh cuts${rewindText(r.rewinds, ' · ')}\n\n${row}`;
}

/** Client-reported rewind count, clamped; anything else is treated as unknown. */
export function parseRewinds(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, 999) : undefined;
}

/** "clean line" / "3 rewinds"; empty when unknown (runs recorded before rewinds existed). */
export function rewindText(n: number | undefined, prefix = ''): string {
  if (n === undefined) return '';
  return prefix + (n === 0 ? 'clean line' : `${n} rewind${n === 1 ? '' : 's'}`);
}
