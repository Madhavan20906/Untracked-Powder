import { context, realtime, redis, reddit } from '@devvit/web/server';
import type { DayMeta, FtPostData, RealtimeMsg, RunRecord } from '../../shared/api.ts';
import { channelFor } from '../../shared/api.ts';
import { addDays, CONDITION_LABEL, dayIdFor, dayLabel, daysBetween, STORM_KEEP } from '../../shared/daily.ts';
import type { Condition } from '../../shared/types.ts';
import { generateDay } from '../../shared/generator.ts';
import { getMeta, getRiders, K } from './store.ts';

const BG = { backgroundColor: '#0E1A2BFF', backgroundColorDark: '#0E1A2BFF' };

/** Idempotent: creates today's mountain post once, no matter how many times it's called. */
export async function ensureDay(dayId: string): Promise<DayMeta | null> {
  const existing = await getMeta(dayId);
  if (existing) return existing;
  const lockAt = Date.now();
  const got = await redis.hSetNX(K.day(dayId), 'lock', String(lockAt));
  if (!got) {
    // someone else is creating it; a stale lock (>2 min) means they crashed
    const lock = Number((await redis.hGet(K.day(dayId), 'lock')) ?? 0);
    if (lockAt - lock < 120_000) return null;
    await redis.hSet(K.day(dayId), { lock: String(lockAt) });
  }
  try {
    const { mountain } = generateDay(dayId);
    let epoch = await redis.get(K.epoch);
    if (!epoch) {
      epoch = dayId;
      await redis.set(K.epoch, epoch);
    }
    const dayNumber = Math.max(1, daysBetween(epoch, dayId) + 1);
    const yesterday = addDays(dayId, -1);
    const winner = await lineOfTheDay(yesterday);
    // Hall of Fame: yesterday's mountain keeps its best rider's name for good
    if (winner) await redis.hSet(K.day(yesterday), { bestU: winner.u, bestIQ: String(winner.iq) });
    const signName = winner ? `u/${winner.u}'s Drop` : 'Unclaimed';
    const postData: FtPostData = { dayId, attempt: mountain.attempt, dayNumber, signName };
    const title = `Untracked Powder #${dayNumber} · ${mountain.name} · ${CONDITION_LABEL[mountain.condition]}`;
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName,
      title,
      entry: 'default',
      postData,
      textFallback: { text: `${title}. Fresh snow, one run. Open this post in the Reddit app or on new Reddit to draw your line.` },
      styles: BG,
    });
    const meta: DayMeta = { ...postData, name: mountain.name, condition: mountain.condition, postId: post.id, createdAt: Date.now() };
    await redis.hSet(K.day(dayId), {
      dayId, attempt: String(meta.attempt), dayNumber: String(dayNumber), signName, name: meta.name,
      condition: meta.condition, postId: post.id, createdAt: String(meta.createdAt),
    });
    await redis.set(K.post(post.id), dayId);
    await redis.zAdd(K.days, { member: dayId, score: dayNumber });
    await redis.set(K.today, dayId);
    await setDayFlair(post.id, dayId, meta.condition);

    try {
      await post.sticky(1);
      const yMeta = await getMeta(yesterday);
      if (yMeta) await (await reddit.getPostById(yMeta.postId as `t3_${string}`)).unsticky();
    } catch (err) {
      console.error('[ft] sticky', err);
    }
    try {
      const report = await patrolReport(yesterday, signName, winner);
      if (report) await reddit.submitComment({ id: post.id, text: report });
    } catch (err) {
      console.error('[ft] patrol report', err);
    }
    try {
      const yMeta = await getMeta(yesterday);
      if (yMeta) await realtime.send<RealtimeMsg>(channelFor(yesterday), { kind: 'newday', dayId, postId: post.id });
    } catch { /* nobody listening is fine */ }
    return meta;
  } catch (err) {
    console.error('[ft] ensureDay', dayId, err);
    await redis.hDel(K.day(dayId), ['lock']);
    return null;
  }
}

async function lineOfTheDay(dayId: string): Promise<RunRecord | null> {
  const top = await redis.zRange(K.lb(dayId), 0, 0, { by: 'rank', reverse: true });
  const uid = top[0]?.member;
  if (!uid) return null;
  const raw = await redis.hGet(K.runs(dayId), uid);
  return raw ? (JSON.parse(raw) as RunRecord) : null;
}

async function patrolReport(yesterday: string, signName: string, winner: RunRecord | null): Promise<string | null> {
  const y = await getMeta(yesterday);
  if (!y) return null;
  const riders = await getRiders(yesterday);
  if (riders === 0) return `**Patrol report.** Nobody rode ${y.name} yesterday. The snow's still there in the archive.\n\nToday's mountain is fresh. First chair is open.`;
  const perfect = (await redis.zRange(K.lb(yesterday), 100e6, 101e6, { by: 'score' })).length;
  const out = [
    `**Patrol report: ${y.name} (#${y.dayNumber})**`,
    '',
    `${riders} rider${riders === 1 ? '' : 's'} · Line of the Day u/${winner?.u ?? '?'} (${winner?.iq ?? 0} IQ) · ${perfect} perfect line${perfect === 1 ? '' : 's'}`,
  ];
  if (winner) out.push('', `Today's main cliff is **${signName}**. Earn tomorrow's sign.`);
  return out.join('\n');
}

/** Storm days: hourly, every track count decays and the mountain partly refills. */
export async function stormTick(now: number): Promise<boolean> {
  const dayId = dayIdFor(now);
  const meta = await getMeta(dayId);
  if (!meta || meta.condition !== 'storm') return false;
  const raw = await redis.hGetAll(K.tracks(dayId));
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) next[k] = String(Math.floor(Number(v) * STORM_KEEP));
  if (Object.keys(next).length) await redis.hSet(K.tracks(dayId), next);
  await redis.set(K.refill(dayId), String(now));
  try {
    await realtime.send<RealtimeMsg>(channelFor(dayId), { kind: 'refill', ts: now });
  } catch { /* ignore */ }
  return true;
}

const FLAIR_BG: Record<Condition, string> = { bluebird: '#2F6FB0', storm: '#4A5568', big: '#7A3B2E' };

/** Post flair names the day ("Bluebird · Dusk", "Storm Day"); never blocks posting. Returns an error text or null. */
export async function setDayFlair(postId: string, dayId: string, condition: Condition): Promise<string | null> {
  try {
    await reddit.setPostFlair({ subredditName: context.subredditName, postId: postId as `t3_${string}`, text: dayLabel(dayId, condition), backgroundColor: FLAIR_BG[condition], textColor: 'light' });
    return null;
  } catch (err) {
    console.error('[ft] post flair', postId, err);
    return String(err).slice(0, 120);
  }
}
