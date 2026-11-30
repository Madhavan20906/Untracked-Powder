import { STASH } from './types.ts';
import type { Mountain } from './types.ts';
import { airUnits, canStart, cellUnits, idx, isCliff, JUMP_SPEED, MAX_CHAIN, stepFail } from './rules.ts';

export type Solved = { units: number; cols: number[] };
export type SolveResult = {
  best: Solved | null;
  /** best line that includes at least one jump */
  bestJump: Solved | null;
};

// State per row: (col, lastDc+1, chain, min(speed,2), jumped)
const NLD = 3, NCH = MAX_CHAIN + 1, NSP = JUMP_SPEED + 1, NJ = 2;

/**
 * Exact DP over every legal line. `f` is the per-cell freshness multiplier ×100
 * (pass a penalised copy to search for alternative lines).
 */
export function solve(m: Mountain, f: readonly number[], starts?: readonly number[]): SolveResult {
  const W = m.w, H = m.h;
  const S = W * NLD * NCH * NSP * NJ;
  const enc = (c: number, ld: number, ch: number, sp: number, j: number) =>
    ((((c * NLD + ld + 1) * NCH + ch) * NSP + sp) * NJ) + j;
  const val: Float64Array[] = [];
  const par: Int32Array[] = [];
  for (let r = 0; r < H; r++) {
    val.push(new Float64Array(S).fill(-1));
    par.push(new Int32Array(S).fill(-1));
  }
  const v0 = val[0]!;
  for (let c = 0; c < W; c++) {
    if (!canStart(m, c) || (starts && !starts.includes(c))) continue;
    const i = idx(m, 0, c);
    v0[enc(c, 0, 0, 0, 0)] = cellUnits(m.depth[i] ?? 0, f[i] ?? 0, 0);
  }
  for (let r = 0; r + 1 < H; r++) {
    const cur = val[r]!, nxt = val[r + 1]!, np = par[r + 1]!;
    for (let c = 0; c < W; c++) {
      const fromCliff = isCliff(m, r, c);
      for (let ld = -1; ld <= 1; ld++) for (let ch = 0; ch < NCH; ch++) for (let sp = 0; sp < NSP; sp++) for (let j = 0; j < NJ; j++) {
        const s = enc(c, ld, ch, sp, j);
        const v = cur[s]!;
        if (v < 0) continue;
        for (let dc = -1; dc <= 1; dc++) {
          if (stepFail(m, r, c, dc, sp)) continue;
          const nc = c + dc;
          let nch = 0, nsp = 0;
          if (dc === 0) nsp = Math.min(JUMP_SPEED, sp + 1);
          else nch = ld === -dc ? Math.min(MAX_CHAIN, ch + 1) : 0;
          const ni = idx(m, r + 1, nc);
          const toCliff = isCliff(m, r + 1, nc);
          let add = 0;
          if (!toCliff) {
            add = cellUnits(m.depth[ni] ?? 0, f[ni] ?? 0, nch);
            if (fromCliff) add += airUnits(f[ni] ?? 0);
          }
          const ns = enc(nc, dc, nch, nsp, toCliff ? 1 : j);
          if (v + add > nxt[ns]!) { nxt[ns] = v + add; np[ns] = s; }
        }
      }
    }
  }
  const last = val[H - 1]!;
  const recon = (state: number): Solved => {
    const cols: number[] = new Array<number>(H);
    let s = state;
    for (let r = H - 1; r >= 0; r--) {
      cols[r] = Math.floor(s / (NLD * NCH * NSP * NJ));
      s = par[r]![s]!;
    }
    return { units: last[state]!, cols };
  };
  let bi = -1, bj = -1;
  for (let s = 0; s < S; s++) {
    const v = last[s]!;
    if (v < 0) continue;
    if (bi < 0 || v > last[bi]!) bi = s;
    if (s % NJ === 1 && (bj < 0 || v > last[bj]!)) bj = s;
  }
  return { best: bi < 0 ? null : recon(bi), bestJump: bj < 0 ? null : recon(bj) };
}

export const overlap = (a: readonly number[], b: readonly number[]): number => {
  let n = 0;
  for (let r = 0; r < a.length; r++) if (a[r] === b[r]) n++;
  return n / Math.max(1, a.length);
};

/**
 * Up to n strong lines sharing ≤ overlapMax of their cells with each other.
 * Re-runs the DP with earlier picks' cells discounted, increasing the discount until the overlap fits.
 * Returned units are the true (undiscounted) values.
 */
export function kBestDiverse(m: Mountain, f: readonly number[], n: number, overlapMax: number): Solved[] {
  const first = solve(m, f).best;
  if (!first) return [];
  const picks: Solved[] = [first];
  const used = new Set<number>();
  const mark = (s: Solved) => s.cols.forEach((c, r) => used.add(idx(m, r, c)));
  mark(first);
  while (picks.length < n) {
    let found: Solved | null = null;
    for (const keep of [0.6, 0.35, 0.15, 0]) {
      const pf = f.map((v, i) => (used.has(i) ? Math.round(v * keep) : v));
      const cand = solve(m, pf).best;
      if (!cand) break;
      if (picks.every((p) => overlap(p.cols, cand.cols) <= overlapMax)) {
        found = { units: trueUnits(m, f, cand.cols), cols: cand.cols };
        break;
      }
    }
    if (!found) break;
    picks.push(found);
    mark(found);
  }
  return picks;
}

/** Units for a line under multipliers f — same arithmetic as scoreLine, for raw f arrays. */
export function trueUnits(m: Mountain, f: readonly number[], cols: readonly number[]): number {
  let u = 0, lastDc = 0, chain = 0;
  for (let r = 0; r < cols.length; r++) {
    const c = cols[r]!;
    if (r > 0) {
      const dc = c - cols[r - 1]!;
      chain = dc === 0 ? 0 : lastDc === -dc ? Math.min(MAX_CHAIN, chain + 1) : 0;
      lastDc = dc;
    }
    const i = idx(m, r, c);
    if (isCliff(m, r, c)) continue;
    u += cellUnits(m.depth[i] ?? 0, f[i] ?? 0, chain);
    if (r > 0 && isCliff(m, r - 1, cols[r - 1]!)) u += airUnits(f[i] ?? 0);
  }
  return u;
}

export const countStashes = (m: Mountain, cols: readonly number[]): number =>
  cols.reduce((n, c, r) => n + (m.kind[idx(m, r, c)] === STASH ? 1 : 0), 0);

export function countCarves(cols: readonly number[]): number {
  let n = 0, last = 0;
  for (let r = 1; r < cols.length; r++) {
    const dc = cols[r]! - cols[r - 1]!;
    if (dc !== 0 && last === -dc) n++;
    last = dc;
  }
  return n;
}
