import { context, redis, reddit } from '@devvit/web/server';
import type { RunRecord } from '../../shared/api.ts';
import { addDays, dayIdFor } from '../../shared/daily.ts';
import { setDayFlair } from './days.ts';
import { avatarFor, getMeta, K } from './store.ts';

/**
 * Checks the Reddit-native features (post, pin, post flair, patrol report, user flair, avatars, share comments).
 * Gameplay data is only read; it sets today's post flair if missing and refreshes the caller's avatar cache.
 * Every line goes to the server log (`devvit logs`), so it can be verified without screenshots.
 */
export async function healthCheck(username: string | undefined): Promise<string[]> {
  const out: string[] = [];
  const say = (line: string) => { out.push(line); console.log(`[ft] health: ${line}`); };
  const attempt = async <T>(what: string, fn: () => Promise<T>): Promise<T | undefined> => {
    try { return await fn(); } catch (err) { say(`${what}: ERROR ${String(err).slice(0, 120)}`); return undefined; }
  };

  const today = dayIdFor(Date.now());
  const meta = await getMeta(today);
  if (!meta) { say(`today ${today}: no post yet`); return out; }
  // posts made before post flair existed get it here (idempotent)
  const flairErr = await setDayFlair(meta.postId, today, meta.condition);
  const post = await attempt('today post', () => reddit.getPostById(meta.postId as `t3_${string}`));
  if (post) say(`today post: "${post.title}" · ${post.stickied ? 'pinned OK' : 'NOT pinned'} · post flair: ${post.flair?.text ? `"${post.flair.text}" OK` : `NONE${flairErr ? ` (${flairErr})` : ''}`}`);

  const comments = (await attempt('comments', () => reddit.getComments({ postId: meta.postId as `t3_${string}`, limit: 100, pageSize: 100 }).all())) ?? [];
  const yMeta = await getMeta(addDays(today, -1));
  const report = comments.some((c) => c.body.includes('Patrol report'));
  say(`patrol report on today's post: ${report ? 'found OK' : yMeta ? 'NOT FOUND' : 'none expected (no yesterday post)'}`);

  const runs = Object.values(await redis.hGetAll(K.runs(today))).map((s) => JSON.parse(s) as RunRecord);
  const shared = runs.filter((r) => r.shared);
  const shareComments = comments.filter((c) => c.body.includes(' rode Untracked')).length;
  say(`runs today: ${runs.length} · with avatar saved: ${runs.filter((r) => r.a).length} · shared: ${shared.length} (${shared.map((r) => `${r.u} as ${r.shared}`).join(', ') || 'none'}) · share comments on post: ${shareComments}`);

  const names = [...new Set([...runs.map((r) => r.u), ...(username ? [username] : [])])].slice(0, 50);
  if (names.length) {
    const sub = await attempt('subreddit', () => reddit.getSubredditByName(context.subredditName));
    const flair = sub ? await attempt('flair', () => sub.getUserFlair({ usernames: names })) : undefined;
    if (flair) {
      const byUser = new Map(flair.users.map((f) => [f.user?.toLowerCase(), f.flairText ?? '']));
      const withFlair = names.filter((n) => byUser.get(n.toLowerCase()));
      say(`flair: ${withFlair.length}/${names.length} riders have flair${username ? ` · yours: ${byUser.get(username.toLowerCase()) ? `"${byUser.get(username.toLowerCase())}" OK` : 'NONE'}` : ''}`);
    }
  }

  if (username) {
    await redis.del(K.avatar(username)); // ask Reddit afresh
    const url = await attempt('snoovatar', () => avatarFor(username, context.snoovatar));
    say(`your snoovatar: ${url ? 'found OK' : 'Reddit returned none (initials are shown instead)'} · context field ${context.snoovatar ? 'set' : 'empty'}`);
  }
  return out;
}
