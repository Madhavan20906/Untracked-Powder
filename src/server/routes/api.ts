import { Hono } from 'hono';
import type { Context as HonoContext } from 'hono';
import { context, realtime, redis, reddit, settings } from '@devvit/web/server';
import type {
  ArchiveDay, DayData, DayMeta, InitResponse, LbRow, RealtimeMsg, RecentLine, RunError, RunRecord, RunResult, StreakRow, UserStats, WeekRow,
} from '../../shared/api.ts';
import { channelFor, parseRewinds, shareCard, sharedRanks } from '../../shared/api.ts';
import { addDays, dayIdFor, nextDayAt, weekIdFor } from '../../shared/daily.ts';
import { encodeLine, parseCols } from '../../shared/encoding.ts';
import { buildMountain } from '../../shared/generator.ts';
import { f100For, isCompleteLine, lineIQ, rowTiersOf, scoreLine, tiersFor } from '../../shared/rules.ts';
import { rankFor } from '../../shared/progress.ts';
import { solve } from '../../shared/solver.ts';
import { CLIFF } from '../../shared/types.ts';
import { ensureDay } from '../core/days.ts';
import { avatarFor,
  emptyStats, getHistory, getMeta, getRecent, getRiders, getRun, getStats, getTracks, K, lbBandTop, lbScore, rateOk, RECENT_KEEP, recentMember, withRunLock,
} from '../core/store.ts';

export const api = new Hono();

/** Which day this post shows. Falls back to postData, then today. */
async function dayForRequest(): Promise<DayMeta | null> {
  const { postId, postData } = context;
  if (postId) {
    const dayId = await redis.get(K.post(postId));
    if (dayId) return getMeta(dayId);
  }
  const pd = postData?.['dayId'];
  if (typeof pd === 'string') {
    const m = await getMeta(pd);
    if (m) return m;
  }
  return ensureDay(dayIdFor(Date.now()));
}

/** Today's board unlocks after your run (scores are spoilers); past days are always open. */
/** Adds avatars to board rows that lack one (runs saved before the fallback, week and streak boards); cached per player. */
async function fillAvatars(rows: { u: string; a?: string }[]): Promise<void> {
  await Promise.all(rows.filter((r) => !r.a && r.u).map(async (r) => {
    const url = await avatarFor(r.u, undefined);
    if (url) r.a = url;
  }));
}

async function topRows(dayId: string, viewer: string | undefined, unlocked: boolean): Promise<LbRow[]> {
  if (!unlocked) return [];
  const ids = (await redis.zRange(K.lb(dayId), 0, 9, { by: 'rank', reverse: true })).map((r) => r.member);
  if (!ids.length) return [];
  const raws = await redis.hMGet(K.runs(dayId), ids);
  const rows = raws.flatMap((raw, i) => {
    if (!raw) return [];
    const r = JSON.parse(raw) as RunRecord;
    const row: LbRow = { rank: 0, u: r.u, iq: r.iq, score: r.score, line: r.line };
    if (r.a) row.a = r.a;
    if (ids[i] === viewer) row.me = true;
    return [row];
  });
  await fillAvatars(rows);
  const ranks = sharedRanks(rows.map((r) => r.iq));
  return rows.map((r, i) => ({ ...r, rank: ranks[i]! }));
}

/** Rank = 1 + riders with a strictly higher Line IQ (ties share a rank). */
// shortcut: counts by fetching the members above you (no zCount in Devvit redis); fine at subreddit scale, use a counter if a day passes ~10k riders
const lbRank = async (dayId: string, iq: number): Promise<number> =>
  (await redis.zRange(K.lb(dayId), lbBandTop(iq), 1e12, { by: 'score' })).length + 1;

/** Scores are hidden from the recent-grooves list until the viewer has ridden today. */
const forViewer = (recent: RecentLine[], unlocked: boolean): RecentLine[] => (unlocked ? recent : recent.map(({ iq: _iq, ...r }) => r));

async function withRank(dayId: string, userId: string, run: RunRecord, stats: UserStats): Promise<RunResult> {
  const wk = K.week(weekIdFor(dayId));
  const [rank, riders, week] = await Promise.all([lbRank(dayId, run.iq), getRiders(dayId), redis.zScore(wk, userId)]);
  // weekly totals are integers, so "strictly higher" starts at week + 1
  const weekRank = week === undefined ? 0 : (await redis.zRange(wk, week + 1, 1e12, { by: 'score' })).length + 1;
  return { ...run, rank, riders, streak: stats.streak, week: week ?? 0, weekRank };
}

