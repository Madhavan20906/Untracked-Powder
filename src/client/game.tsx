import './styles/fonts.ts';
import './styles/tokens.css';
import './styles/app.css';
import { StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { canRunAsUser, context, navigateTo, showLoginPrompt } from '@devvit/web/client';
import type { ArchiveDay, DayMeta, LbRow, RecentLine, RunError, RunResult } from '../shared/api.ts';
import { rewindText } from '../shared/api.ts';
import { addDays, CONDITION_LABEL, conditionFor, dayDate, dayLabel } from '../shared/daily.ts';
import { decodeLine } from '../shared/encoding.ts';
import { f100For, iqLabel, lineIQ, rowTiersOf, scoreLine, tiersFor, trackedCount } from '../shared/rules.ts';
import { iqTrend, needText, rankFor } from '../shared/progress.ts';
import { solve } from '../shared/solver.ts';
import type { Tier } from '../shared/types.ts';
import { api, runError } from './lib/api.ts';
import * as audio from './lib/audio.ts';
import {
  countdown, fmt, freshPct, sinceYou, groovesFrom, haptic, initials, lsGet, lsSet, mountainFor, postDay, postUrl, prefersReducedMotion, todayId,
} from './lib/game.ts';
import { gates, nearCliff, nearestGate, popStep, stateOf, tryStep, undosToEscape } from './lib/planner.ts';
import { useDay } from './lib/useDay.ts';
import { useNow } from './lib/useNow.ts';
import type { Animate } from './lib/useDay.ts';
import type { Stage } from './render/stage.ts';
import { MountainCanvas } from './ui/MountainCanvas.tsx';
import { CountUp, Icon, WeekChain } from './ui/bits.tsx';
import { Intro } from './ui/Intro.tsx';
import { Tutorial } from './ui/Tutorial.tsx';
import { ArchiveSheet, HelpSheet, LeaderboardSheet } from './ui/Sheets.tsx';

type Practice = { day: DayMeta; tracks: number[]; riders: number; recent: RecentLine[] };
type ResultView = {
  practice: boolean;
  rewinds?: number | undefined;
  line: number[];
  bestLine: number[];
  iq: number;
  score: number;
  /** best score possible on the snow as it was at drop time (Line IQ = score / best) */
  best: number;
  freshPct: number;
  freshCuts: number;
  ridersBefore: number;
  rank: number;
  riders: number;
  streak: number;
  week: number;
  weekRank: number;
  riderNo: number;
  encoded: string;
  rowTiers: string;
  shared?: 'user' | 'app' | undefined;
};
type SheetKind = 'lb' | 'archive' | 'help' | null;

const deadEndText = (n: number): string => (n <= 0 ? 'Dead end.' : `Dead end. Undo ${n} step${n === 1 ? '' : 's'} to find a way down.`);

const HINTS = {
  gate: 'Drag from a gate down to the lodge.',
  tracked: 'Tracked snow scores less. Every rider leaves tracks.',
  cliff: 'Go straight 2 cells to jump.',
  carve: 'S-turns build a carve combo.',
} as const;

/** Height of whichever bottom panel is mounted; a callback ref follows the panel as it swaps (plan ↔ result). */
function useHeight(): [(el: HTMLElement | null) => void, number] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    // ResizeObserver reports the first size on observe, before paint
    const ro = new ResizeObserver(() => setH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, h];
}

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.innerWidth >= 900);
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= 900);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return wide;
}

function fromRun(r: RunResult, w: number, h: number): ResultView {
  return {
    practice: false,
    line: decodeLine(r.line, w, h) ?? [],
    bestLine: decodeLine(r.bestLine, w, h) ?? [],
    iq: r.iq, score: r.score, best: r.best, freshPct: r.freshPct, freshCuts: r.freshCuts, ridersBefore: r.ridersBefore,
    rank: r.rank, riders: r.riders, streak: r.streak, shared: r.shared,
    week: r.week, weekRank: r.weekRank, riderNo: r.riderNo, encoded: r.line, rowTiers: r.rowTiers, rewinds: r.rewinds,
  };
}

