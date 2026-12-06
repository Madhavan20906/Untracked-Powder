// Drives the real Hono API routes against an in-memory Redis, to check ranking and pre-ride score visibility end to end.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Z = Map<string, number>;
const h = vi.hoisted(() => {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const sent: unknown[] = [];
  const ctx: Record<string, unknown> = {};
  return { strings, hashes, zsets, sent, ctx };
});

vi.mock('@devvit/web/server', () => {
  const hash = (k: string) => { let m = h.hashes.get(k); if (!m) { m = new Map(); h.hashes.set(k, m); } return m; };
  const zset = (k: string): Z => { let m = h.zsets.get(k); if (!m) { m = new Map(); h.zsets.set(k, m); } return m; };
  const sorted = (k: string) => [...zset(k)].map(([member, score]) => ({ member, score }))
    .sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1));
  const redis = {
    get: async (k: string) => h.strings.get(k),
    set: async (k: string, v: string, o?: { nx?: boolean }) => { if (o?.nx && h.strings.has(k)) return null; h.strings.set(k, v); return 'OK'; },
    del: async (...ks: string[]) => { ks.forEach((k) => h.strings.delete(k)); },
    incrBy: async (k: string, n: number) => { const v = Number(h.strings.get(k) ?? 0) + n; h.strings.set(k, String(v)); return v; },
    hGet: async (k: string, f: string) => hash(k).get(f),
    hGetAll: async (k: string) => Object.fromEntries(hash(k)),
    hMGet: async (k: string, fs: string[]) => fs.map((f) => hash(k).get(f) ?? null),
    hSet: async (k: string, o: Record<string, string>) => { for (const [f, v] of Object.entries(o)) hash(k).set(f, v); return 1; },
    hSetNX: async (k: string, f: string, v: string) => { if (hash(k).has(f)) return 0; hash(k).set(f, v); return 1; },
    hIncrBy: async (k: string, f: string, n: number) => { const v = Number(hash(k).get(f) ?? 0) + n; hash(k).set(f, String(v)); return v; },
    hDel: async (k: string, fs: string[]) => { fs.forEach((f) => hash(k).delete(f)); return fs.length; },
    zAdd: async (k: string, ...ms: { member: string; score: number }[]) => { ms.forEach((m) => zset(k).set(m.member, m.score)); return ms.length; },
    zIncrBy: async (k: string, member: string, n: number) => { const v = (zset(k).get(member) ?? 0) + n; zset(k).set(member, v); return v; },
    zScore: async (k: string, member: string) => zset(k).get(member),
    zCard: async (k: string) => zset(k).size,
    zRank: async (k: string, member: string) => { const i = sorted(k).findIndex((x) => x.member === member); return i < 0 ? undefined : i; },
    zRemRangeByRank: async () => 0,
    zRange: async (k: string, start: number, stop: number, o?: { by?: string; reverse?: boolean }) => {
      if (o?.by === 'score') return sorted(k).filter((x) => x.score >= start && x.score <= stop);
      const all = o?.reverse ? sorted(k).reverse() : sorted(k);
      return all.slice(start, stop < 0 ? all.length + stop + 1 : stop + 1);
    },
  };
  return {
    redis,
    context: h.ctx,
    realtime: { send: async (_ch: string, msg: unknown) => { h.sent.push(msg); } },
    reddit: {
      setUserFlair: async () => undefined, submitComment: async () => undefined, setPostFlair: async () => undefined,
      getPostById: async () => ({ title: 'Untracked Powder #1 · Test', stickied: true, flair: { text: 'Bluebird · Dusk' } }),
      getComments: () => ({ all: async () => [{ body: '**Patrol report: X (#0)**' }, { body: '**u/alice** rode Untracked Powder #1 · X' }] }),
      getSubredditByName: async () => ({ getUserFlair: async () => ({ users: [{ user: 'alice', flairText: '❄ Rookie' }] }) }),
      getSnoovatarUrl: async (u: string) => (u === 'alice' ? 'https://i.redd.it/alice.png' : undefined),
    },
    settings: { get: async () => false },
  };
});

// profile lookup (Devvit internal client): carol has only a profile icon, Reddit-escaped
vi.mock('@devvit/shared-types/server/get-devvit-config.js', () => ({
  getDevvitConfig: () => ({ use: () => ({ UserAbout: async ({ username }: { username: string }) => ({ data: username === 'carol' ? { iconImg: 'https://styles.redditmedia.com/c.png?a=1&amp;b=2' } : {} }) }) }),
}));

const { api } = await import('../src/server/routes/api.ts');
const { K, lbScore } = await import('../src/server/core/store.ts');
const { dayIdFor, weekIdFor } = await import('../src/shared/daily.ts');
const { generateDay } = await import('../src/shared/generator.ts');
const { solve } = await import('../src/shared/solver.ts');
const { encodeLine } = await import('../src/shared/encoding.ts');

