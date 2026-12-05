import { describe, expect, it } from 'vitest';
import { canFinish } from '../src/shared/rules.ts';
import { generateDay } from '../src/shared/generator.ts';
import { addDays } from '../src/shared/daily.ts';
import { mulberry32 } from '../src/shared/rng.ts';
import { gates, popStep, stateOf, tryStep, undosToEscape } from '../src/client/lib/planner.ts';

const finishes = (m: ReturnType<typeof generateDay>['mountain'], cols: number[]) => canFinish(m, cols.length - 1, cols[cols.length - 1]!, stateOf(cols).speed);

describe('dead ends are real, a way down always exists, and the undo hint is exact', () => {
  it('random riders over 120 days', async () => {
    const rng = mulberry32(7);
    let day = '2026-12-04', deadEnds = 0;
    for (let d = 0; d < 120; d++, day = addDays(day, 1)) {
      if (d % 20 === 0) await new Promise((r) => setTimeout(r, 0)); // keep vitest's worker heartbeat alive
      const { mountain: m } = generateDay(day);
      expect(gates(m).filter((c) => canFinish(m, 0, c, 0)).length, day).toBeGreaterThanOrEqual(4);
      for (let p = 0; p < 40; p++) {
        const g = gates(m);
        let cols = [g[Math.floor(rng() * g.length)]!];
        for (;;) {
          if (cols.length === m.h) break;
          const next = [-1, 0, 1].map((dc) => tryStep(m, cols, dc)).filter((x) => !x.fail);
          if (next.length) { cols = next[Math.floor(rng() * next.length)]!.cols; continue; }
          deadEnds++;
          const n = undosToEscape(m, cols);
          expect(n, day).toBeGreaterThan(0);
          let back = cols;
          for (let i = 0; i < n - 1; i++) back = popStep(m, back);
          expect(finishes(m, back), `${day}: ${n - 1} undos should not be enough`).toBe(false);
          back = back.length > 1 ? popStep(m, back) : [];
          if (back.length) expect(finishes(m, back), `${day}: ${n} undos should escape`).toBe(true);
          break;
        }
      }
    }
    expect(deadEnds).toBeGreaterThan(0);
  }, 120_000);
});
