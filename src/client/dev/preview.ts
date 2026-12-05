// DEV PREVIEW ONLY. Mocks the server so every screen can be designed and screenshotted locally.
// Simulated riders here exist only in this harness; the shipped app never fabricates activity.
// Query: ?view=inline|game  &riders=N  &ran=1  &day=YYYY-MM-DD  &live=1  &anon=1  &closed=1
import { sharedRanks } from '../../shared/api.ts';
import type { InitResponse, LbRow, RecentLine, RunResult } from '../../shared/api.ts';
import { addDays, dayIdFor, nextDayAt } from '../../shared/daily.ts';
import { encodeLine } from '../../shared/encoding.ts';
import { generateDay } from '../../shared/generator.ts';
import { f100For, lineIQ, scoreLine, tiersFor } from '../../shared/rules.ts';
import { mulberry32 } from '../../shared/rng.ts';
import { solve } from '../../shared/solver.ts';
import { CLIFF } from '../../shared/types.ts';

const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'game';
const today = dayIdFor(Date.now());
const dayId = q.get('day') ?? today;
const closed = q.get('closed') === '1';
const { mountain: m } = generateDay(dayId);
const N = Number(q.get('riders') ?? 60);
const rng = mulberry32(42);
const NAMES = ['powderhound', 'tele_tom', 'couloir_kid', 'snowpeas', 'first_chair_fran', 'yardsale', 'bluebird_bea', 'sidecountry', 'face_shots', 'gnar_narwhal', 'apres_anna', 'treewell_ted'];

const tracks = new Array<number>(m.w * m.h).fill(0);
const recent: RecentLine[] = [];
const lb: LbRow[] = [];
let riders = 0;

function simulateRider(i: number) {
  const tiers = tiersFor(tracks, riders);
  const f = f100For(tiers);
  const best = solve(m, f).best!;
  const noise = i % 3 === 0 ? 0 : 1.2;
  const noisy = f.map((v, k) => Math.round(v * Math.exp((rng() + rng() + rng() - 1.5) * noise) * (m.depth[k]! > 0 ? 1 : 0)));
  const cols = noise ? solve(m, noisy).best!.cols : best.cols;
  const score = scoreLine(m, cols, tiers).score;
  const iq = lineIQ(score, Math.max(score, scoreLine(m, best.cols, tiers).score));
  cols.forEach((c, r) => { if (m.kind[r * m.w + c] !== CLIFF) tracks[r * m.w + c]!++; });
  riders++;
  const u = `${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ''}`;
  const ts = Date.now() - (N - i) * 60_000;
  recent.push({ u, line: encodeLine(cols), iq, ts });
  lb.push({ rank: 0, u, iq, score, line: encodeLine(cols) });
  return { cols, iq, u, ts };
}
for (let i = 0; i < N; i++) simulateRider(i);

let myRun: RunResult | null = null;
const anon = q.get('anon') === '1';

function runFor(cols: number[]): RunResult {
  const tiers = tiersFor(tracks, riders);
  const mine = scoreLine(m, cols, tiers);
  const best = solve(m, f100For(tiers)).best!;
  const bestScore = Math.max(mine.score, scoreLine(m, best.cols, tiers).score);
  const iq = lineIQ(mine.score, bestScore);
  const before = riders;
  cols.forEach((c, r) => { if (m.kind[r * m.w + c] !== CLIFF) tracks[r * m.w + c]!++; });
  riders++;
  lb.push({ rank: 0, u: 'you', iq, score: mine.score, line: encodeLine(cols), me: true });
  const sorted = [...lb].sort((a, b) => b.iq - a.iq);
  return {
    u: 'you', line: encodeLine(cols), score: mine.score, iq, best: bestScore, bestLine: encodeLine(best.cols), freshCuts: mine.freshCuts,
    freshPct: mine.freshPct, carves: mine.carves, jumps: mine.jumps, riderNo: riders, ridersBefore: before,
    rowTiers: mine.cells.map((c) => (c.jump ? 'j' : String(c.tier))).join(''), ts: Date.now(),
    rank: sorted.findIndex((r) => r.iq === iq) + 1, riders, streak: 4, week: 3 * 80 + iq, weekRank: 3,
  };
}
if (q.get('ran') === '1') {
  const tiers = tiersFor(tracks, riders);
  const f = f100For(tiers).map((v) => Math.round(v * (0.6 + rng() * 0.8)));
  myRun = runFor(solve(m, f).best!.cols);
}