function Game() {
  const pd = postDay();
  const stage = useRef<Stage | null>(null);
  const animate = useRef<Animate | null>(null);
  const day = useDay(pd, animate);
  const { init } = day;
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const wide = useWide();
  const now = useNow(1000);

  const [practice, setPractice] = useState<Practice | null>(null);
  const [cols, setColsState] = useState<number[]>([]);
  const colsRef = useRef<number[]>([]);
  const [cursorPick, setCursor] = useState<number | null>(null);
  const [phase, setPhase] = useState<'plan' | 'ride' | 'result'>('plan');
  const [result, setResult] = useState<ResultView | null>(null);
  const [rideErr, setRideErr] = useState<RunError | null>(null);
  const [rideScore, setRideScore] = useState(0);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [ghost, setGhost] = useState(false);
  const [highlight, setHighlight] = useState<{ u: string; cols: number[] } | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [rankUp, setRankUp] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  // the result card can be pulled down to see the mountain and your line; it reopens for each new result
  const [minFor, setMinFor] = useState<ResultView | null>(null);
  const gripY = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [rollover, setRollover] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const seen = useRef<Set<string>>(new Set((lsGet('ft:hints') ?? '').split(',').filter(Boolean)));
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFlash = useRef(0);
  const decided = useRef(false);

  // the mountain in play: today's, or a past one in practice
  const m = practice ? mountainFor(practice.day.dayId, practice.day.attempt) : day.m;
  const meta: DayMeta | null = practice?.day ?? init?.day ?? null;
  const tiers: Tier[] = useMemo(() => (practice ? tiersFor(practice.tracks, practice.riders) : day.tiers), [practice, day.tiers]);
  const grooves = useMemo(() => (practice && m ? groovesFrom(m, practice.recent) : day.grooves), [practice, m, day.grooves]);
  const isPractice = Boolean(practice);
  // the gate the planner points at: the player's pick, else the gate nearest the middle
  const cursor = cursorPick ?? (m ? nearestGate(m, Math.floor(m.w / 2)) : null);

  const setCols = useCallback((next: number[]) => {
    colsRef.current = next;
    setColsState(next);
  }, []);

  // Rewinds: moves erased while drawing (undo, clear, drag back, re-picking a gate). Shown, never ranked.
  const rewindsRef = useRef(0);
  const [rewinds, setRewinds] = useState(0);
  const rewindTo = useCallback((next: number[]) => {
    const gone = Math.max(0, colsRef.current.length - 1) - Math.max(0, next.length - 1);
    if (gone > 0) { rewindsRef.current += gone; setRewinds(rewindsRef.current); }
    setCols(next);
  }, [setCols]);
  const freshLine = useCallback(() => {
    rewindsRef.current = 0;
    setRewinds(0);
    setCols([]);
  }, [setCols]);

  const say = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const hintOnce = useCallback((id: keyof typeof HINTS) => {
    if (seen.current.has(id)) return;
    seen.current.add(id);
    lsSet('ft:hints', [...seen.current].join(','));
    setHint(HINTS[id]);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 3800);
  }, []);

  // first load: decide what to show
  useEffect(() => {
    if (!init || !day.m || decided.current) return;
    decided.current = true;
    const mm = day.m;
    if (!init.isToday) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- runs once, when the async /init arrives: picks the opening screen
      setPractice({ day: init.day, tracks: init.tracks, riders: init.riders, recent: init.recent });
    } else if (init.me.run) {
      setResult(fromRun(init.me.run, mm.w, mm.h));
      setPhase('result');
    }
    const g = gates(mm);
    setCursor(nearestGate(mm, Math.floor(mm.w / 2)) ?? g[0] ?? 0);
    if (init.isToday && !init.me.run && !init.me.stats.onboarded && !lsGet('ft:onb')) {
      setOnboarding(true);
      if (lsGet('ft:intro')) hintOnce('gate');
      else setTutorial(true); // first visit: the full tutorial, in place of the one-card intro
    }
    // "How to play" on the feed card asks for the tutorial before the first run
    if (lsGet('ft:tut-req')) {
      lsSet('ft:tut-req', '');
      setIntro(false);
      setTutorial(true);
    }
  }, [init, day.m, hintOnce]);

  // keep the stage in sync
  useEffect(() => {
    const s = stage.current;
    if (!s) return;
    s.line = phase === 'result' && result ? result.line : cols;
    s.planning = phase === 'plan' && sheet === null && !intro && !tutorial;
    s.cursorCol = cursor;
    s.ghost = phase === 'result' && ghost && result ? result.bestLine : null;
    s.highlight = highlight?.cols ?? null;
    s.demo = onboarding && cols.length === 0 && phase === 'plan';
  });

  // day rollover while open
  useEffect(() => {
    if (!init?.isToday || isPractice) return;
    const id = setInterval(() => {
      if (Date.now() < init.nextDayAt + 20_000) return;
      void day.reload().then((r) => { if (r && !r.isToday && r.todayPostId) setRollover(r.todayPostId); });
    }, 20_000);
    return () => clearInterval(id);
  }, [init, isPractice, day]);
  const rolloverPost = rollover ?? day.newDay?.postId ?? null;

  const proj = useMemo(() => (m ? scoreLine(m, cols, tiers) : null), [m, cols, tiers]);
  const rs = stateOf(cols);

  // ── planning input
  const added = useCallback((prev: number[], next: number[]) => {
    if (!m) return;
    const sc = scoreLine(m, next, tiers);
    for (let r = prev.length; r < next.length; r++) {
      const cell = sc.cells[r];
      if (!cell || cell.jump) continue;
      // no points shown while planning: there is no live score to probe
      if (cell.tier > 0) hintOnce('tracked');
      if (cell.chain >= 1) {
        hintOnce('carve');
        audio.swish(next[r]! - next[r - 1]!, 0.6);
      }
    }
    if (next.length < m.h && nearCliff(m, next)) hintOnce('cliff');
    if (onboarding && next.length > 0) setHint((h) => (h === HINTS.gate ? null : h));
  }, [m, tiers, hintOnce, onboarding]);

  const step = useCallback((dc: number): boolean => {
    if (!m) return false;
    const cur = colsRef.current;
    if (cur.length === 0) {
      const c = cursor ?? nearestGate(m, Math.floor(m.w / 2));
      if (c === null) return false;
      setCols([c]);
      added([], [c]);
      return true;
    }
    if (cur.length >= m.h) return false;
    const res = tryStep(m, cur, dc);
    if (res.fail) {
      stage.current?.flashCell(cur.length, cur[cur.length - 1]! + dc);
      if (performance.now() - lastFlash.current > 250) {
        lastFlash.current = performance.now();
        haptic(10);
        audio.tick();
      }
      return false;
    }
    setCols(res.cols);
    added(cur, res.cols);
    return true;
  }, [m, cursor, setCols, added]);

  const undo = useCallback(() => {
    if (!m) return;
    const cur = colsRef.current;
    rewindTo(cur.length <= 1 ? [] : popStep(m, cur));
  }, [m, rewindTo]);

  const dragging = useRef(false);
  const cellFromEvent = (e: PointerEvent) => {
    const s = stage.current;
    if (!s) return null;
    const rect = s.canvas.getBoundingClientRect();
    return { p: s.cellAt(e.clientX - rect.left, e.clientY - rect.top), x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const extendTo = useCallback((p: { c: number; r: number }) => {
    if (!m) return;
    let cur = colsRef.current;
    if (!cur.length) return;
    const tr = Math.floor(p.r);
    const prev = cur;
    while (cur.length - 1 < tr && cur.length < m.h) {
      const last = cur[cur.length - 1]!;
      const want = Math.max(-1, Math.min(1, Math.round(p.c) - last));
      const res = tryStep(m, cur, want);
      if (res.fail) {
        if (performance.now() - lastFlash.current > 250) {
          lastFlash.current = performance.now();
          stage.current?.flashCell(cur.length, last + want);
          haptic(10);
          audio.tick();
        }
        break;
      }
      cur = res.cols;
    }
    while (cur.length > 1 && tr >= 0 && tr < cur.length - 1) cur = popStep(m, cur);
    if (cur !== prev) {
      rewindTo(cur);
      if (cur.length > prev.length) added(prev, cur);
    }
  }, [m, rewindTo, added]);

  const onPointerDown = (e: PointerEvent) => {
    if (phase !== 'plan' || !m || sheet) return;
    const hit = cellFromEvent(e);
    if (!hit?.p) return;
    const { p } = hit;
    const sign = stage.current?.sign;
    if (sign && hit.x >= sign.x && hit.x <= sign.x + sign.w && hit.y >= sign.y && hit.y <= sign.y + sign.h) {
      say(sign.text === 'Unclaimed' ? 'Unclaimed. Today’s best line names tomorrow’s cliff.' : `${sign.text}: named for yesterday’s Line of the Day.`);
      return;
    }
    const cur = colsRef.current;
    const r = Math.floor(p.r), c = Math.round(p.c);
    if (p.r < 1.1 && p.r > -1.6) {
      const g = nearestGate(m, Math.max(0, Math.min(m.w - 1, c)));
      if (g !== null && Math.abs(g - p.c) < 0.9 && (cur.length === 0 || cur[0] !== g || cur.length === 1)) {
        rewindTo([g]);
        setCursor(g);
        added([], [g]);
        dragging.current = true;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        return;
      }
    }
    if (cur.length && r >= 0 && r < cur.length && Math.abs(c - cur[r]!) <= 1) {
      let next = cur.slice(0, r + 1);
      while (next.length > 1 && m.kind[(next.length - 1) * m.w + next[next.length - 1]!] === 4) next = next.slice(0, -1);
      rewindTo(next);
      dragging.current = true;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      extendTo(p);
      return;
    }
    if (cur.length && r >= cur.length - 1 && r <= cur.length + 1) {
      dragging.current = true;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      extendTo(p);
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging.current) return;
    const hit = cellFromEvent(e);
    if (hit?.p) extendTo(hit.p);
  };
  const onPointerUp = () => { dragging.current = false; };

  // ── drop in
  const drop = useCallback(async () => {
    if (!m || !meta || colsRef.current.length !== m.h || phase !== 'plan') return;
    if (!isPractice && init && !init.me.loggedIn) { showLoginPrompt(); return; }
    const line = colsRef.current;
    const rw = rewindsRef.current;
    const mine = scoreLine(m, line, tiers);
    const bestCols = solve(m, f100For(tiers)).best?.cols ?? line;
    const best = Math.max(mine.score, scoreLine(m, bestCols, tiers).score);
    const localIQ = lineIQ(mine.score, best);
    setPhase('ride');
    setRideErr(null);
    setRideScore(0);
    setHint(null);
    setHighlight(null);
    audio.startWind();
    // the server call runs under the ride; the cinematic covers latency
    const server: Promise<{ ok: RunResult } | { err: RunError }> | null = isPractice
      ? null
      : api.run(line, rw).then((ok) => ({ ok })).catch((e: unknown) => ({ err: runError(e) ?? { error: 'busy', message: 'Radio static. Your line is kept here. Try again.' } }));
    let avatar: HTMLImageElement | null = null;
    if (init?.me.snoovatar) {
      avatar = new Image();
      avatar.src = init.me.snoovatar;
    }
    await stage.current?.startRide(line, {
      cells: mine.cells,
      avatar,
      initials: initials(init?.me.username),
      celebrate: localIQ >= 90,
      onEvent: (ev) => {
        if (ev.kind === 'cell') setRideScore((s) => s + Math.round(ev.cell.units / 100));
        else if (ev.kind === 'carve') audio.swish(ev.chain % 2 ? 1 : -1, 1);
        else if (ev.kind === 'land') { audio.thump(); haptic(25); }
        else if (ev.kind === 'finish' && localIQ >= 75) audio.chime();
      },
    });
    audio.stopWind();
    stage.current?.endRide();
    lsSet('ft:onb', '1');
    setOnboarding(false);
    if (!server) {
      setResult({
        practice: true, rewinds: rw, line, bestLine: bestCols, iq: localIQ, score: mine.score, best, freshPct: mine.freshPct, freshCuts: mine.freshCuts,
        ridersBefore: practice?.riders ?? 0, rank: 0, riders: practice?.riders ?? 0, streak: 0,
        week: 0, weekRank: 0, riderNo: 0, encoded: '', rowTiers: rowTiersOf(mine.cells),
      });
      setPhase('result');
      return;
    }
    const res = await server;
    if ('ok' in res) {
      void api.onboarded().catch(() => undefined);
      setResult(fromRun(res.ok, m.w, m.h));
      const before = init?.me.stats;
      if (before) {
        const after = { runs: before.runs + 1, freshCutsTotal: before.freshCutsTotal + res.ok.freshCuts, perfects: before.perfects + (res.ok.iq >= 100 ? 1 : 0) };
        const was = rankFor(before), now = rankFor(after);
        setRankUp(now.index > was.index ? now.rank.name : null);
      }
      day.patch((i) => ({
        ...i,
        me: {
          ...i.me,
          run: res.ok,
          stats: {
            ...i.me.stats, streak: res.ok.streak, onboarded: true, runs: i.me.stats.runs + 1,
            freshCutsTotal: i.me.stats.freshCutsTotal + res.ok.freshCuts, perfects: i.me.stats.perfects + (res.ok.iq >= 100 ? 1 : 0),
          },
          history: i.me.history.map((d) => (d.dayId === i.day.dayId ? { ...d, iq: res.ok.iq } : d)),
        },
      }));
      setPhase('result');
    } else if (res.err.error === 'exists' && res.err.run) {
      setResult(fromRun(res.err.run, m.w, m.h));
      setPhase('result');
      say('You already rode today. Here’s your line.');
    } else {
      setRideErr(res.err);
    }
  }, [m, meta, phase, isPractice, init, tiers, practice, day, say]);

  const backToPlan = useCallback(() => {
    stage.current?.endRide();
    setRideErr(null);
    setPhase('plan');
  }, []);

  // ── keyboard play
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (sheet || intro || tutorial) return;
      if (phase === 'ride' && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) { stage.current?.skipRide(); e.preventDefault(); return; }
      if (phase !== 'plan' || !m) return;
      const cur = colsRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (cur.length === 0) {
          const g = gates(m);
          const i = g.indexOf(cursor ?? -1);
          setCursor(g[Math.max(0, Math.min(g.length - 1, (i < 0 ? 0 : i) + dir))] ?? cursor);
        } else step(dir);
      } else if (e.key === 'ArrowDown') { e.preventDefault(); step(0); }
      else if (e.key === 'Backspace') { e.preventDefault(); undo(); }
      else if (e.key === 'Enter' && cur.length === m.h) { e.preventDefault(); void drop(); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [phase, m, sheet, intro, tutorial, cursor, step, undo, drop]);

  // ── result actions
  /** Asks for the player's consent to act as them (Devvit shows the prompt); never throws. */
  const consent = (e: MouseEvent): Promise<boolean> => {
    try {
      return canRunAsUser(e).catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  };
  const share = async (e: MouseEvent) => {
    if (!result || result.practice || busy) return;
    setBusy(true);
    try {
      // without consent the server falls back to posting the card from the app, with the player's name
      await consent(e);
      const r = await api.share();
      if (r.mode) {
        setResult({ ...result, shared: r.mode });
        say(r.already ? 'Already in the comments.' : r.mode === 'user' ? 'Posted to comments.' : 'Posted to comments by the patrol, with your name on it.');
      } else say('Couldn’t post right now. Try again in a moment.');
    } catch {
      say('Couldn’t post right now. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };
  const subscribe = async (e: MouseEvent) => {
    await consent(e);
    try {
      const r = await api.subscribe();
      if (r.ok) {
        setSubscribed(true);
        say('You’re on the patrol. See you on tomorrow’s snow.');
        return;
      }
    } catch { /* falls through to Reddit's own Join button */ }
    // subscribing as the user needs an approved app; the subreddit's native Join always works
    const sub = context?.subredditName;
    if (sub) navigateTo(`https://www.reddit.com/r/${sub}/`);
    setSubscribed(true);
  };
  const pickRider = (row: LbRow) => {
    if (!m || !row.line) return;
    const c = decodeLine(row.line, m.w, m.h);
    if (c) setHighlight({ u: row.u, cols: c });
    setSheet(null);
  };
  const pickArchive = async (d: ArchiveDay) => {
    setSheet(null);
    try {
      const data = await api.day(d.dayId);
      setPractice({ day: data.day, tracks: data.tracks, riders: data.riders, recent: data.recent });
      freshLine();
      setResult(null);
      setGhost(false);
      setHighlight(null);
      stage.current?.endRide();
      setPhase('plan');
      const mm = mountainFor(data.day.dayId, data.day.attempt);
      setCursor(nearestGate(mm, Math.floor(mm.w / 2)));
    } catch {
      say('That trail map is missing. Try another day.');
    }
  };
  /** After the one scored run: keep playing today's mountain without leaving tracks. */
  const practiceToday = () => {
    if (!init) return;
    setSheet(null);
    setPractice({ day: init.day, tracks: init.tracks, riders: init.riders, recent: init.recent });
    freshLine();
    setResult(null);
    setGhost(false);
    setHighlight(null);
    stage.current?.endRide();
    setPhase('plan');
  };
  const leavePractice = () => {
    setPractice(null);
    freshLine();
    stage.current?.endRide();
    if (init?.me.run && day.m) {
      setResult(fromRun(init.me.run, day.m.w, day.m.h));
      setPhase('result');
    } else {
      setResult(null);
      setPhase('plan');
    }
  };

  const toggleMute = () => {
    const next = !muted;
    audio.setMuted(next);
    setMuted(next);
    if (!next) audio.tick();
  };

  // ── layout
  const [bottomRef, bottomH] = useHeight();
  const sideW = wide ? 312 : 0;
  const dockLeft = wide && phase === 'result';
  // the mountain starts below the real header (it wraps to extra chip rows on phones), so no gate hides under it
  const [headRef, headH] = useHeight();
  const top = Math.max(66, Math.ceil(headH) + 8);
  const insets = dockLeft ? { top, bottom: 12, left: 476, right: sideW } : { top, bottom: bottomH + 6, right: sideW };
  const condition = meta?.condition ?? m?.condition ?? 'bluebird';
  const name = meta?.name ?? m?.name ?? '';
  const dayNumber = meta?.dayNumber ?? pd?.dayNumber ?? 0;
  const complete = Boolean(m && cols.length === m.h);
  // Which of ↙ ↓ ↘ can be taken from the line's end; an empty line starts at a gate, so all are open.
  const open = [-1, 0, 1].map((dc) => !m || !cols.length || cols.length >= m.h || !tryStep(m, cols, dc).fail);
  const deadEnd = phase === 'plan' && cols.length > 0 && !complete && !open.some(Boolean);
  const since = result && !result.practice && init?.isToday && m ? sinceYou(m, init.tracks, init.riders, { line: result.encoded, rowTiers: result.rowTiers, riderNo: result.riderNo }) : null;
  const patrol = rankFor(init?.me.stats ?? { runs: 0, freshCutsTotal: 0, perfects: 0 });
  const trend = iqTrend(init?.me.history ?? []);
  const nextHour = (Math.floor(now / 3_600_000) + 1) * 3_600_000;
  const tickerOn = !isPractice && day.ticker && (init?.riders ?? 0) >= 3 && now - day.ticker.ts < 6000;

  return (
    <main className="game" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <MountainCanvas
        m={m}
        signName={meta?.signName ?? pd?.signName ?? ''}
        tiers={tiers}
        grooves={grooves}
        insets={insets}
        label={`${name} mountain. ${cols.length} of ${m?.h ?? 0} rows planned.`}
        onStage={(s) => {
          stage.current = s;
          animate.current = s ? (c, key, done) => s.addIncoming(c, key, done) : null;
        }}
      />

      <header ref={headRef} className="hud-top" style={sideW ? { right: sideW } : undefined} onPointerDown={(e) => e.stopPropagation()}>
        <div className="hud-title">
          <h1 className="display">{name || ' '}</h1>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {/* two chips so long sky labels ("Golden hour") wrap instead of running under the buttons */}
            <span className="chip num">#{dayNumber} · {dayDate(meta?.dayId ?? m?.dayId ?? '')}</span>
            <span className="chip num">{dayLabel(meta?.dayId ?? m?.dayId ?? '', condition)}</span>
            {isPractice ? <span className="chip" style={{ background: 'var(--lodge)', color: 'var(--night)' }}>Practice · not ranked</span> : null}
            {!isPractice && init?.nextStormAt && nextHour < init.nextDayAt ? <span className="chip num">Refill in {countdown(nextHour - now)}</span> : null}
            {!isPractice && init?.isToday && !init.me.run && init.me.stats.runs === 0 ? <button className="chip chip-learn" onClick={() => setTutorial(true)}>How to play</button> : null}
          </div>
        </div>
        <div className="hud-actions">
          <button className="icon-btn" onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Mute'} aria-pressed={!muted}><Icon name={muted ? 'mute' : 'sound'} /></button>
          {!wide ? <button className="icon-btn" onClick={() => setSheet('lb')} aria-label="Leaderboard"><Icon name="trophy" /></button> : null}
          <button className="icon-btn" onClick={() => setSheet('help')} aria-label="How to ride"><Icon name="help" /></button>
        </div>
      </header>

      {highlight && phase !== 'ride' ? (
        <button className="chip" style={{ position: 'absolute', top: top + 18, left: 10, zIndex: 3, border: 0, cursor: 'pointer', height: 36 }} onPointerDown={(e) => e.stopPropagation()} onClick={() => setHighlight(null)}>
          u/{highlight.u}’s line <Icon name="close" />
        </button>
      ) : null}

      {phase === 'plan' && m ? (
        <section ref={bottomRef} className="hud-bottom panel" onPointerDown={(e) => e.stopPropagation()} style={{ right: sideW }}>
          {toast ? <div className="toast" role="status">{toast}</div> : null}
          <div className="hud-stats">
            <div className="stat"><span className="label">Rewinds</span><span className={`stat-v num${rewinds ? '' : ' clean'}`}>{rewinds}</span></div>
            <div className="stat"><span className="label">Fresh</span><span className="stat-v small num">{cols.length ? `${proj?.freshPct ?? 0}%` : '—'}</span></div>
            <div className="stat"><span className="label">Carve ×{(1 + rs.chain * 0.5).toFixed(1)}</span>
              <span className="pips" aria-label={`Carve combo ${rs.chain} of 5`}>{[1, 2, 3, 4, 5].map((i) => <span key={i} className={`pip${rs.chain >= i ? ' hot' : ''}`} />)}</span>
            </div>
            <div className="stat"><span className="label">Speed</span>
              <span className="pips" aria-label={`Speed ${Math.min(2, rs.speed)} of 2`}>{[1, 2].map((i) => <span key={i} className={`pip${Math.min(2, rs.speed) >= i && cols.length > 1 ? (rs.speed >= 2 ? ' gold' : ' on') : ''}`} />)}</span>
            </div>
          </div>
          <div className="hud-controls">
            <div className="dirs" role="group" aria-label="Step controls">
              <button className="btn btn-quiet dir" onClick={() => step(-1)} aria-label="Step down-left" disabled={complete || !open[0]}>↙</button>
              <button className="btn btn-quiet dir" onClick={() => step(0)} aria-label="Step straight down" disabled={complete || !open[1]}>↓</button>
              <button className="btn btn-quiet dir" onClick={() => step(1)} aria-label="Step down-right" disabled={complete || !open[2]}>↘</button>
            </div>
            <button className="btn btn-quiet dir" onClick={undo} aria-label="Undo" disabled={!cols.length}><Icon name="undo" /></button>
            <button className="btn btn-quiet" onClick={() => rewindTo([])} disabled={!cols.length}>Clear</button>
            {!isPractice && init && !init.me.loggedIn ? (
              <button className="btn btn-primary grow" onClick={() => showLoginPrompt()}>Log in to ride</button>
            ) : (
              <button className="btn btn-primary grow" onClick={() => void drop()} disabled={!complete}>{complete ? 'Drop in' : `${cols.length}/${m.h}`}</button>
            )}
          </div>
        </section>
      ) : null}

      {phase === 'ride' && !rideErr ? (
        <div className="ride-hud">
          <span className="ride-score num" aria-live="off">{fmt(rideScore)}</span>
          <button className="btn btn-quiet ride-skip" onPointerDown={(e) => e.stopPropagation()} onClick={() => stage.current?.skipRide()}>Skip</button>
        </div>
      ) : null}
      {phase === 'ride' && rideErr ? (
        <section className="ride-msg panel" role="alert" onPointerDown={(e) => e.stopPropagation()}>
          <p className="display" style={{ fontSize: 26 }}>{rideErr.error === 'closed' ? 'Mountain closed' : rideErr.error === 'login' ? 'Log in to ride' : 'Hold up'}</p>
          <p style={{ color: 'var(--muted)' }}>{rideErr.message}</p>
          <div className="result-actions">
            {rideErr.error === 'busy' ? <button className="btn btn-primary" onClick={() => { backToPlan(); setTimeout(() => void drop(), 0); }}>Try again</button> : null}
            {rideErr.error === 'login' ? <button className="btn btn-primary" onClick={() => showLoginPrompt()}>Log in</button> : null}
            <button className="btn btn-quiet" onClick={backToPlan}>Back to the line</button>
          </div>
        </section>
      ) : null}

      {phase === 'result' && result ? (
        <section ref={bottomRef} className={`result panel${minFor === result ? ' is-min' : ''}`} style={{ right: sideW }} onPointerDown={(e) => e.stopPropagation()} aria-live="polite">
          <button
            className="result-grip"
            aria-label={minFor === result ? 'Show your result' : 'Hide your result to see the mountain'}
            aria-expanded={minFor !== result}
            onPointerDown={(e) => { gripY.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerUp={(e) => {
              const dy = gripY.current === null ? 0 : e.clientY - gripY.current;
              gripY.current = null;
              // drag down hides, drag up shows, a tap toggles
              if (dy > 24) setMinFor(result);
              else if (dy < -24) setMinFor(null);
              else setMinFor(minFor === result ? null : result);
            }}
            onClick={(e) => { if (e.detail === 0) setMinFor(minFor === result ? null : result); }}
          >
            <span />
          </button>
          {minFor === result ? (
            <p className="result-mini label num">{iqLabel(result.iq)} · {result.iq} Line IQ · pull up for your result</p>
          ) : null}
          {toast ? <div className="toast" role="status">{toast}</div> : null}
          <div className="result-hero">
            <div className="result-iq">
              <span className="label">{result.practice ? 'Practice · ' : ''}{iqLabel(result.iq)}</span>
              <span className={`big num${result.iq >= 100 ? ' perfect' : ''}`} aria-label={`Line IQ ${result.iq}`}>
                <CountUp value={result.iq} reduced={reduced} />
              </span>
              <span className="label" style={{ color: 'var(--snow)' }}>Line IQ</span>
            </div>
            <div className="result-badges">
              {!result.practice && rankUp ? <span className="result-badge">Rank up: {rankUp}</span> : null}
              {!result.practice && result.ridersBefore === 0 ? <span className="result-badge">First chair</span> : null}
              {result.rewinds === 0 ? <span className="result-badge">Clean line</span> : result.rewinds ? <span className="label">{rewindText(result.rewinds)}</span> : null}
              {trackedCount(result.rowTiers) > 0 ? <span className="label">{trackedCount(result.rowTiers)} of your cells {trackedCount(result.rowTiers) === 1 ? 'was' : 'were'} already tracked when you dropped in</span> : null}
              {!result.practice && result.freshCuts > 0 ? <span className="label" style={{ color: 'var(--stash)' }}>You were first on {result.freshCuts} cell{result.freshCuts === 1 ? '' : 's'}</span> : null}
              {!result.practice ? (
                <span className="result-streak"><WeekChain history={(init?.me.history ?? []).slice(-7)} /> {result.streak}-day streak</span>
              ) : null}
            </div>
          </div>
          <div className="result-row">
            <div className="stat"><span className="label">Score</span><span className="stat-v num">{fmt(result.score)}</span><span className="label num">Best possible {fmt(result.best)}</span></div>
            <div className="stat"><span className="label">Fresh</span><span className="stat-v num">{result.freshPct}%</span></div>
            <div className="stat"><span className="label">Fresh cuts</span><span className="stat-v num">{result.freshCuts}</span></div>
            <div className="stat"><span className="label">{result.practice ? 'Riders' : 'Rank'}</span><span className="stat-v num">{result.practice ? fmt(result.riders) : `#${result.rank}`}<span className="label" style={{ marginLeft: 4 }}>{result.practice ? '' : `of ${fmt(result.riders)}`}</span></span></div>
          </div>
          {!result.practice && init?.me.loggedIn ? (
            <div className="progress-row">
              <span className="rank-chip">{patrol.rank.name}</span>
              <span className="label progress-next">{patrol.next ? `${patrol.next.name}: ${needText(patrol.need)}` : 'Top of the mountain'}</span>
              {trend ? (
                <span className="label num progress-trend">
                  Avg {trend.avg}{trend.delta !== null && trend.delta !== 0 ? <b className={trend.delta > 0 ? 'up' : 'down'}> {trend.delta > 0 ? '▲' : '▼'}{Math.abs(trend.delta)}</b> : null}
                </span>
              ) : null}
            </div>
          ) : null}
          {since ? (
            <p className={`hook${since.after === 0 ? ' cool' : ''}`}>
              {since.after === 0
                ? `Nobody has dropped since you.${since.firsts ? ` All ${since.firsts} of your fresh cuts are still untouched.` : ''}`
                : `Since you dropped: ${fmt(since.after)} rider${since.after === 1 ? '' : 's'}.${since.firsts ? ` ${since.held} of your ${since.firsts} fresh cuts still untouched.` : ''}`}
            </p>
          ) : null}
          <div className="switch-row">
            <p>{ghost ? 'This was open when you dropped in.' : 'The best line still open when you dropped in.'}</p>
            <button className="switch" role="switch" aria-checked={ghost} aria-label="Show the best line" onClick={() => setGhost((g) => !g)} />
          </div>
          {result.practice ? (
            <div className="result-actions">
              <button className="btn btn-primary" onClick={() => { setResult(null); freshLine(); setGhost(false); stage.current?.endRide(); setPhase('plan'); }}>Ride it again</button>
              <button className="btn btn-quiet" onClick={() => setSheet('archive')}>Other days</button>
              {init?.isToday ? <button className="btn btn-quiet" onClick={leavePractice}>Today</button> : init?.todayPostId ? <button className="btn btn-quiet" onClick={() => navigateTo(postUrl(init.todayPostId!))}>Today</button> : null}
            </div>
          ) : (
            <>
              <div className="result-split">
                <button className="btn btn-primary" onClick={(e) => void share(e.nativeEvent)} disabled={Boolean(result.shared) || busy}>
                  {result.shared ? 'Shared to comments' : 'Share to comments'}
                </button>
                {/* unranked practice on the mountain you're on: the same practice mode as Practice → Today's mountain */}
                {init?.isToday ? <button className="btn btn-ride" onClick={practiceToday}>Ride again</button> : null}
              </div>
              <div className="result-actions">
                {!subscribed ? <button className="btn btn-quiet" onClick={(e) => void subscribe(e.nativeEvent)}>Join the patrol</button> : null}
                <button className="btn btn-quiet" onClick={() => setSheet('lb')}>Leaderboard</button>
                <button className="btn btn-quiet" onClick={() => setSheet('archive')}>Practice</button>
              </div>
            </>
          )}
          <p className="result-foot label num">
            {!result.practice && result.week ? `Week ${fmt(result.week)} · #${result.weekRank} · ` : ''}New snow {countdown((init?.nextDayAt ?? now) - now)} · Next: {CONDITION_LABEL[conditionFor(addDays(todayId(), 1))]}
          </p>
        </section>
      ) : null}

      {wide ? (
        <aside className="side panel" onPointerDown={(e) => e.stopPropagation()}>
          <h2 className="display">Today on the hill</h2>
          <p className="num" style={{ margin: 0, color: 'var(--muted)' }}>
            {init ? (init.riders === 0 ? (init.isToday ? 'Untouched. Be the first line on Reddit today.' : 'Nobody rode this mountain.') : `${fmt(init.riders)} riders · ${m ? freshPct(m, init.tracks) : 0}% still fresh`) : 'Reading the snow…'}
          </p>
          <ul className="side-feed" aria-label="Latest riders">
            {(init?.recent ?? []).slice(-5).reverse().map((r) => <li key={`${r.u}${r.ts}`}>u/{r.u} dropped in{r.iq !== undefined ? <> · <span className="num">{r.iq} IQ</span></> : null}</li>)}
          </ul>
          <button className="btn btn-quiet" onClick={() => setSheet('lb')}>Leaderboard</button>
          <button className="btn btn-ghost" onClick={() => setSheet('archive')}>Past mountains</button>
          <span className="label" style={{ marginTop: 'auto' }}>Keys: ← ↓ → to ride · Backspace undo · Enter drop</span>
        </aside>
      ) : null}

      {intro ? (
        <Intro
          onDone={() => {
            setIntro(false);
            lsSet('ft:intro', '1');
            hintOnce('gate');
          }}
        />
      ) : null}
      {tutorial ? (
        <Tutorial
          avatar={init?.me.snoovatar}
          onDone={() => {
            setTutorial(false);
            lsSet('ft:intro', '1');
            hintOnce('gate');
          }}
        />
      ) : null}
      {hint || deadEnd ? <div className="hint" role="status" style={{ bottom: bottomH + 16 }}>{deadEnd && m ? deadEndText(undosToEscape(m, cols)) : hint}</div> : null}
      {tickerOn && day.ticker && !hint && phase === 'plan' ? (
        <div className="ticker num" style={{ bottom: bottomH + 14 }}>u/{day.ticker.u} just dropped in</div>
      ) : null}
      {rolloverPost ? (
        <div className="banner" role="status" onPointerDown={(e) => e.stopPropagation()}>
          Fresh snow just fell. Today’s mountain is live.
          <button className="btn" onClick={() => navigateTo(postUrl(rolloverPost))}>Go</button>
        </div>
      ) : null}
      {phase === 'plan' && day.error && !init ? (
        <div className="banner" role="alert" onPointerDown={(e) => e.stopPropagation()}>
          {day.error}
          <button className="btn" onClick={() => void day.reload()}>Retry</button>
        </div>
      ) : null}

      {sheet === 'lb' ? <LeaderboardSheet onClose={() => setSheet(null)} onPick={pickRider} rode={Boolean(init?.me.run)} isToday={Boolean(init?.isToday)} /> : null}
      {sheet === 'archive' ? <ArchiveSheet onClose={() => setSheet(null)} onPick={(d) => void pickArchive(d)} today={todayId()} onToday={init?.isToday && init.me.run ? practiceToday : undefined} /> : null}
      {sheet === 'help' ? <HelpSheet onClose={() => setSheet(null)} onTutorial={() => { setSheet(null); setTutorial(true); }} /> : null}
      <span className="sr-only" aria-live="polite">{phase === 'plan' ? `${cols.length} of ${m?.h ?? 0} rows, ${rewinds} rewind${rewinds === 1 ? '' : 's'}.` : ''}</span>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>,
);

