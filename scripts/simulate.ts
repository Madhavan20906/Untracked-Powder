// Calibration: simulate a day of riders with mixed strategies and report how the crowd moves the best line.
// npx tsx scripts/simulate.ts [riders=300] [days=6] [--csv]
import { addDays } from '../src/shared/daily.ts';
import { generateDay } from '../src/shared/generator.ts';
import { f100For, firstIllegalRow, idx, lineIQ, scoreLine, tiersFor } from '../src/shared/rules.ts';
import { solve } from '../src/shared/solver.ts';
import { mulberry32 } from '../src/shared/rng.ts';
import type { Rng } from '../src/shared/rng.ts';
import type { Mountain } from '../src/shared/types.ts';

type Strategy = 'optimal' | 'greedy' | 'follower' | 'random';
const RIDERS = Number(process.argv[2] ?? 300);
const DAYS = Number(process.argv[3] ?? 6);
const NOISE = Number(process.env.NOISE ?? 1.4);
const CSV = process.argv.includes('--csv');

function pickStrategy(rng: Rng): Strategy {
  const x = rng();
  return x < 0.3 ? 'optimal' : x < 0.7 ? 'greedy' : x < 0.9 ? 'follower' : 'random';
}

function randomLine(m: Mountain, rng: Rng): number[] {
  for (let tries = 0; tries < 500; tries++) {
    const cols = [Math.floor(rng() * m.w)];
    while (cols.length < m.h && firstIllegalRow(m, cols) === null) {
      const opts = [-1, 0, 1].map((d) => cols[cols.length - 1]! + d).filter((c) => firstIllegalRow(m, [...cols, c]) === null);
      if (!opts.length) break;
      cols.push(opts[Math.floor(rng() * opts.length)]!);
    }
    if (cols.length === m.h && firstIllegalRow(m, cols) === null) return cols;
  }
  return solve(m, new Array(m.w * m.h).fill(1)).best!.cols;
}

const cellSet = (m: Mountain, cols: number[]) => new Set(cols.map((c, r) => idx(m, r, c)));
function jaccardDist(a: Set<number>, b: Set<number>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return 1 - inter / (a.size + b.size - inter);
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const iqs: Record<Strategy, number[]> = { optimal: [], greedy: [], follower: [], random: [] };
const drift: Record<number, number[]> = { 10: [], 50: [], 150: [], 300: [] };
const freshCurve: number[][] = [];
const softCurves: number[][] = [];
const randEarly: number[] = [], randLate: number[] = [];

for (let d = 0; d < DAYS; d++) {
  const dayId = addDays('2026-12-01', d);
  const m = generateDay(dayId).mountain;
  const rng = mulberry32(1000 + d);
  const tracks = new Array<number>(m.w * m.h).fill(0);
  let firstBest: Set<number> | null = null;
  const curve: number[] = [], softCurve: number[] = [];
  // cells some legal line can actually ride (unreachable corners don't count as "fresh")
  const reach = m.depth.map((dep, i) => dep > 0 && (solve(m, m.depth.map((_, j) => (j === i ? 100000 : 1))).best?.units ?? 0) >= 100000);
  const openCells = reach.filter(Boolean).length;
  for (let n = 0; n < RIDERS; n++) {
    const tiers = tiersFor(tracks, n);
    const f = f100For(tiers);
    const best = solve(m, f).best!;
    const bestScore = scoreLine(m, best.cols, tiers).score;
    if (!firstBest) firstBest = cellSet(m, best.cols);
    if (drift[n + 1]) drift[n + 1]!.push(jaccardDist(firstBest, cellSet(m, best.cols)));
    const s = pickStrategy(rng);
    let cols: number[];
    if (s === 'optimal') cols = best.cols;
    else if (s === 'greedy') {
      // reads the snow imperfectly: perceived value = true value × lognormal noise
      const noisy = f.map((v, i) => Math.round(v * Math.exp((rng() + rng() + rng() - 1.5) * NOISE) * (m.depth[i]! > 0 ? 1 : 0)));
      cols = solve(m, noisy).best!.cols;
    } else if (s === 'follower') {
      cols = n === 0 ? best.cols : solve(m, tracks.map((t) => t * 100 + 1)).best!.cols;
    } else cols = randomLine(m, rng);
    const iq = lineIQ(scoreLine(m, cols, tiers).score, bestScore);
    iqs[s].push(iq);
    if (s === 'random') (n < 30 ? randEarly : randLate).push(iq);
    cols.forEach((c, r) => { if (m.kind[idx(m, r, c)] !== 4) tracks[idx(m, r, c)]!++; });
    const tNow = tiersFor(tracks, n + 1);
    softCurve.push(Math.round((100 * tNow.filter((t, i) => t <= 1 && reach[i]).length) / openCells));
    curve.push(Math.round((100 * tracks.filter((t, i) => t === 0 && reach[i]).length) / openCells));
  }
  freshCurve.push(curve);
  softCurves.push(softCurve);
}

const avgCurve = freshCurve[0]!.map((_, i) => Math.round(freshCurve.reduce((s, c) => s + c[i]!, 0) / freshCurve.length));
const avgSoft = softCurves[0]!.map((_, i) => Math.round(softCurves.reduce((s, c) => s + c[i]!, 0) / softCurves.length));
if (CSV) {
  console.log('rider,fresh_pct,fresh_or_soft_pct');
  avgCurve.forEach((v, i) => console.log(`${i + 1},${v},${avgSoft[i]}`));
} else {
  console.log(`${DAYS} days × ${RIDERS} riders`);
  for (const [n, xs] of Object.entries(drift)) if (xs.length) console.log(`best-line drift vs rider 1 @${n}: ${(100 * xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(0)}% (target ≥30% by 50)`);
  for (const s of Object.keys(iqs) as Strategy[]) console.log(`median Line IQ ${s.padEnd(8)} ${median(iqs[s])}`);
  console.log(`random IQ early(<30) ${median(randEarly)} late ${median(randLate)}`);
  console.log(`fresh % of mountain @10 ${avgCurve[9]}  @50 ${avgCurve[49]}  @150 ${avgCurve[149]}  @${RIDERS} ${avgCurve[RIDERS - 1]} (t=0 cells)`);
  console.log(`fresh-or-soft % @10 ${avgSoft[9]}  @50 ${avgSoft[49]}  @150 ${avgSoft[149]}  @${RIDERS} ${avgSoft[RIDERS - 1]} (target ≥15)`);
}
