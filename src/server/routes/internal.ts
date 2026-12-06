import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import { dayIdFor } from '../../shared/daily.ts';
import { ensureDay, stormTick } from '../core/days.ts';
import { healthCheck } from '../core/health.ts';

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

internal.post('/menu/health', async (c) => {
  try {
    const lines = await healthCheck(context.username ?? undefined);
    return c.json({ showToast: `Health check done (${lines.filter((l) => /NOT|NONE|ERROR/.test(l)).length} issues). Details are in the app logs.` });
  } catch (err) {
    console.error('[ft] health', err);
    return c.json({ showToast: 'Health check failed. Details are in the app logs.' });
  }
});