const today = dayIdFor(Date.now());
const { mountain: m } = generateDay(today);
const fresh = new Array(m.w * m.h).fill(100);
const best = solve(m, fresh).best!.cols;
// a legal line that is not the best one: best line from a different gate
const other = (() => {
  for (let c = 0; c < m.w; c++) { const s = solve(m, fresh, [c]).best; if (s && encodeLine(s.cols) !== encodeLine(best)) return s.cols; }
  throw new Error('no second line');
})();

const as = (userId: string | undefined, username?: string) => { h.ctx['userId'] = userId; h.ctx['username'] = username; };
const get = async (path: string) => (await api.request(path)).json() as Promise<Record<string, unknown>>;
const ride = async (cols: number[]) => api.request('/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cols, rewinds: 0 }) });

beforeEach(async () => {
  let clock = Date.parse(`${today}T10:00:00Z`);
  vi.spyOn(Date, 'now').mockImplementation(() => (clock += 1000)); // each call one second later: riders drop in order
  h.strings.clear(); h.hashes.clear(); h.zsets.clear(); h.sent.length = 0;
  Object.assign(h.ctx, { postId: 't3_today', postData: { dayId: today }, subredditName: 'test', snoovatar: undefined });
  h.hashes.set(K.day(today), new Map(Object.entries({
    dayId: today, attempt: String(m.attempt), dayNumber: '1', signName: 'Unclaimed', name: m.name, condition: m.condition, postId: 't3_today', createdAt: '0',
  })));
  h.strings.set(K.post('t3_today'), today);
});

describe('API: Line IQ ranking and pre-ride visibility', () => {
  it('equal Line IQ shares a rank on the run result, daily board and weekly board; points never decide', async () => {
    as('t2_a', 'alice');
    const a = await (await ride(best)).json() as { iq: number; rank: number; score: number; weekRank: number };
    expect(a.iq).toBe(100);
    expect(a.rank).toBe(1);
    // bob rides the line that is best for the snow he finds: also IQ 100, fewer points
    as('t2_b', 'bob');
    const tracks = await get('/init').then((r) => r['tracks'] as number[]);
    const riders = 1;
    const { tiersFor, f100For } = await import('../src/shared/rules.ts');
    const bobBest = solve(m, f100For(tiersFor(tracks, riders))).best!.cols;
    const b = await (await ride(bobBest)).json() as { iq: number; rank: number; score: number; weekRank: number };
    expect(b.iq).toBe(100);
    expect(b.score).toBeLessThan(a.score);
    expect(b.rank).toBe(1);
    expect(b.weekRank).toBe(1);
    // carol rides a worse line
    as('t2_c', 'carol');
    const c = await (await ride(other)).json() as { iq: number; rank: number };
    expect(c.iq).toBeLessThan(100);
    expect(c.rank).toBe(3);

    const board = await get('/leaderboard?kind=today').then((r) => r['rows'] as { u: string; rank: number; iq: number }[]);
    expect(board.map((r) => [r.u, r.rank])).toEqual([['alice', 1], ['bob', 1], ['carol', 3]]);
    const week = await get('/leaderboard?kind=week').then((r) => r['rows'] as { u: string; rank: number; week: number }[]);
    expect(week.slice(0, 2).map((r) => r.rank)).toEqual([1, 1]);
    expect(week[2]!.rank).toBe(3);
    expect(h.zsets.get(K.week(weekIdFor(today)))?.get('t2_a')).toBe(100);
  });

  it('streak board shares ranks for equal streaks and drops 1-day streaks', async () => {
    const day = (u: string, name: string, streak: number) => {
      h.hashes.set(K.user(u), new Map(Object.entries({ name, lastDayId: today })));
      h.zsets.set(K.streaks, new Map([...(h.zsets.get(K.streaks) ?? new Map()), [u, streak]]));
    };
    day('t2_a', 'alice', 5); day('t2_b', 'bob', 5); day('t2_c', 'carol', 3); day('t2_d', 'dan', 1);
    as(undefined);
    const rows = await get('/leaderboard?kind=streaks').then((r) => r['rows'] as { u: string; rank: number }[]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3]);
    expect(rows.some((r) => r.u === 'dan')).toBe(false);
  });

  it('before you ride today, no response pairs a path with a score; after riding everything unlocks', async () => {
    as('t2_a', 'alice');
    await ride(best);
    expect(h.sent.at(-1)).toMatchObject({ kind: 'run', u: 'alice' });
    expect(h.sent.at(-1)).not.toHaveProperty('iq');

    as('t2_z', 'zed'); // has not ridden
    const init = await get('/init');
    const recent = init['recent'] as Record<string, unknown>[];
    expect(recent.length).toBe(1);
    expect(recent[0]).toHaveProperty('line');
    expect(recent[0]).not.toHaveProperty('iq');
    expect(init['top']).toEqual([]);
    expect(await get('/leaderboard?kind=today').then((r) => r['rows'])).toEqual([]);
    const dayData = await get(`/day/${today}`);
    expect((dayData['recent'] as Record<string, unknown>[])[0]).not.toHaveProperty('iq');

    as(undefined); // logged out: same lock
    expect((await get('/init'))['top']).toEqual([]);

    as('t2_z', 'zed');
    await ride(other);
    const after = await get('/init');
    expect((after['recent'] as Record<string, unknown>[])[0]).toHaveProperty('iq');
    const top = after['top'] as Record<string, unknown>[];
    expect(top.length).toBe(2);
    expect(top[0]).toHaveProperty('line');
  });

  it('ranks entries written before the IQ-only change correctly (old key: iq·1e6 + score·10 + time)', async () => {
    h.zsets.set(K.lb(today), new Map([['t2_old', 97 * 1e6 + 900 * 10 + 0.8]]));
    h.hashes.set(K.runs(today), new Map([['t2_old', JSON.stringify({ u: 'old', iq: 97, score: 900, line: encodeLine(other) })]]));
    expect(lbScore(97, Date.now())).toBeLessThan(98e6);
    expect(lbScore(97, Date.now())).toBeGreaterThan(97e6);
    as('t2_a', 'alice');
    const a = await (await ride(best)).json() as { iq: number; rank: number };
    expect(a.rank).toBe(1);
    const board = await get('/leaderboard?kind=today').then((r) => r['rows'] as { u: string; rank: number }[]);
    expect(board.map((r) => [r.u, r.rank])).toEqual([['alice', 1], ['old', 2]]);
  });

  it('tie order keeps sub-second precision across the whole day', () => {
    const d = Date.parse(`${today}T00:00:00Z`);
    for (const t of [d, d + 12 * 3_600_000, d + 86_398_000]) {
      expect(lbScore(100, t)).toBeGreaterThan(lbScore(100, t + 1000));
      expect(lbScore(100, t + 1000)).toBeGreaterThan(lbScore(99, t));
      expect(lbScore(100, t)).toBeLessThan(101e6);
    }
  });

  it('simultaneous drops are scored one after another: the second rider meets the first rider’s tracks', async () => {
    const at = (userId: string, username: string) => {
      // each request reads its own user from context at the start, before any await
      as(userId, username);
      return ride(best);
    };
    const [r1, r2] = await Promise.all([at('t2_a', 'alice'), at('t2_b', 'bob')]);
    const runs = [await r1.json(), await r2.json()] as { u: string; iq: number; ridersBefore: number; riderNo: number }[];
    runs.sort((x, y) => x.riderNo - y.riderNo);
    expect(runs.map((r) => r.ridersBefore)).toEqual([0, 1]);
    expect(runs.map((r) => r.riderNo)).toEqual([1, 2]);
    expect(runs[0]!.iq).toBe(100);
    expect(runs[1]!.iq).toBeLessThan(100);
    expect(h.strings.has(K.runLock(today))).toBe(false); // lock released
  });

  it('health check reports post, pin, post flair, patrol report, user flair, avatars and shares without changing runs', async () => {
    as('t2_a', 'alice');
    await ride(best);
    const before = JSON.stringify([...h.hashes.get(K.runs(today))!]);
    const { healthCheck } = await import('../src/server/core/health.ts');
    const lines = await healthCheck('alice');
    expect(lines.join(' | ')).toMatch(/pinned OK · post flair: "Bluebird · Dusk" OK/);
    expect(lines.join(' | ')).toMatch(/patrol report on today's post: found OK/);
    expect(lines.join(' | ')).toMatch(/runs today: 1 · with avatar saved: 1 .*share comments on post: 1/);
    expect(lines.join(' | ')).toMatch(/flair: 1\/1 riders have flair · yours: "❄ Rookie" OK/);
    expect(lines.join(' | ')).toMatch(/your snoovatar: found OK · context field empty/);
    expect(JSON.stringify([...h.hashes.get(K.runs(today))!])).toBe(before);
  });

  it('saves the snoovatar from reddit.getSnoovatarUrl when the context field is empty, and caches "none"', async () => {
    as('t2_a', 'alice');
    await ride(best);
    expect(JSON.parse(h.hashes.get(K.runs(today))!.get('t2_a')!).a).toBe('https://i.redd.it/alice.png');
    as('t2_b', 'bob');
    await ride(other);
    expect(JSON.parse(h.hashes.get(K.runs(today))!.get('t2_b')!).a).toBeUndefined();
    expect(h.strings.get(K.avatar('bob'))).toBe('none');
    as('t2_c', 'carol');
    await (await get('/init'));
    expect(h.strings.get(K.avatar('carol'))).toBe('https://styles.redditmedia.com/c.png?a=1&b=2');
    // bob's run has no avatar; once his avatar is cached the board shows it
    h.strings.set(K.avatar('bob'), 'https://i.redd.it/bob.png');
    as('t2_a', 'alice');
    const rows = await get('/leaderboard?kind=today').then((r) => r['rows'] as { u: string; a?: string }[]);
    expect(rows.find((r) => r.u === 'bob')?.a).toBe('https://i.redd.it/bob.png');
    const week = await get('/leaderboard?kind=week').then((r) => r['rows'] as { u: string; a?: string }[]);
    expect(week.find((r) => r.u === 'alice')?.a).toBe('https://i.redd.it/alice.png');
    expect(week.find((r) => r.u === 'bob')?.a).toBe('https://i.redd.it/bob.png');
  });
});
