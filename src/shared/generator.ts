import { CLIFF, ROCK, SNOW, STASH, TREE } from './types.ts';
import type { CellKind, Condition, Mountain } from './types.ts';
import { hash32, mulberry32, noise2, pick, randInt } from './rng.ts';
import type { Rng } from './rng.ts';
import { ADJECTIVES, APP_SALT, conditionFor, LANDFORMS, REPORTS, STORM_REPORTS } from './daily.ts';
import { canStart, isCompleteLine, scoreLine, STASH_DEPTH } from './rules.ts';
import { countCarves, countStashes, kBestDiverse, solve } from './solver.ts';

export const MAX_ATTEMPTS = 200;
export const W = 9;
export const heightFor = (c: Condition): number => (c === 'big' ? 20 : 16);

/** Builds attempt `attempt` for a day without validating it (fast path for the client). */
export function buildMountain(dayId: string, attempt: number): Mountain {
  const condition = conditionFor(dayId);
  const rng = mulberry32(hash32(`${APP_SALT}:${dayId}:${attempt}`));
  const w = W, h = heightFor(condition);
  const big = condition === 'big';
  const n = w * h;
  const at = (r: number, c: number) => r * w + c;

  // 1. depth
  const shade = noise2(rng, w, h, 3.2);
  const cut = [...shade].sort((a, b) => a - b)[Math.floor(n * 0.6)] ?? 0.5;
  const depth: number[] = shade.map((v) => (v < cut ? 1 : 2));
  const kind: CellKind[] = new Array<CellKind>(n).fill(SNOW);

  // 2. tree groves: top q% of a clustered noise field
  const treeField = noise2(rng, w, h, 2.4);
  const treePct = 0.18 + rng() * 0.07;
  const protectedCell = (r: number, c: number) => r === h - 1 || (r === 0 && c >= 3 && c <= 5);
  const ranked = treeField.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v);
  let trees = 0;
  for (const { i } of ranked) {
    if (trees >= Math.round(n * treePct)) break;
    if (protectedCell(Math.floor(i / w), i % w)) continue;
    kind[i] = TREE;
    trees++;
  }

  // 3. rocks
  for (let k = randInt(rng, 3, 6), tries = 0; k > 0 && tries < 200; tries++) {
    const r = randInt(rng, 1, h - 2), c = randInt(rng, 0, w - 1);
    if (kind[at(r, c)] !== SNOW) continue;
    kind[at(r, c)] = ROCK;
    k--;
  }

  // 4. cliff bands with a clear 3-cell run-in and an open landing
  const bandRows: number[] = [];
  const bands = big ? 2 : 1;
  for (let b = 0; b < bands; b++) {
    const lo = big ? (b === 0 ? 5 : 12) : 5;
    const hi = big ? (b === 0 ? 9 : h - 5) : h - 5;
    const r = randInt(rng, lo, hi);
    const width = randInt(rng, 2, 4);
    const c0 = randInt(rng, 0, w - width);
    bandRows.push(r);
    for (let c = c0; c < c0 + width; c++) {
      kind[at(r, c)] = CLIFF;
      depth[at(r, c)] = 0;
      for (const rr of [r - 3, r - 2, r - 1, r + 1]) if (kind[at(rr, c)] !== SNOW) kind[at(rr, c)] = SNOW;
    }
  }

  // 5. stashes: favour below cliffs, tree gaps and the edges
  const isBlk = (r: number, c: number) => c < 0 || c >= w || kind[at(r, c)] === TREE || kind[at(r, c)] === ROCK;
  const cands: { i: number; wt: number }[] = [];
  for (let r = 1; r < h; r++) for (let c = 0; c < w; c++) {
    if (kind[at(r, c)] !== SNOW) continue;
    let wt = 1;
    if (kind[at(r - 1, c)] === CLIFF || (r > 1 && kind[at(r - 2, c)] === CLIFF)) wt += 5;
    if (isBlk(r, c - 1) && isBlk(r, c + 1)) wt += 4;
    else if (isBlk(r - 1, c) || isBlk(r, c - 1) || isBlk(r, c + 1)) wt += 2;
    if (c <= 1 || c >= w - 2) wt += 1.5;
    cands.push({ i: at(r, c), wt });
  }
  const stashTarget = big ? randInt(rng, 6, 8) : randInt(rng, 4, 6);
  for (let k = 0; k < stashTarget && cands.length; k++) {
    const total = cands.reduce((s, x) => s + x.wt, 0);
    let roll = rng() * total;
    let j = 0;
    for (; j < cands.length - 1; j++) { roll -= cands[j]!.wt; if (roll <= 0) break; }
    const [chosen] = cands.splice(j, 1);
    if (!chosen) break;
    kind[chosen.i] = STASH;
  }
  for (let i = 0; i < n; i++) {
    const k = kind[i];
    if (k === STASH) depth[i] = STASH_DEPTH;
    else if (k !== SNOW) depth[i] = 0;
  }

  return { dayId, attempt, w, h, kind, depth, shade, condition, ...flavor(rng, condition) };
}

