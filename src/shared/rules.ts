import { CLIFF, ROCK, STASH, TREE } from './types.ts';
import type { CellScore, LineScore, Mountain, Tier } from './types.ts';

/** Freshness multiplier ×100 per tier. Tuned with scripts/simulate.ts. */
export const F100: readonly number[] = [100, 60, 30, 10];
export const MAX_CHAIN = 5;
export const JUMP_SPEED = 2;
/** air bonus = AIR × F(landing) points */
export const AIR = 150;

/** Tier thresholds as a share of today's riders (tuned: rider 300 still finds ~16% fresh-or-soft snow). */
export const SOFT_SHARE = 0.08, CHOP_SHARE = 0.25;
export function tierOf(t: number, riders: number): Tier {
  if (t <= 0) return 0;
  if (t <= Math.max(1, Math.ceil(SOFT_SHARE * riders))) return 1;
  if (t <= Math.max(3, Math.ceil(CHOP_SHARE * riders))) return 2;
  return 3;
}

export const tiersFor = (tracks: readonly number[], riders: number): Tier[] => tracks.map((t) => tierOf(t, riders));
export const f100For = (tiers: readonly Tier[]): number[] => tiers.map((t) => F100[t] ?? 0);

export const idx = (m: Mountain, r: number, c: number): number => r * m.w + c;

export function blocked(m: Mountain, r: number, c: number): boolean {
  if (c < 0 || c >= m.w || r < 0 || r >= m.h) return true;
  const k = m.kind[idx(m, r, c)];
  return k === TREE || k === ROCK;
}

export const isCliff = (m: Mountain, r: number, c: number): boolean => m.kind[idx(m, r, c)] === CLIFF;

export const canStart = (m: Mountain, c: number): boolean => !blocked(m, 0, c) && !isCliff(m, 0, c);

export type StepFail = 'bounds' | 'blocked' | 'corner' | 'cliff-speed' | 'cliff-angle' | 'landing';

/**
 * Can a rider at (r, c) with `speed` consecutive straight steps behind them step by `dc` into row r+1?
 * Returns null when legal, or the reason it's not.
 */
export function stepFail(m: Mountain, r: number, c: number, dc: number, speed: number): StepFail | null {
  const nc = c + dc;
  if (r + 1 >= m.h || nc < 0 || nc >= m.w || dc < -1 || dc > 1) return 'bounds';
  if (isCliff(m, r, c) && dc !== 0) return 'landing';
  if (blocked(m, r + 1, nc)) return 'blocked';
  if (dc !== 0 && blocked(m, r, nc) && blocked(m, r + 1, c)) return 'corner';
  if (isCliff(m, r + 1, nc)) {
    if (dc !== 0) return 'cliff-angle';
    if (speed < JUMP_SPEED) return 'cliff-speed';
  }
  return null;
}

const FINISH = new WeakMap<Mountain, Int8Array>();

/**
 * Can a rider at (r, c) with `speed` straight steps behind them still reach the lodge row?
 * Dead ends are allowed; the planner uses this to tell a stuck rider how far to back up.
 */
export function canFinish(m: Mountain, r: number, c: number, speed: number): boolean {
  const s = Math.min(speed, JUMP_SPEED); // speed only matters up to the jump threshold
  let memo = FINISH.get(m);
  if (!memo) { memo = new Int8Array(m.w * m.h * (JUMP_SPEED + 1)); FINISH.set(m, memo); }
  const k = (r * m.w + c) * (JUMP_SPEED + 1) + s;
  if (memo[k]) return memo[k] === 1;
  let ok = r >= m.h - 1;
  for (let dc = -1; !ok && dc <= 1; dc++) if (!stepFail(m, r, c, dc, s)) ok = canFinish(m, r + 1, c + dc, dc === 0 ? s + 1 : 0);
  memo[k] = ok ? 1 : 2;
  return ok;
}

/** Rider state after a step; shared by scoring, solver and the live planner. */
export type RideState = { lastDc: number; chain: number; speed: number };
export const START_STATE: RideState = { lastDc: 0, chain: 0, speed: 0 };

