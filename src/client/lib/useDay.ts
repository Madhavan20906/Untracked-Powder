import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { connectRealtime, disconnectRealtime } from '@devvit/web/client';
import type { FtPostData, InitResponse, RealtimeMsg, RecentLine } from '../../shared/api.ts';
import { channelFor } from '../../shared/api.ts';
import { decodeLine } from '../../shared/encoding.ts';
import { tiersFor } from '../../shared/rules.ts';
import { CLIFF } from '../../shared/types.ts';
import type { Mountain, Tier } from '../../shared/types.ts';
import { api } from './api.ts';
import { groovesFrom, mountainFor } from './game.ts';
import type { Groove } from '../render/tracks.ts';

export type Animate = (cols: number[], key: string, done: () => void) => void;

export type DayState = {
  init: InitResponse | null;
  m: Mountain | null;
  tiers: Tier[];
  grooves: Groove[];
  error: string | null;
  ticker: { u: string; ts: number } | null;
  newDay: { postId: string } | null;
  reload: () => Promise<InitResponse | null>;
  patch: (fn: (i: InitResponse) => InitResponse) => void;
};

/** Today's (or this post's) mountain: initial load, live riders via realtime, 30s polling fallback. */
export function useDay(pd: FtPostData | null, animate: RefObject<Animate | null>): DayState {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentLine[]>([]);
  const [ticker, setTicker] = useState<DayState['ticker']>(null);
  const [newDay, setNewDay] = useState<{ postId: string } | null>(null);
  const connected = useRef(false);
  const lastTicker = useRef(0);

  const dayId = init?.day.dayId ?? pd?.dayId ?? null;
  const m = useMemo(() => {
    if (init) return mountainFor(init.day.dayId, init.day.attempt);
    return pd ? mountainFor(pd.dayId, pd.attempt) : null;
  }, [init, pd]);

  const reload = useCallback(async () => {
    try {
      const res = await api.init();
      setInit(res);
      setRecent(res.recent);
      setError(null);
      return res;
    } catch {
      setError('Lift is on wind hold. Retry in a moment.');
      return null;
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on mount; state is set when the request resolves, not synchronously
  useEffect(() => { void reload(); }, [reload]);

  const onMessage = useCallback((msg: RealtimeMsg) => {
    if (msg.kind === 'refill') { void reload(); return; }
    if (msg.kind === 'newday') { setNewDay({ postId: msg.postId }); return; }
    setInit((cur) => {
      if (!cur) return cur;
      const mm = mountainFor(cur.day.dayId, cur.day.attempt);
      const cols = decodeLine(msg.line, mm.w, mm.h);
      if (!cols || cur.recent.some((r) => r.ts === msg.ts && r.u === msg.u)) return cur;
      const tracks = [...cur.tracks];
      cols.forEach((c, r) => { if (mm.kind[r * mm.w + c] !== CLIFF) tracks[r * mm.w + c] = (tracks[r * mm.w + c] ?? 0) + 1; });
      const line: RecentLine = { u: msg.u, line: msg.line, ts: msg.ts };
      const commit = () => setRecent((rs) => (rs.some((x) => x.ts === line.ts && x.u === line.u) ? rs : [...rs, line].slice(-150)));
      if (animate.current) animate.current(cols, `${msg.u}:${msg.ts}`, commit);
      else commit();
      if (Date.now() - lastTicker.current > 2000) {
        lastTicker.current = Date.now();
        setTicker({ u: msg.u, ts: msg.ts });
      }
      return { ...cur, tracks, riders: Math.max(cur.riders, msg.riders), recent: [...cur.recent, line] };
    });
  }, [animate, reload]);

  // realtime
  useEffect(() => {
    if (!dayId) return;
    const channel = channelFor(dayId);
    try {
      connectRealtime<RealtimeMsg>({
        channel,
        onConnect: () => { connected.current = true; },
        onDisconnect: () => { connected.current = false; },
        onMessage,
      });
    } catch { /* not inside Reddit: polling covers it */ }
    const local = (e: Event) => onMessage((e as CustomEvent<RealtimeMsg>).detail);
    window.addEventListener('ft-rt', local);
    return () => {
      window.removeEventListener('ft-rt', local);
      try { disconnectRealtime(channel); } catch { /* ignore */ }
    };
  }, [dayId, onMessage]);

  // polling fallback while visible and realtime is down
  useEffect(() => {
    const id = setInterval(() => {
      if (!connected.current && !document.hidden) void reload();
    }, 30_000);
    return () => clearInterval(id);
  }, [reload]);

  const tiers = useMemo(() => (init && m ? tiersFor(init.tracks, init.riders) : m ? new Array<Tier>(m.w * m.h).fill(0) : []), [init, m]);
  const grooves = useMemo(() => (m ? groovesFrom(m, recent, init?.lastRefillAt) : []), [m, recent, init?.lastRefillAt]);
  const patch = useCallback((fn: (i: InitResponse) => InitResponse) => setInit((cur) => (cur ? fn(cur) : cur)), []);

  return { init, m, tiers, grooves, error, ticker, newDay, reload, patch };
}
