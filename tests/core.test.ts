import { describe, expect, it } from 'vitest';
import { CLIFF, ROCK, SNOW, STASH, TREE } from '../src/shared/types.ts';
import type { CellKind, Mountain, Tier } from '../src/shared/types.ts';
import { sharedRanks } from '../src/shared/api.ts';
import { STASH_DEPTH, firstIllegalRow, isCompleteLine, lineIQ, scoreLine, stepFail, tierOf, tiersFor, f100For, trackedCount } from '../src/shared/rules.ts';
import { kBestDiverse, overlap, solve, trueUnits } from '../src/shared/solver.ts';
import { buildMountain, generateDay, validate } from '../src/shared/generator.ts';
import { addDays, conditionFor, dayIdFor, weekIdFor } from '../src/shared/daily.ts';
import { decodeLine, encodeLine, parseCols } from '../src/shared/encoding.ts';
import { mulberry32 } from '../src/shared/rng.ts';

/** Builds a mountain from rows of chars: . snow(1)  : snow(2)  * stash  T tree  R rock  = cliff */
function grid(rows: string[]): Mountain {
  const h = rows.length, w = rows[0]!.length;
  const kind: CellKind[] = [], depth: number[] = [];
  for (const row of rows) for (const ch of row) {
    const k: CellKind = ch === '*' ? STASH : ch === 'T' ? TREE : ch === 'R' ? ROCK : ch === '=' ? CLIFF : SNOW;
    kind.push(k);
    depth.push(k === STASH ? STASH_DEPTH : k === SNOW ? (ch === ':' ? 2 : 1) : 0);
  }
  return { dayId: 'test', attempt: 0, w, h, kind, depth, shade: depth.map(() => 0.5), condition: 'bluebird', name: 'Test', snowfallCm: 0, report: '' };
}
const fresh = (m: Mountain): Tier[] => new Array<Tier>(m.w * m.h).fill(0);

function allLines(m: Mountain): number[][] {
  const out: number[][] = [];
  const rec = (cols: number[]) => {
    if (firstIllegalRow(m, cols) !== null) return;
    if (cols.length === m.h) { out.push([...cols]); return; }
    const last = cols[cols.length - 1]!;
    for (const dc of [-1, 0, 1]) rec([...cols, last + dc]);
  };
  for (let c = 0; c < m.w; c++) rec([c]);
  return out;
}

function randomGrid(seed: number): Mountain {
  const rng = mulberry32(seed);
  const rows: string[] = [];
  for (let r = 0; r < 6; r++) {
    let s = '';
    for (let c = 0; c < 5; c++) {
      const x = rng();
      s += r === 0 ? (x < 0.15 ? 'T' : '.') : x < 0.15 ? 'T' : x < 0.2 ? 'R' : x < 0.3 && r >= 3 && r <= 4 ? '=' : x < 0.4 ? '*' : x < 0.7 ? ':' : '.';
    }
    rows.push(s);
  }
  return grid(rows);
}

describe('freshness tiers', () => {
  it('boundaries', () => {
    expect(tierOf(0, 100)).toBe(0);
    expect(tierOf(1, 0)).toBe(1);
    expect(tierOf(1, 10)).toBe(1);
    expect(tierOf(8, 100)).toBe(1); // ceil(0.08·100) = 8
    expect(tierOf(9, 100)).toBe(2);
    expect(tierOf(25, 100)).toBe(2);
    expect(tierOf(26, 100)).toBe(3);
    expect(tierOf(3, 2)).toBe(2); // max(3, …)
    expect(tierOf(4, 2)).toBe(3);
  });
});