export function nextState(s: RideState, dc: number): RideState & { carve: boolean } {
  if (dc === 0) return { lastDc: 0, chain: 0, speed: s.speed + 1, carve: false };
  const carve = s.lastDc === -dc;
  return { lastDc: dc, chain: carve ? Math.min(MAX_CHAIN, s.chain + 1) : 0, speed: 0, carve };
}

/** Carve bonus per chain step, in tenths (5 → +50% per carve, ×3.5 at chain 5). Tuned by scripts/simulate.ts. */
export const CHAIN_STEP = 5;
/** Depth of a powder stash (snow is 1–2). */
export const STASH_DEPTH = 8;
export const cellUnits = (depth: number, f: number, chain: number): number => depth * f * (10 + CHAIN_STEP * chain);
export const airUnits = (fLanding: number): number => AIR * fLanding;

/** Returns null if the (possibly partial) line is legal, else the first bad row. */
export function firstIllegalRow(m: Mountain, cols: readonly number[]): number | null {
  if (cols.length === 0) return null;
  if (cols.length > m.h) return m.h;
  const c0 = cols[0] ?? -1;
  if (c0 < 0 || c0 >= m.w || !canStart(m, c0)) return 0;
  let s = START_STATE;
  for (let r = 0; r + 1 < cols.length; r++) {
    const c = cols[r] ?? 0;
    const dc = (cols[r + 1] ?? -99) - c;
    if (stepFail(m, r, c, dc, s.speed)) return r + 1;
    s = nextState(s, dc);
  }
  return null;
}

export const isCompleteLine = (m: Mountain, cols: readonly number[]): boolean =>
  cols.length === m.h && firstIllegalRow(m, cols) === null;

/**
 * Scores a legal (possibly partial) line against per-cell tiers.
 * Integer units throughout so client, server and solver agree exactly.
 */
export function scoreLine(m: Mountain, cols: readonly number[], tiers: readonly Tier[]): LineScore {
  const cells: CellScore[] = [];
  let units = 0, carves = 0, jumps = 0, stashes = 0, freshCuts = 0, ridden = 0, fresh = 0;
  let s: RideState = START_STATE;
  for (let r = 0; r < cols.length; r++) {
    const c = cols[r] ?? 0;
    if (r > 0) {
      const ns = nextState(s, c - (cols[r - 1] ?? c));
      if (ns.carve) carves++;
      s = ns;
    }
    const i = idx(m, r, c);
    const tier = tiers[i] ?? 0;
    const f = F100[tier] ?? 0;
    if (m.kind[i] === CLIFF) {
      jumps++;
      cells.push({ row: r, col: c, tier, units: 0, chain: 0, jump: true, freshCut: false });
      continue;
    }
    let u = cellUnits(m.depth[i] ?? 0, f, s.chain);
    if (r > 0 && isCliff(m, r - 1, cols[r - 1] ?? 0)) u += airUnits(f);
    units += u;
    ridden++;
    if (tier === 0) { fresh++; freshCuts++; }
    if (m.kind[i] === STASH) stashes++;
    cells.push({ row: r, col: c, tier, units: u, chain: s.chain, jump: false, freshCut: tier === 0 });
  }
  return {
    units,
    score: Math.round(units / 100),
    cells,
    carves,
    jumps,
    stashes,
    freshCuts,
    freshPct: ridden ? Math.round((100 * fresh) / ridden) : 0,
  };
}

/** Snow per row at drop time: '0'–'3' freshness tier, 'j' for air. Stored on runs; drives the share card. */
export const rowTiersOf = (cells: readonly CellScore[]): string => cells.map((c) => (c.jump ? 'j' : String(c.tier))).join('');

/** Rows ridden on snow someone had already tracked (tier 1–3): explains a lower Line IQ on the result card. */
export const trackedCount = (rowTiers: string): number => [...rowTiers].filter((t) => t === '1' || t === '2' || t === '3').length;

export function lineIQ(score: number, best: number): number {
  if (best <= 0) return 100;
  return Math.max(0, Math.min(100, Math.floor((100 * score) / best)));
}

export function iqLabel(iq: number): string {
  if (iq >= 100) return 'Perfect line';
  if (iq >= 90) return 'Pro line';
  if (iq >= 75) return 'Strong line';
  if (iq >= 50) return 'Solid';
  return 'Made it down';
}