api.get('/init', async (c) => {
  try {
    const day = await dayForRequest();
    if (!day) return c.json({ error: 'busy', message: 'The mountain is still being groomed. Try again in a moment.' }, 503);
    const now = Date.now();
    const today = dayIdFor(now);
    const userId = context.userId;
    const m = buildMountain(day.dayId, day.attempt);
    const isToday = day.dayId === today;
    const [tracks, riders, recent, stats, runRec, todayMeta, refill] = await Promise.all([
      getTracks(day.dayId, m.w * m.h),
      getRiders(day.dayId),
      getRecent(day.dayId, 150),
      userId ? getStats(userId) : Promise.resolve(emptyStats()),
      userId ? getRun(day.dayId, userId) : Promise.resolve(null),
      isToday ? Promise.resolve(day) : getMeta(today),
      redis.get(K.refill(day.dayId)),
    ]);
    const unlocked = Boolean(runRec) || !isToday;
    const me: InitResponse['me'] = { loggedIn: Boolean(userId), stats, history: userId ? await getHistory(userId, today) : [] };
    if (context.username) me.username = context.username;
    const myAvatar = context.username ? await avatarFor(context.username, context.snoovatar) : undefined;
    if (myAvatar) me.snoovatar = myAvatar;
    if (userId && runRec) me.run = await withRank(day.dayId, userId, runRec, stats);
    const res: InitResponse = {
      day, isToday, tracks, riders, recent: forViewer(recent, unlocked), me,
      top: await topRows(day.dayId, userId, unlocked),
      serverNow: now,
      nextDayAt: nextDayAt(now),
    };
    if (todayMeta && !isToday) res.todayPostId = todayMeta.postId;
    if (day.condition === 'storm' && isToday) res.nextStormAt = Math.min(res.nextDayAt, (Math.floor(now / 3_600_000) + 1) * 3_600_000);
    if (refill) res.lastRefillAt = Number(refill);
    return c.json(res);
  } catch (err) {
    console.error('[ft] init', err);
    return c.json({ error: 'busy', message: 'Lift is on wind hold. Try again in a moment.' }, 500);
  }
});

const fail = (c: HonoContext, status: 400 | 401 | 409 | 410 | 429 | 500, e: RunError) => c.json(e, status);

