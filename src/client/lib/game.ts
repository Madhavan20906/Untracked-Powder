import { context } from '@devvit/web/client';
import type { FtPostData, RecentLine } from '../../shared/api.ts';
import { decodeLine } from '../../shared/encoding.ts';
import { buildMountain } from '../../shared/generator.ts';
import { dayIdFor } from '../../shared/daily.ts';
import type { Mountain } from '../../shared/types.ts';
import type { Groove } from '../render/tracks.ts';

/** Reads the post's day from postData so the mountain draws before any API call. */
export function postDay(): FtPostData | null {
  const pd = (globalThis as { __FT_POSTDATA__?: FtPostData }).__FT_POSTDATA__ ?? context?.postData;
  if (!pd || typeof pd['dayId'] !== 'string' || typeof pd['attempt'] !== 'number') return null;
  return {
    dayId: pd['dayId'],
    attempt: pd['attempt'],
    dayNumber: typeof pd['dayNumber'] === 'number' ? pd['dayNumber'] : 1,
    signName: typeof pd['signName'] === 'string' ? pd['signName'] : 'Unclaimed',
  };
}

const cache = new Map<string, Mountain>();
export function mountainFor(dayId: string, attempt: number): Mountain {
  const key = `${dayId}:${attempt}`;
  let m = cache.get(key);
  if (!m) {
    m = buildMountain(dayId, attempt);
    cache.set(key, m);
  }
  return m;
}

/** Recent runs → grooves. On storm days older grooves fade with each hourly refill. */
export function groovesFrom(m: Mountain, recent: readonly RecentLine[], refillAt?: number): Groove[] {
  const out: Groove[] = [];
  for (const r of recent) {
    const cols = decodeLine(r.line, m.w, m.h);
    if (!cols) continue;
    let alpha = 1;
    if (m.condition === 'storm' && refillAt) {
      const refills = Math.max(0, Math.floor(refillAt / 3_600_000) - Math.floor(r.ts / 3_600_000));
      alpha = Math.pow(0.6, refills);
    }
    if (alpha < 0.08) continue;
    out.push({ cols, key: `${r.u}:${r.ts}`, alpha });
  }
  return out;
}

export const todayId = (): string => dayIdFor(Date.now());

export function initials(name: string | undefined): string {
  return (name ?? '?').replace(/^u\//, '').slice(0, 2).toUpperCase();
}

export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(mm).padStart(2, '0')}m` : `${mm}m ${String(s % 60).padStart(2, '0')}s`;
}

export const fmt = (n: number): string => n.toLocaleString('en-US');

export function haptic(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch { /* unsupported */ }
}

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function lsGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function lsSet(key: string, v: string): void {
  try { localStorage.setItem(key, v); } catch { /* private mode */ }
}

/** % of rideable cells nobody has touched today. */
export function freshPct(m: Mountain, tracks: readonly number[]): number {
  let open = 0, fresh = 0;
  for (let i = 0; i < m.kind.length; i++) {
    if ((m.depth[i] ?? 0) <= 0) continue;
    open++;
    if ((tracks[i] ?? 0) === 0) fresh++;
  }
  return open ? Math.round((100 * fresh) / open) : 100;
}

export function postUrl(postId: string): string {
  const sub = context?.subredditName;
  const id = postId.replace(/^t3_/, '');
  return sub ? `https://www.reddit.com/r/${sub}/comments/${id}/` : `https://www.reddit.com/comments/${id}/`;
}

/** "Since your run": how many rode after you and how many of your first tracks nobody has followed. */
export function sinceYou(m: Mountain, tracks: readonly number[], riders: number, run: { line: string; rowTiers: string; riderNo: number }) {
  const cols = decodeLine(run.line, m.w, m.h) ?? [];
  let firsts = 0, held = 0;
  cols.forEach((c, r) => {
    if (run.rowTiers[r] !== '0') return;
    firsts++;
    if ((tracks[r * m.w + c] ?? 0) <= 1) held++;
  });
  return { after: Math.max(0, riders - run.riderNo), firsts, held };
}
