import type { DayIQ, UserStats } from './api.ts';

/** Long-term progression: the reason today's run counts for more than today. */
export type Rank = { name: string; runs: number; cuts: number; perfects: number };

export const RANKS: readonly Rank[] = [
  { name: 'Rookie', runs: 0, cuts: 0, perfects: 0 },
  { name: 'Patroller', runs: 3, cuts: 15, perfects: 0 },
  { name: 'Guide', runs: 7, cuts: 40, perfects: 0 },
  { name: 'Powder Hound', runs: 14, cuts: 100, perfects: 0 },
  { name: 'Legend', runs: 30, cuts: 250, perfects: 1 },
];

export type RankState = {
  rank: Rank;
  index: number;
  next: Rank | null;
  /** what's still missing for the next rank (0 when met) */
  need: { runs: number; cuts: number; perfects: number } | null;
};

const meets = (s: Pick<UserStats, 'runs' | 'freshCutsTotal' | 'perfects'>, r: Rank) =>
  s.runs >= r.runs && s.freshCutsTotal >= r.cuts && s.perfects >= r.perfects;

export function rankFor(s: Pick<UserStats, 'runs' | 'freshCutsTotal' | 'perfects'>): RankState {
  let index = 0;
  RANKS.forEach((r, i) => { if (meets(s, r)) index = i; });
  const rank = RANKS[index]!;
  const next = RANKS[index + 1] ?? null;
  const need = next
    ? { runs: Math.max(0, next.runs - s.runs), cuts: Math.max(0, next.cuts - s.freshCutsTotal), perfects: Math.max(0, next.perfects - s.perfects) }
    : null;
  return { rank, index, next, need };
}

/** Plain-language "what's left" for the next rank, e.g. "2 more runs · 9 more fresh cuts". */
export function needText(need: RankState['need']): string {
  if (!need) return '';
  const parts: string[] = [];
  if (need.runs) parts.push(`${need.runs} more run${need.runs === 1 ? '' : 's'}`);
  if (need.cuts) parts.push(`${need.cuts} more fresh cut${need.cuts === 1 ? '' : 's'}`);
  if (need.perfects) parts.push('a Perfect Line');
  return parts.join(' · ');
}

/** Skill trend: average Line IQ over the last 7 days vs the 7 before. Needs 14 days, oldest first. */
export function iqTrend(history: readonly DayIQ[]): { avg: number; delta: number | null } | null {
  const avg = (xs: readonly DayIQ[]) => {
    const v = xs.filter((d) => d.iq !== null).map((d) => d.iq!);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const recent = avg(history.slice(-7));
  if (recent === null) return null;
  const before = avg(history.slice(-14, -7));
  return { avg: Math.round(recent), delta: before === null ? null : Math.round(recent - before) };
}