api.post('/run', async (c) => {
  const userId = context.userId;
  const username = context.username;
  if (!userId || !username) return fail(c, 401, { error: 'login', message: 'Log in to ride.' });
  try {
    const day = await dayForRequest();
    if (!day) return fail(c, 500, { error: 'busy', message: 'Try again in a moment.' });
    const now = Date.now();
    if (day.dayId !== dayIdFor(now)) return fail(c, 410, { error: 'closed', message: 'This mountain is closed. Fresh snow is on today’s post.' });
    const body: unknown = await c.req.json().catch(() => null);
    const m = buildMountain(day.dayId, day.attempt);
    const cols = parseCols((body as { cols?: unknown } | null)?.cols, m.w, m.h);
    if (!cols || !isCompleteLine(m, cols)) return fail(c, 400, { error: 'illegal', message: 'That line doesn’t go.' });

    const existing = await getRun(day.dayId, userId);
    if (existing) {
      return fail(c, 409, { error: 'exists', message: 'You already rode today.', run: await withRank(day.dayId, userId, existing, await getStats(userId)) });
    }
    const rewinds = parseRewinds((body as { rewinds?: unknown } | null)?.rewinds);
    const avatar = await avatarFor(username, context.snoovatar);
    // Snapshot, score, claim and leave tracks under one lock: simultaneous drops are scored in order
    // null: you already had a run (claim lost), or the lock stayed busy
    const record = await withRunLock(day.dayId, async () => {
      const at = Date.now();
      const [tracks, ridersBefore] = await Promise.all([getTracks(day.dayId, m.w * m.h), getRiders(day.dayId)]);
      const tiers = tiersFor(tracks, ridersBefore);
      const mine = scoreLine(m, cols, tiers);
      const bestCols = solve(m, f100For(tiers)).best?.cols ?? cols;
      const best = Math.max(mine.score, scoreLine(m, bestCols, tiers).score);
      const iq = lineIQ(mine.score, best);
      const record: RunRecord = {
        u: username, line: encodeLine(cols), score: mine.score, iq, best, bestLine: encodeLine(bestCols),
        freshCuts: mine.freshCuts, freshPct: mine.freshPct, carves: mine.carves, jumps: mine.jumps,
        riderNo: 0, ridersBefore, rowTiers: rowTiersOf(mine.cells), ts: at,
      };
      if (rewinds !== undefined) record.rewinds = rewinds;
      if (avatar) record.a = avatar;

      // One scored run per user per day: the atomic claim
      if (!(await redis.hSetNX(K.runs(day.dayId), userId, JSON.stringify(record)))) return null;
      record.riderNo = await redis.incrBy(K.riders(day.dayId), 1);
      await Promise.all([
        ...cols.flatMap((col, r) => (m.kind[r * m.w + col] === CLIFF ? [] : [redis.hIncrBy(K.tracks(day.dayId), String(r * m.w + col), 1)])),
        redis.hSet(K.runs(day.dayId), { [userId]: JSON.stringify(record) }),
        redis.zAdd(K.lb(day.dayId), { member: userId, score: lbScore(iq, at) }),
        redis.zAdd(K.recent(day.dayId), { member: recentMember({ ts: at, iq, line: record.line, u: username }), score: at }),
      ]);
      await redis.zRemRangeByRank(K.recent(day.dayId), 0, -RECENT_KEEP - 1);
      return record;
    });
    if (!record) {
      const again = await getRun(day.dayId, userId);
      if (!again) return fail(c, 500, { error: 'busy', message: 'Lift line is busy. Your line is kept here. Try again.' });
      return fail(c, 409, { error: 'exists', message: 'You already rode today.', run: await withRank(day.dayId, userId, again, await getStats(userId)) });
    }
    const iq = record.iq;

    const stats = await bumpStats(userId, day.dayId, record);
    await redis.zAdd(K.streaks, { member: userId, score: stats.streak });
    await redis.hSet(K.hist(userId), { [day.dayId]: String(iq) });
    await redis.zIncrBy(K.week(weekIdFor(day.dayId)), userId, iq);
    await redis.hSet(K.user(userId), { name: username });
    try {
      await realtime.send<RealtimeMsg>(channelFor(day.dayId), { kind: 'run', u: username, line: record.line, riders: record.riderNo, ts: record.ts });
    } catch (err) {
      console.error('[ft] realtime', err);
    }
    await setFlair(username, stats);
    return c.json(await withRank(day.dayId, userId, record, stats));
  } catch (err) {
    console.error('[ft] run', err);
    return fail(c, 500, { error: 'busy', message: 'Radio static. Your line is kept here. Try again.' });
  }
});

async function bumpStats(userId: string, dayId: string, r: RunRecord): Promise<UserStats> {
  const s = await getStats(userId);
  const streak = s.lastDayId === addDays(dayId, -1) ? s.streak + 1 : s.lastDayId === dayId ? s.streak : 1;
  const next: UserStats = {
    ...s,
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
    lastDayId: dayId,
    runs: s.runs + 1,
    sumIQ: s.sumIQ + r.iq,
    perfects: s.perfects + (r.iq >= 100 ? 1 : 0),
    freshCutsTotal: s.freshCutsTotal + r.freshCuts,
  };
  await redis.hSet(K.user(userId), {
    streak: String(next.streak), bestStreak: String(next.bestStreak), lastDayId: dayId, runs: String(next.runs),
    sumIQ: String(next.sumIQ), perfects: String(next.perfects), freshCutsTotal: String(next.freshCutsTotal),
  });
  return next;
}

/** Never blocks gameplay: flair failures are logged and ignored. */
async function setFlair(username: string, s: UserStats): Promise<void> {
  try {
    if ((await settings.get<boolean>('streakFlair')) === false) return;
    // flair = your patrol rank, plus the streak while it's alive
    const rank = rankFor(s).rank.name;
    const text = s.streak >= 2 ? `❄ ${rank} · ${s.streak}-day streak` : `❄ ${rank}`;
    await reddit.setUserFlair({ subredditName: context.subredditName, username, text, backgroundColor: '#1C2E4A', textColor: 'light' });
  } catch (err) {
    console.error('[ft] flair', err);
  }
}

