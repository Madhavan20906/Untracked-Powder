import { context, redis, reddit } from '@devvit/web/server';
import { getDevvitConfig } from '@devvit/shared-types/server/get-devvit-config.js';
import { UsersDefinition, type Users } from '@devvit/protos/types/devvit/plugin/redditapi/users/users_svc.js';
import type { DayMeta, RecentLine, RunRecord, UserStats } from '../../shared/api.ts';
import { EMPTY_STATS } from '../../shared/api.ts';
import type { DayIQ } from '../../shared/api.ts';
import { addDays, dayIdFor, dayStartMs } from '../../shared/daily.ts';
import type { Condition } from '../../shared/types.ts';

export const K = {
  epoch: 'ft:epoch',
  today: 'ft:today',
  days: 'ft:days',
  streaks: 'ft:streaks',
  day: (d: string) => `ft:day:${d}`,
  tracks: (d: string) => `ft:day:${d}:tracks`,
  riders: (d: string) => `ft:day:${d}:riders`,
  runs: (d: string) => `ft:day:${d}:runs`,
  lb: (d: string) => `ft:day:${d}:lb`,
  recent: (d: string) => `ft:day:${d}:recent`,
  refill: (d: string) => `ft:day:${d}:refill`,
  runLock: (d: string) => `ft:day:${d}:runlock`,
  avatar: (u: string) => `ft:avatar:${u.toLowerCase()}`,
  post: (p: string) => `ft:post:${p}`,
  user: (u: string) => `ft:user:${u}`,
  hist: (u: string) => `ft:user:${u}:hist`,
  week: (w: string) => `ft:week:${w}`,
  rate: (u: string, a: string) => `ft:rl:${u}:${a}`,
};

export const RECENT_KEEP = 300;

export function parseMeta(raw: Record<string, string>): DayMeta | null {
  if (!raw['postId'] || !raw['dayId']) return null;
  return {
    dayId: raw['dayId'],
    attempt: Number(raw['attempt'] ?? 0),
    dayNumber: Number(raw['dayNumber'] ?? 1),
    signName: raw['signName'] ?? '',
    name: raw['name'] ?? '',
    condition: (raw['condition'] ?? 'bluebird') as Condition,
    postId: raw['postId'],
    createdAt: Number(raw['createdAt'] ?? 0),
    ...(raw['bestU'] ? { bestU: raw['bestU'], bestIQ: Number(raw['bestIQ'] ?? 0) } : {}),
  };
}

export async function getMeta(dayId: string): Promise<DayMeta | null> {
  return parseMeta(await redis.hGetAll(K.day(dayId)));
}

export async function getTracks(dayId: string, cells: number): Promise<number[]> {
  const raw = await redis.hGetAll(K.tracks(dayId));
  const out = new Array<number>(cells).fill(0);
  for (const [k, v] of Object.entries(raw)) {
    const i = Number(k);
    if (i >= 0 && i < cells) out[i] = Math.max(0, Number(v) || 0);
  }
  return out;
}

export async function getRiders(dayId: string): Promise<number> {
  return Number((await redis.get(K.riders(dayId))) ?? 0);
}

export async function getRun(dayId: string, userId: string): Promise<RunRecord | null> {
  const raw = await redis.hGet(K.runs(dayId), userId);
  return raw ? (JSON.parse(raw) as RunRecord) : null;
}

export async function getStats(userId: string): Promise<UserStats> {
  const raw = await redis.hGetAll(K.user(userId));
  const today = dayIdFor(Date.now());
  const last = raw['lastDayId'] ?? '';
  // a streak only counts while it's alive: ridden today or yesterday
  const alive = last === today || last === addDays(today, -1);
  return {
    streak: alive ? Number(raw['streak'] ?? 0) : 0,
    bestStreak: Number(raw['bestStreak'] ?? 0),
    lastDayId: raw['lastDayId'] ?? '',
    runs: Number(raw['runs'] ?? 0),
    sumIQ: Number(raw['sumIQ'] ?? 0),
    perfects: Number(raw['perfects'] ?? 0),
    freshCutsTotal: Number(raw['freshCutsTotal'] ?? 0),
    onboarded: raw['onboarded'] === '1',
  } satisfies UserStats;
}

/** The 14 days ending today, oldest first (7 for the chain, 14 for the skill trend). */
export async function getHistory(userId: string, today: string): Promise<DayIQ[]> {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const vals = await redis.hMGet(K.hist(userId), days);
  return days.map((dayId, i) => ({ dayId, iq: vals[i] ? Number(vals[i]) : null }));
}