describe('legality', () => {
  const m = grid([
    '...',
    '.T.',
    'T..',
    '...',
    '.=.',
    '...',
  ]);
  it('blocks trees and corner cuts', () => {
    expect(stepFail(m, 0, 1, 0, 0)).toBe('blocked');
    expect(stepFail(m, 1, 0, 1, 0)).toBe('corner'); // (1,1) tree and (2,0) tree
    expect(stepFail(m, 0, 0, 1, 0)).toBe('blocked');
  });
  it('cliff needs two straight steps and a straight landing', () => {
    expect(isCompleteLine(m, [2, 2, 1, 1, 1, 1])).toBe(false); // speed 1 entering cliff
    expect(isCompleteLine(m, [2, 2, 2, 1, 1, 1])).toBe(false); // diagonal into cliff
    expect(isCompleteLine(m, [0, 0, 1, 1, 1, 1].map((c, i) => (i < 2 ? 2 : c)))).toBe(false);
    const ok = grid(['...', '...', '...', '...', '.=.', '...']);
    expect(isCompleteLine(ok, [1, 1, 1, 1, 1, 1])).toBe(true);
    expect(isCompleteLine(ok, [1, 1, 1, 1, 1, 0])).toBe(false); // must land straight
    expect(isCompleteLine(ok, [0, 1, 1, 1, 1, 1])).toBe(true); // speed 2 at row 3
    expect(isCompleteLine(ok, [0, 0, 1, 1, 1, 1])).toBe(false); // speed 1 at row 3
  });
});

describe('scoring', () => {
  it('golden: straight fresh run', () => {
    const m = grid(['.', ':', '*', '.']);
    expect(scoreLine(m, [0, 0, 0, 0], fresh(m)).score).toBe(10 + 20 + 80 + 10);
  });
  it('golden: carve chain multiplies', () => {
    const m = grid(['...', '...', '...', '...']);
    // dc +1, -1, +1 → chains 0, 1, 2 at +50% each
    const s = scoreLine(m, [0, 1, 0, 1], fresh(m));
    expect(s.carves).toBe(2);
    expect(s.score).toBe(10 + 10 + 15 + 20);
  });
  it('golden: jump gives air on landing freshness', () => {
    const m = grid(['.', '.', '.', '=', ':']);
    const s = scoreLine(m, [0, 0, 0, 0, 0], fresh(m));
    expect(s.jumps).toBe(1);
    expect(s.score).toBe(10 + 10 + 10 + 0 + 20 + 150);
    const tiers: Tier[] = [0, 0, 0, 0, 3];
    expect(scoreLine(m, [0, 0, 0, 0, 0], tiers).score).toBe(30 + 2 + 15);
  });
  it('golden: tracked cells and fresh cuts', () => {
    const m = grid([':', ':', ':']);
    const s = scoreLine(m, [0, 0, 0], [0, 1, 2]);
    expect(s.score).toBe(20 + 12 + 6);
    expect(s.freshCuts).toBe(1);
    expect(s.freshPct).toBe(33);
  });
  it('golden: chain resets on straight and same-direction', () => {
    const m = grid(['....', '....', '....', '....', '....', '....']);
    const s = scoreLine(m, [0, 1, 0, 0, 1, 2], fresh(m));
    expect(s.cells.map((c) => c.chain)).toEqual([0, 0, 1, 0, 0, 0]);
  });
  it('line IQ', () => {
    expect(lineIQ(94, 100)).toBe(94);
    expect(lineIQ(100, 100)).toBe(100);
    expect(lineIQ(120, 100)).toBe(100);
  });
});

describe('solver', () => {
  it('equals brute force on 200 random 5×6 grids, with random tracks', () => {
    let checked = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = randomGrid(seed);
      const rng = mulberry32(seed * 7);
      const tiers = m.kind.map(() => (rng() < 0.5 ? 0 : Math.floor(rng() * 4))) as Tier[];
      const f = f100For(tiers);
      const lines = allLines(m);
      const res = solve(m, f);
      if (lines.length === 0) { expect(res.best).toBeNull(); continue; }
      const brute = Math.max(...lines.map((l) => scoreLine(m, l, tiers).units));
      expect(res.best).not.toBeNull();
      expect(res.best!.units).toBe(brute);
      expect(isCompleteLine(m, res.best!.cols)).toBe(true);
      expect(scoreLine(m, res.best!.cols, tiers).units).toBe(res.best!.units);
      expect(trueUnits(m, f, res.best!.cols)).toBe(res.best!.units);
      const jumpLines = lines.filter((l) => scoreLine(m, l, tiers).jumps > 0);
      expect(res.bestJump?.units ?? -1).toBe(jumpLines.length ? Math.max(...jumpLines.map((l) => scoreLine(m, l, tiers).units)) : -1);
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });
  it('kBestDiverse returns legal, sufficiently different lines', () => {
    const m = generateDay('2026-12-01').mountain;
    const f = new Array(m.w * m.h).fill(100);
    const picks = kBestDiverse(m, f, 3, 0.5);
    expect(picks.length).toBe(3);
    for (let i = 0; i < picks.length; i++) {
      expect(isCompleteLine(m, picks[i]!.cols)).toBe(true);
      for (let j = 0; j < i; j++) expect(overlap(picks[i]!.cols, picks[j]!.cols)).toBeLessThanOrEqual(0.5);
    }
  });
});

