import { describe, expect, it } from 'vitest';
import { isCompleteLine } from '../src/shared/rules.ts';
import { generateDay } from '../src/shared/generator.ts';
import { addDays } from '../src/shared/daily.ts';
import { mulberry32 } from '../src/shared/rng.ts';
import { gates, tryStep } from '../src/client/lib/planner.ts';

describe('planner never offers a dead end', () => {
  it('random players who only take offered moves always reach the lodge', () => {
    const rng = mulberry32(7);
    let day = '2026-12-04';
    for (let d = 0; d < 120; d++, day = addDays(day, 1)) {
      const { mountain: m } = generateDay(day);
      const g = gates(m);
      expect(g.length, day).toBeGreaterThan(0);
      for (let p = 0; p < 50; p++) {
        let cols = [g[Math.floor(rng() * g.length)]!];
        while (cols.length < m.h) {
          const next = [-1, 0, 1].map((dc) => tryStep(m, cols, dc)).filter((x) => !x.fail);
          expect(next.length, `${day} stuck at row ${cols.length}`).toBeGreaterThan(0);
          cols = next[Math.floor(rng() * next.length)]!.cols;
        }
        expect(isCompleteLine(m, cols), day).toBe(true);
      }
    }
  });
});
