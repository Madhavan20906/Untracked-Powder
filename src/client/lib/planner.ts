import type { Mountain } from '../../shared/types.ts';
import { CLIFF } from '../../shared/types.ts';
import { canFinish, canStart, nextState, START_STATE, stepFail } from '../../shared/rules.ts';
import type { RideState, StepFail } from '../../shared/rules.ts';

export function stateOf(cols: readonly number[]): RideState {
  let s = START_STATE;
  for (let r = 1; r < cols.length; r++) s = nextState(s, cols[r]! - cols[r - 1]!);
  return s;
}

export const isCliffAt = (m: Mountain, r: number, c: number): boolean => m.kind[r * m.w + c] === CLIFF;

/** Adds one step; entering a cliff auto-adds the straight landing (you can't stop mid-air). */
export function tryStep(m: Mountain, cols: readonly number[], dc: number): { cols: number[]; fail: StepFail | null } {
  const r = cols.length - 1, c = cols[r]!;
  if (r + 1 >= m.h) return { cols: [...cols], fail: 'bounds' };
  const fail = stepFail(m, r, c, dc, stateOf(cols).speed);
  if (fail) return { cols: [...cols], fail };
  const next = [...cols, c + dc];
  if (isCliffAt(m, r + 1, c + dc) && r + 2 < m.h && !stepFail(m, r + 1, c + dc, 0, stateOf(next).speed)) next.push(c + dc);
  return { cols: next, fail: null };
}

/** Dead ends are part of the puzzle; this says how many undos get back to a line that can still finish. */
export function undosToEscape(m: Mountain, cols: readonly number[]): number {
  let cur = [...cols], n = 0;
  while (cur.length > 1 && !canFinish(m, cur.length - 1, cur[cur.length - 1]!, stateOf(cur).speed)) { cur = popStep(m, cur); n++; }
  return cur.length > 1 || canFinish(m, 0, cur[0]!, 0) ? n : n + 1;
}

/** Removes the last step; never leaves the rider hanging over a cliff. */
export function popStep(m: Mountain, cols: readonly number[]): number[] {
  const next = cols.slice(0, -1);
  while (next.length > 1 && isCliffAt(m, next.length - 1, next[next.length - 1]!)) next.pop();
  return next;
}

export function gates(m: Mountain): number[] {
  const out: number[] = [];
  for (let c = 0; c < m.w; c++) if (canStart(m, c)) out.push(c);
  return out;
}

export function nearestGate(m: Mountain, c: number): number | null {
  let best: number | null = null;
  for (const g of gates(m)) if (best === null || Math.abs(g - c) < Math.abs(best - c)) best = g;
  return best;
}

/** True when the line end sits 1–3 rows above a cliff in its column without enough speed yet. */
export function nearCliff(m: Mountain, cols: readonly number[]): boolean {
  const r = cols.length - 1, c = cols[r]!;
  for (let k = 1; k <= 3; k++) if (r + k < m.h && isCliffAt(m, r + k, c)) return true;
  return false;
}