function flavor(rng: Rng, condition: Condition) {
  const name = `${pick(rng, ADJECTIVES)} ${pick(rng, LANDFORMS)}`;
  const snowfallCm = condition === 'storm' ? randInt(rng, 40, 70) : randInt(rng, 18, 48);
  const report = pick(rng, condition === 'storm' ? STORM_REPORTS : REPORTS);
  return { name, snowfallCm, report };
}

export type Validation = { ok: boolean; reason: string; best: number; alts: number[]; jumpBest: number; starts: number };

/** Every daily mountain must pass these before it's posted. */
export function validate(m: Mountain): Validation {
  const fresh = new Array<number>(m.w * m.h).fill(100);
  const res = solve(m, fresh);
  const fail = (reason: string, best = 0): Validation => ({ ok: false, reason, best, alts: [], jumpBest: 0, starts: 0 });
  if (!res.best) return fail('no line');
  const best = res.best.units;
  const carves = countCarves(res.best.cols);
  if (carves < 3) return fail('best line too straight', best);
  // no autopilot: if non-stop zig-zag wins, the terrain isn't asking anything of the player
  if (carves / (m.h - 2) >= 0.7) return fail('best line is pure zig-zag', best);
  if (countStashes(m, res.best.cols) < 1) return fail('best line skips stashes', best);
  const jumpBest = res.bestJump?.units ?? 0;
  if (jumpBest < 0.8 * best) return fail('jump line not competitive', best);
  for (let c = 0; c < m.w; c++) {
    const straight = new Array<number>(m.h).fill(c);
    if (isCompleteLine(m, straight) && scoreLine(m, straight, new Array(m.w * m.h).fill(0)).units >= 0.6 * best) {
      return fail('straight line too good', best);
    }
  }
  let starts = 0;
  for (let c = 0; c < m.w; c++) if (canStart(m, c) && solve(m, fresh, [c]).best) starts++;
  if (starts < 4) return fail('too few gates', best);
  const alts = kBestDiverse(m, fresh, 3, 0.5).map((s) => s.units);
  if (alts.length < 3 || alts.some((u) => u < 0.85 * best)) return fail('no real alternatives', best);
  return { ok: true, reason: 'ok', best, alts, jumpBest, starts };
}

/** The first attempt that validates. Server-side; the attempt index ships in postData. */
export function generateDay(dayId: string): { mountain: Mountain; validation: Validation } {
  let last: { mountain: Mountain; validation: Validation } | null = null;
  for (let a = 0; a < MAX_ATTEMPTS; a++) {
    const mountain = buildMountain(dayId, a);
    const validation = validate(mountain);
    if (validation.ok) return { mountain, validation };
    if (!last || validation.best > last.validation.best) last = { mountain, validation };
  }
  // Never observed in 365-day test runs; still ship something playable rather than nothing.
  if (!last) throw new Error('generator produced nothing');
  return last;
}