const meta = { dayId, attempt: m.attempt, dayNumber: 12, signName: "u/couloir_kid's Drop", name: m.name, condition: m.condition, postId: 't3_preview', createdAt: Date.now(), ...(closed ? { bestU: 'powderhound', bestIQ: 99 } : {}) };
(globalThis as Record<string, unknown>).__FT_POSTDATA__ = { dayId, attempt: m.attempt, dayNumber: 12, signName: meta.signName };

function init(): InitResponse {
  const top = myRun || closed ? [...lb].sort((a, b) => b.iq - a.iq).slice(0, 10) : [];
  const ranks = sharedRanks(top.map((r) => r.iq));
  const sorted = top.map((r, i) => ({ ...r, rank: ranks[i]! }));
  const res: InitResponse = {
    day: meta, isToday: !closed, tracks: [...tracks], riders, recent: recent.slice(-150).map((r) => (myRun || closed ? r : { u: r.u, line: r.line, ts: r.ts })),
    me: anon ? { loggedIn: false, stats: { streak: 0, bestStreak: 0, lastDayId: '', runs: 0, sumIQ: 0, perfects: 0, freshCutsTotal: 0, onboarded: false }, history: [] }
      : { loggedIn: true, username: 'you', stats: { streak: myRun ? 4 : 3, bestStreak: 6, lastDayId: addDays(today, -1), runs: 9, sumIQ: 700, perfects: 1, freshCutsTotal: 31, onboarded: q.get('onb') !== '1' },
        history: Array.from({ length: 14 }, (_, k) => ({ dayId: addDays(today, k - 13), iq: k === 13 ? (myRun ? myRun.iq : null) : k === 8 ? null : k === 10 ? 100 : k < 7 ? 66 + k : 74 + k })) },
    top: sorted, serverNow: Date.now(), nextDayAt: nextDayAt(Date.now()),
  };
  if (myRun) res.me.run = myRun;
  if (closed) res.todayPostId = 't3_today';
  if (m.condition === 'storm') res.nextStormAt = (Math.floor(Date.now() / 3_600_000) + 1) * 3_600_000;
  return res;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, initArg?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const path = new URL(url, location.href).pathname;
  await new Promise((r) => setTimeout(r, 180));
  if (path === '/api/init') return json(init());
  if (path === '/api/run') {
    if (myRun) return json({ error: 'exists', message: 'You already rode today.', run: myRun }, 409);
    const body = JSON.parse(String(initArg?.body ?? '{}')) as { cols: number[]; rewinds?: number };
    myRun = { ...runFor(body.cols), rewinds: body.rewinds };
    return json(myRun);
  }
  if (path === '/api/share') return json({ mode: 'user' });
  if (path === '/api/subscribe' || path === '/api/onboarded') return json({ ok: true });
  if (path === '/api/leaderboard') {
    if (url.includes('streaks')) return json({ rows: NAMES.slice(0, 6).map((u, i) => ({ rank: i + 1, u, streak: 9 - i })) });
    if (url.includes('week')) return json({ rows: NAMES.slice(0, 6).map((u, i) => ({ rank: i + 1, u, week: 640 - i * 55, ...(i === 2 ? { me: true } : {}) })) });
    return json({ rows: init().top });
  }
  if (path === '/api/archive') {
    return json({ days: [1, 2, 3, 4].map((k) => { const d = addDays(today, -k); const g = generateDay(d).mountain; return { dayId: d, dayNumber: 12 - k, name: g.name, condition: g.condition, riders: 80 + k * 13, postId: `t3_${k}`, bestU: NAMES[k] ?? 'yardsale', bestIQ: 94 + k, ...(k % 2 ? { myIQ: 70 + k * 5 } : {}) }; }) });
  }
  if (path.startsWith('/api/day/')) {
    const d = path.slice('/api/day/'.length);
    const g = generateDay(d).mountain;
    return json({ day: { ...meta, dayId: d, attempt: g.attempt, name: g.name, condition: g.condition, dayNumber: 9 }, tracks: [...tracks], riders, recent: recent.slice(-100) });
  }
  return realFetch(input, initArg);
};

if (q.get('live') === '1') {
  let i = N;
  setInterval(() => {
    const r = simulateRider(i++);
    window.dispatchEvent(new CustomEvent('ft-rt', { detail: { kind: 'run', u: r.u, line: encodeLine(r.cols), riders, ts: Date.now() } }));
  }, 2500);
}

if (view === 'inline') await import('../inline.tsx');
else await import('../game.tsx');
