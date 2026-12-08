import './styles/fonts.ts';
import './styles/tokens.css';
import './styles/app.css';
import { StrictMode, useEffect, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { navigateTo, requestExpandedMode, showLoginPrompt } from '@devvit/web/client';
import { addDays, CONDITION_LABEL, conditionFor, dayDate, dayLabel } from '../shared/daily.ts';
import { decodeLine } from '../shared/encoding.ts';
import { countdown, fmt, freshPct, lsSet, postDay, postUrl, sinceYou, todayId } from './lib/game.ts';
import { useDay } from './lib/useDay.ts';
import { useNow } from './lib/useNow.ts';
import type { Animate } from './lib/useDay.ts';
import type { Stage } from './render/stage.ts';
import { MountainCanvas } from './ui/MountainCanvas.tsx';
import { Wordmark } from './ui/bits.tsx';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth < 560);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 560);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return narrow;
}

function Inline() {
  const pd = postDay();
  const stage = useRef<Stage | null>(null);
  const animate = useRef<Animate | null>(null);
  const day = useDay(pd, animate);
  const narrow = useNarrow();
  const now = useNow(30_000);
  const { init, m } = day;

  // first look in the feed: replay the day's latest real runs drawing in (once per load)
  const replayed = useRef(false);
  useEffect(() => {
    if (replayed.current || !stage.current || day.grooves.length === 0) return;
    replayed.current = true;
    // shortcut: a live run landing during these ~4s may briefly hide the newest groove instead; fine for an intro
    stage.current.replay(12);
  }, [day.grooves.length]);

  // your line, if you've ridden
  useEffect(() => {
    const s = stage.current;
    if (!s || !m) return;
    s.line = init?.me.run ? decodeLine(init.me.run.line, m.w, m.h) ?? [] : [];
  }, [init?.me.run, m]);

  const panelH = narrow ? 196 : 0;
  const insets = narrow ? { top: 44, bottom: panelH + 4 } : { top: 52, bottom: 8, right: 300 };
  const meta = init?.day;
  const name = meta?.name ?? m?.name ?? '';
  const dayNumber = meta?.dayNumber ?? pd?.dayNumber ?? 0;
  const condition = meta?.condition ?? m?.condition ?? 'bluebird';
  const riders = init?.riders ?? 0;
  const fresh = init && m ? freshPct(m, init.tracks) : 100;
  const run = init?.me.run;
  const closed = init ? !init.isToday : false;

  const drop = (e: MouseEvent) => {
    if (init && !init.me.loggedIn) { showLoginPrompt(); return; }
    requestExpandedMode(e.nativeEvent, 'game');
  };

  const stats = (
    <p className="inline-stats num">
      {riders === 0 ? (
        <span>{closed ? 'Nobody rode this mountain.' : 'Untouched. Be the first line on Reddit today.'}</span>
      ) : (
        <>
          <span>{fmt(riders)} rider{riders === 1 ? '' : 's'}</span>
          <span aria-hidden="true">·</span>
          <span>{fresh}% still fresh</span>
        </>
      )}
      {/* the first-rider sentence is long; a trailing '· streak' would wrap as an orphan */}
      {riders > 0 && init?.me.stats.streak ? (
        <>
          <span aria-hidden="true">·</span>
          <span>streak {init.me.stats.streak}</span>
        </>
      ) : null}
    </p>
  );

  // daily hooks: protect the streak before you ride; see what the crowd did to your line after
  let hook: { text: string; cool: boolean } | null = null;
  const streak = init?.me.stats.streak ?? 0;
  if (closed && meta?.bestU) hook = { text: `Line of the Day: u/${meta.bestU} · ${meta.bestIQ ?? 0} IQ. That name stays on this mountain.`, cool: true };
  else if (!closed && !run && streak >= 1) hook = { text: `Ride today to keep your ${streak}-day streak alive.`, cool: false };
  else if (!closed && run && m && init) {
    const s = sinceYou(m, init.tracks, init.riders, run);
    hook = s.after === 0
      ? { text: `Nobody has dropped since you.${s.firsts ? ` All ${s.firsts} of your fresh cuts are still untouched.` : ''}`, cool: true }
      : { text: `Since you dropped: ${fmt(s.after)} rider${s.after === 1 ? '' : 's'}.${s.firsts ? ` ${s.held} of your ${s.firsts} fresh cuts still untouched.` : ''}`, cool: s.held > 0 };
  }

  let cta: ReactNode;
  if (closed) {
    cta = (
      <div className="inline-ctas">
        {init?.todayPostId ? (
          <button className="btn btn-primary" onClick={() => navigateTo(postUrl(init.todayPostId!))}>Ride today’s</button>
        ) : null}
        <button className="btn btn-quiet" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>Practice it</button>
      </div>
    );
  } else if (run) {
    cta = (
      <button className="btn btn-primary inline-drop" onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}>
        See your line <span className="iq-badge num">{run.iq} IQ</span>
      </button>
    );
  } else if (init && init.me.stats.runs === 0) {
    // never ridden: the tutorial is one tap away, before the day's only scored run
    cta = (
      <div className="inline-ctas">
        <button className="btn btn-quiet" onClick={(e) => { lsSet('ft:tut-req', '1'); requestExpandedMode(e.nativeEvent, 'game'); }}>How to play</button>
        <button className="btn btn-primary" onClick={drop} disabled={!m}>{init.me.loggedIn ? 'Drop in' : 'Log in to ride'}</button>
      </div>
    );
  } else {
    cta = (
      <button className="btn btn-primary inline-drop" onClick={drop} disabled={!m}>
        {init && !init.me.loggedIn ? 'Log in to ride' : 'Drop in'}
      </button>
    );
  }

  return (
    <main className={`inline ${narrow ? 'is-narrow' : 'is-wide'}`}>
      <MountainCanvas
        m={m}
        signName={meta?.signName ?? pd?.signName ?? ''}
        tiers={day.tiers}
        grooves={day.grooves}
        insets={insets}
        label={`${name}: today's mountain with ${riders} riders' tracks`}
        onStage={(s) => {
          stage.current = s;
          animate.current = s ? (cols, key, done) => s.addIncoming(cols, key, done) : null;
        }}
      />
      <header className="inline-top">
        <Wordmark size={narrow ? 16 : 24} />
        <span className="chip num inline-chip">#{dayNumber} · {dayDate(meta?.dayId ?? m?.dayId ?? '')}<span className="chip-sep"> · </span><span className="chip-cond">{dayLabel(meta?.dayId ?? m?.dayId ?? '', condition)}</span></span>
      </header>
      <section className="inline-panel panel" style={narrow ? { height: panelH } : undefined}>
        {closed ? <p className="closed-banner label">This mountain is closed</p> : null}
        <h1 className="display inline-name">{name || ' '}</h1>
        {hook ? (
          <p className={`hook${hook.cool ? ' cool' : ''}`}>{hook.text}</p>
        ) : (
          <p className="inline-report">{m ? `Fresh overnight: ${m.snowfallCm} cm. ${m.report}` : ' '}</p>
        )}
        {stats}
        {cta}
        {run && !closed ? <p className="inline-foot label">#{run.rank} today · new snow {countdown((init?.nextDayAt ?? 0) - now)} · next: {CONDITION_LABEL[conditionFor(addDays(todayId(), 1))]}</p> : null}
        {day.error ? <p className="inline-foot label">{day.error}</p> : null}
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Inline />
  </StrictMode>,
);