describe('generator', () => {
  it('365 consecutive days validate and are deterministic', async () => {
    for (let d = 0; d < 365; d++) {
      // yield now and then so vitest's worker heartbeat isn't starved by this long synchronous loop
      if (d % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      const dayId = addDays('2026-12-01', d);
      const { mountain, validation } = generateDay(dayId);
      expect(validation.ok, `${dayId}: ${validation.reason}`).toBe(true);
      // client fast path rebuilds the identical mountain from (dayId, attempt)
      expect(JSON.stringify(buildMountain(dayId, mountain.attempt))).toBe(JSON.stringify(mountain));
    }
  }, 120_000);
  it('validate passes for the shipped attempt', () => {
    const { mountain } = generateDay('2026-12-05');
    expect(validate(mountain).ok).toBe(true);
    expect(mountain.h).toBe(20); // Saturday = Big Mountain
  });
  it('conditions by weekday', () => {
    expect(conditionFor('2026-12-01')).toBe('storm'); // Tue
    expect(conditionFor('2026-12-02')).toBe('bluebird');
    expect(conditionFor('2026-12-05')).toBe('big');
    expect(dayIdFor(Date.parse('2026-12-01T23:59:59Z'))).toBe('2026-12-01');
    expect(weekIdFor('2026-11-30')).toBe('2026-11-30'); // Monday
    expect(weekIdFor('2026-12-06')).toBe('2026-11-30'); // Sunday belongs to the same week
    expect(weekIdFor('2026-12-07')).toBe('2026-12-07');
  });
});

describe('encoding', () => {
  it('round-trips lines', () => {
    const cols = [4, 4, 3, 4, 5, 6, 7, 8, 8, 7, 6, 5, 4, 3, 2, 1];
    expect(decodeLine(encodeLine(cols), 9, 16)).toEqual(cols);
    expect(decodeLine('44', 9, 16)).toBeNull();
    expect(decodeLine('9'.repeat(16), 9, 16)).toBeNull();
  });
  it('validates client cols', () => {
    expect(parseCols([1, 2], 9, 2)).toEqual([1, 2]);
    expect(parseCols([1, 9], 9, 2)).toBeNull();
    expect(parseCols([1, 1.5], 9, 2)).toBeNull();
    expect(parseCols('11', 9, 2)).toBeNull();
  });
  it('tiersFor', () => {
    expect(tiersFor([0, 1, 50], 100)).toEqual([0, 1, 3]);
  });
});

describe('result card: tracked cells', () => {
  it('counts rows ridden on tracked snow, ignoring fresh rows and air', () => {
    expect(trackedCount('')).toBe(0);
    expect(trackedCount('0000j0')).toBe(0);
    expect(trackedCount('0123j3')).toBe(4);
  });
});

describe('leaderboard: Line IQ alone decides rank', () => {
  it('equal values share a rank', () => {
    expect(sharedRanks([100, 100, 97, 97, 90])).toEqual([1, 1, 3, 3, 5]);
    expect(sharedRanks([])).toEqual([]);
  });
});

describe('daily sky (art only)', () => {
  it('bluebird days get a fixed sky; storm and big-mountain days get none; all four skies occur', async () => {
    const { skyFor, dayLabel, dayDate } = await import('../src/shared/daily.ts');
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const d = addDays('2026-12-01', i);
      const s = skyFor(d);
      expect(s === null).toBe(conditionFor(d) !== 'bluebird');
      expect(skyFor(d)).toBe(s);
      if (s) seen.add(s);
    }
    expect([...seen].sort()).toEqual(['dusk', 'golden', 'midday', 'night']);
    expect(dayLabel('2026-12-09', 'bluebird')).toBe('Bluebird · Night');
    expect(dayLabel('2026-12-08', 'storm')).toBe('Storm Day');
    expect(dayDate('2026-12-06')).toBe('Sun, Dec 6');
    expect(dayDate('2027-01-01')).toBe('Fri, Jan 1');
    expect(dayDate('')).toBe('');
  });
});
