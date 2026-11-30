import { addDays } from '../src/shared/daily.ts';
import { buildMountain, generateDay, MAX_ATTEMPTS, validate } from '../src/shared/generator.ts';
import { TREE, STASH } from '../src/shared/types.ts';

const days = Number(process.argv[2] ?? 365);
const start = process.argv[3] ?? '2026-12-01';
const reasons = new Map<string, number>();
const attempts: number[] = [], bests: number[] = [], treePct: number[] = [], stashN: number[] = [];
let failed = 0;
const t0 = Date.now();
for (let d = 0; d < days; d++) {
  const dayId = addDays(start, d);
  let a = 0;
  for (; a < MAX_ATTEMPTS; a++) {
    const v = validate(buildMountain(dayId, a));
    if (v.ok) break;
    reasons.set(v.reason, (reasons.get(v.reason) ?? 0) + 1);
  }
  if (a === MAX_ATTEMPTS) { failed++; continue; }
  const { mountain: m, validation } = generateDay(dayId);
  attempts.push(a + 1);
  bests.push(Math.round(validation.best / 100));
  treePct.push(m.kind.filter((k) => k === TREE).length / m.kind.length);
  stashN.push(m.kind.filter((k) => k === STASH).length);
}
const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)] ?? 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
console.log(`days ${days}  failed ${failed}  time ${Date.now() - t0}ms`);
console.log(`attempts  median ${q(attempts, 0.5)}  p95 ${q(attempts, 0.95)}  max ${Math.max(...attempts)}`);
console.log(`best pts  min ${Math.min(...bests)}  median ${q(bests, 0.5)}  max ${Math.max(...bests)}`);
console.log(`trees     mean ${(100 * sum(treePct) / treePct.length).toFixed(1)}%`);
console.log(`stashes   mean ${(sum(stashN) / stashN.length).toFixed(1)}`);
console.log('rejections:', Object.fromEntries([...reasons].sort((a, b) => b[1] - a[1])));