api.post('/share', async (c) => {
  const userId = context.userId, username = context.username;
  if (!userId || !username) return c.json({ error: 'login' }, 401);
  const day = await dayForRequest();
  if (!day) return c.json({ error: 'busy' }, 500);
  const run = await getRun(day.dayId, userId);
  if (!run) return c.json({ error: 'norun' }, 400);
  if (run.shared) return c.json({ mode: run.shared, already: true });
  if (!(await rateOk(userId, 'share', 10))) return c.json({ error: 'slow' }, 429);
  const card = shareCard(day.dayNumber, day.name, username, run);
  let mode: 'user' | 'app' = 'user';
  try {
    await reddit.submitComment({ id: day.postId as `t3_${string}`, text: card, runAs: 'USER' });
  } catch (err) {
    console.error('[ft] share as user failed, falling back to app', err);
    mode = 'app';
    try {
      await reddit.submitComment({ id: day.postId as `t3_${string}`, text: card });
    } catch (err2) {
      console.error('[ft] share as app failed', err2);
      return c.json({ error: 'busy' }, 500);
    }
  }
  run.shared = mode;
  await redis.hSet(K.runs(day.dayId), { [userId]: JSON.stringify(run) });
  return c.json({ mode });
});

api.post('/subscribe', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ ok: false }, 401);
  if (!(await rateOk(userId, 'sub', 30))) return c.json({ ok: false }, 429);
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json({ ok: true });
  } catch (err) {
    console.error('[ft] subscribe', err);
    return c.json({ ok: false }, 500);
  }
});

api.post('/onboarded', async (c) => {
  if (context.userId) await redis.hSet(K.user(context.userId), { onboarded: '1' });
  return c.json({ ok: true });
});

api.get('/leaderboard', async (c) => {
  const userId = context.userId;
  if (c.req.query('kind') === 'streaks') {
    // broken streaks stay in the set until the rider rides again, so scan past them
    const top = await redis.zRange(K.streaks, 0, 99, { by: 'rank', reverse: true });
    const rows: StreakRow[] = [];
    for (const t of top) {
      if (rows.length === 10 || t.score < 2) break;
      const [name, last] = await redis.hMGet(K.user(t.member), ['name', 'lastDayId']);
      const today = dayIdFor(Date.now());
      if (last !== today && last !== addDays(today, -1)) continue; // broken streak
      const row: StreakRow = { rank: 0, u: name ?? '', streak: t.score };
      if (t.member === userId) row.me = true;
      rows.push(row);
    }
    await fillAvatars(rows);
    const ranks = sharedRanks(rows.map((r) => r.streak));
    return c.json({ rows: rows.map((r, i) => ({ ...r, rank: ranks[i]! })) });
  }
  if (c.req.query('kind') === 'week') {
    const top = await redis.zRange(K.week(weekIdFor(dayIdFor(Date.now()))), 0, 9, { by: 'rank', reverse: true });
    const names = top.length ? await Promise.all(top.map((t) => redis.hGet(K.user(t.member), 'name'))) : [];
    const ranks = sharedRanks(top.map((t) => t.score));
    const rows: WeekRow[] = top.map((t, i) => ({ rank: ranks[i]!, u: names[i] ?? '', week: t.score, ...(t.member === userId ? { me: true } : {}) }));
    await fillAvatars(rows);
    return c.json({ rows });
  }
  const day = await dayForRequest();
  if (!day) return c.json({ rows: [] });
  const isToday = day.dayId === dayIdFor(Date.now());
  const rode = userId ? Boolean(await getRun(day.dayId, userId)) : false;
  return c.json({ rows: await topRows(day.dayId, userId, rode || !isToday) });
});

api.get('/archive', async (c) => {
  const ids = (await redis.zRange(K.days, 0, 29, { by: 'rank', reverse: true })).map((r) => r.member);
  const userId = context.userId;
  const out: ArchiveDay[] = [];
  for (const dayId of ids) {
    const meta = await getMeta(dayId);
    if (!meta) continue;
    const row: ArchiveDay = {
      dayId, dayNumber: meta.dayNumber, name: meta.name, condition: meta.condition, riders: await getRiders(dayId), postId: meta.postId,
    };
    if (meta.bestU) {
      row.bestU = meta.bestU;
      row.bestIQ = meta.bestIQ ?? 0;
    }
    if (userId) {
      const run = await getRun(dayId, userId);
      if (run) row.myIQ = run.iq;
    }
    out.push(row);
  }
  return c.json({ days: out });
});

api.get('/day/:dayId', async (c) => {
  const dayId = c.req.param('dayId');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayId)) return c.json({ error: 'bad' }, 400);
  const day = await getMeta(dayId);
  if (!day) return c.json({ error: 'missing' }, 404);
  const m = buildMountain(dayId, day.attempt);
  const userId = context.userId;
  const unlocked = dayId !== dayIdFor(Date.now()) || Boolean(userId && (await getRun(dayId, userId)));
  const res: DayData = { day, tracks: await getTracks(dayId, m.w * m.h), riders: await getRiders(dayId), recent: forViewer(await getRecent(dayId, 150), unlocked) };
  return c.json(res);
});