export const emptyStats = (): UserStats => ({ ...EMPTY_STATS });

/** Recent members are "ts|iq|line|username" (username last: it's the only free-form part). */
export const recentMember = (r: RecentLine): string => `${r.ts}|${r.iq}|${r.line}|${r.u}`;

export function parseRecent(member: string): RecentLine | null {
  const [ts, iq, line, ...u] = member.split('|');
  if (!ts || !line) return null;
  return { ts: Number(ts), iq: Number(iq), line, u: u.join('|') };
}

export async function getRecent(dayId: string, n: number): Promise<RecentLine[]> {
  const rows = await redis.zRange(K.recent(dayId), 0, n - 1, { by: 'rank', reverse: true });
  return rows.map((r) => parseRecent(r.member)).filter((r): r is RecentLine => r !== null).reverse();
}

/**
 * Daily board key: Line IQ alone decides rank (ties share it; raw score depends on when you rode).
 * The rest orders a tie earliest-first (Line of the Day = first rider to reach the top IQ): tenths of a second left
 * in the UTC day, an integer ≤ 864000, so it stays exact next to iq·1e6 (a tiny ts fraction was lost to float rounding).
 * Each IQ owns the band [iq·1e6, (iq+1)·1e6), which also holds entries written before this change.
 */
export const lbScore = (iq: number, ts: number): number => iq * 1e6 + Math.ceil((dayStartMs(dayIdFor(ts)) + 86_400_000 - ts) / 100);
export const lbBandTop = (iq: number): number => (iq + 1) * 1e6;

/**
 * Scores one day's runs one at a time, so every run meets the tracks of every run before it.
 * Returns null if the lock stays busy (~3 s); the expiry frees it if a holder crashes.
 */
export async function withRunLock<T>(dayId: string, fn: () => Promise<T>): Promise<T | null> {
  const key = K.runLock(dayId);
  for (let tries = 0; tries < 40; tries++) {
    if (await redis.set(key, '1', { nx: true, expiration: new Date(Date.now() + 10_000) })) {
      try { return await fn(); } finally { await redis.del(key); }
    }
    await new Promise((r) => setTimeout(r, 75));
  }
  return null;
}

/** Returns true if the action is allowed (at most once per `seconds`). */
export async function rateOk(userId: string, action: string, seconds: number): Promise<boolean> {
  const res = await redis.set(K.rate(userId, action), '1', { nx: true, expiration: new Date(Date.now() + seconds * 1000) });
  return Boolean(res);
}

/**
 * The player's snoovatar URL. context.snoovatar is experimental and often empty, so fall back to
 * reddit.getSnoovatarUrl; found URLs are cached 30 days, "none" for 6 hours so a new avatar shows up the same day.
 */
export async function avatarFor(username: string, fromContext: string | undefined): Promise<string | undefined> {
  const key = K.avatar(username);
  if (fromContext) {
    await redis.set(key, fromContext, { expiration: new Date(Date.now() + 30 * 86_400_000) });
    return fromContext;
  }
  const cached = await redis.get(key);
  if (cached) return cached === 'none' ? undefined : cached;
  const { url, source } = await lookupAvatar(username);
  await redis.set(key, url ?? 'none', { expiration: new Date(Date.now() + (url ? 30 * 86_400_000 : 6 * 3_600_000)) });
  console.log(`[ft] snoovatar for ${username}: ${source}`);
  return url;
}

/**
 * getSnoovatarUrl comes back empty for some accounts that have an avatar, so fall back to the profile's
 * snoovatarImg / iconImg. Both calls are guarded: if Devvit renames its internals we only lose the avatar.
 */
export async function lookupAvatar(username: string): Promise<{ url?: string; source: string }> {
  try {
    const url = await reddit.getSnoovatarUrl(username);
    if (url) return { url, source: 'snoovatar' };
  } catch { /* try the profile next */ }
  try {
    // shortcut: @devvit/web has no public field for the profile picture; switch to it if one is added.
    const about = await getDevvitConfig().use<Users>(UsersDefinition).UserAbout({ username }, context.metadata);
    const raw = about.data?.snoovatarImg || about.data?.iconImg;
    if (raw) return { url: raw.replace(/&amp;/g, '&'), source: about.data?.snoovatarImg ? 'profile snoovatar' : 'profile icon' };
  } catch (err) {
    return { source: `none (profile lookup failed: ${String(err).slice(0, 80)})` };
  }
  return { source: 'none' };
}
