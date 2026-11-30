import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { dayIdFor } from '../../shared/daily.ts';
import { decodeLine } from '../../shared/encoding.ts';
import { buildMountain } from '../../shared/generator.ts';
import { CLIFF } from '../../shared/types.ts';
import { ensureDay, stormTick } from '../core/days.ts';
import { getMeta, getRun, K } from '../core/store.ts';

/** Playtest-only tools. Flip to false before submission. */
export const DEV_MODE = true;

export const internal = new Hono();

// Scheduler: always 200 so the scheduler doesn't back off; errors are logged.
internal.post('/scheduler/new-day', async (c) => {
  try {
    const meta = await ensureDay(dayIdFor(Date.now()));
    return c.json({ status: 'ok', postId: meta?.postId ?? null });
  } catch (err) {
    console.error('[ft] new-day', err);
    return c.json({ status: 'ok' });
  }
});

internal.post('/scheduler/storm-tick', async (c) => {
  try {
    const now = Date.now();
    // also a safety net: if 00:00 creation failed, the hourly tick retries it
    await ensureDay(dayIdFor(now));
    // skip the midnight tick: the mountain was just created
    if (new Date(now).getUTCHours() !== 0) await stormTick(now);
  } catch (err) {
    console.error('[ft] storm-tick', err);
  }
  return c.json({ status: 'ok' });
});

internal.post('/triggers/install', async (c) => {
  try {
    await ensureDay(dayIdFor(Date.now()));
  } catch (err) {
    console.error('[ft] install', err);
  }
  return c.json({ status: 'success' });
});

internal.post('/menu/post-today', async (c) => {
  const meta = await ensureDay(dayIdFor(Date.now()));
  if (!meta) return c.json({ showToast: 'Still grooming. Try again in a minute.' });
  return c.json({ navigateTo: `https://www.reddit.com/r/${context.subredditName}/comments/${meta.postId.replace('t3_', '')}` });
});

internal.post('/menu/dev-reset', async (c) => {
  if (!DEV_MODE) return c.json({ showToast: 'Disabled.' });
  const userId = context.userId;
  const postId = context.postId;
  if (!userId || !postId) return c.json({ showToast: 'Open this on a First Tracks post.' });
  const dayId = await redis.get(K.post(postId));
  const meta = dayId ? await getMeta(dayId) : null;
  const run = dayId ? await getRun(dayId, userId) : null;
  if (!dayId || !meta || !run) return c.json({ showToast: 'No run to reset.' });
  const m = buildMountain(dayId, meta.attempt);
  const cols = decodeLine(run.line, m.w, m.h) ?? [];
  // take your tracks back off the snow so the mountain stays honest
  await Promise.all(cols.flatMap((col, r) => (m.kind[r * m.w + col] === CLIFF ? [] : [redis.hIncrBy(K.tracks(dayId), String(r * m.w + col), -1)])));
  await redis.incrBy(K.riders(dayId), -1);
  await redis.hDel(K.runs(dayId), [userId]);
  await redis.zRem(K.lb(dayId), [userId]);
  const recent = await redis.zRange(K.recent(dayId), run.ts, run.ts, { by: 'score' });
  if (recent.length) await redis.zRem(K.recent(dayId), recent.map((r) => r.member));
  const st = await redis.hGetAll(K.user(userId));
  await redis.hSet(K.user(userId), {
    runs: String(Math.max(0, Number(st['runs'] ?? 1) - 1)),
    lastDayId: st['lastDayId'] === dayId ? '' : (st['lastDayId'] ?? ''),
    streak: String(Math.max(0, Number(st['streak'] ?? 1) - 1)),
  });
  return c.json({ showToast: 'Run reset. Reload the post.' });
});
