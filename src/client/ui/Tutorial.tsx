import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { prefersReducedMotion } from '../lib/game.ts';

// Mini mountain used by every scene: 5 columns × 6 rows inside a 300×190 view.
const CX = [54, 102, 150, 198, 246];
const CY = [34, 58, 82, 106, 130, 154];
const at = (c: number, r: number) => `${CX[c]},${CY[r]}`;
const line = (cols: readonly number[], r0 = 0) => cols.map((c, i) => at(c, r0 + i)).join(' ');
const pathD = (cols: readonly number[], r0 = 0) => `M${cols.map((c, i) => at(c, r0 + i)).join(' L')}`;

/** Who rides the scenes: the player's own snoovatar when Reddit gives us one. */
type Rider = { avatar?: string | undefined; reduced: boolean };
type SceneProps = { rider: Rider };

/** The player skiing down a scene's line once it is drawn (still at the bottom when motion is reduced). */
function Skier({ cols, begin, dur, rider }: { cols: readonly number[]; begin: number; dur: number; rider: Rider }) {
  const end = cols.length - 1;
  const look = rider.avatar ? (
    <image href={rider.avatar} x={-13} y={-36} width={26} height={34} preserveAspectRatio="xMidYMax meet" />
  ) : (
    <g>
      <rect x={-5} y={-17} width={10} height={13} rx={4} fill="#FF5A1F" />
      <circle cx={0} cy={-22} r={5} fill="#0E1A2B" />
      <rect x={-5} y={-25} width={10} height={3} rx={1.5} fill="#FFB547" />
    </g>
  );
  const body = (
    <g>
      <ellipse cx={0} cy={1} rx={12} ry={3} fill="#0E1A2B" opacity={0.15} />
      <path d="M-12 -2h24" stroke="#0E1A2B" strokeWidth={2.5} strokeLinecap="round" />
      {look}
    </g>
  );
  if (rider.reduced) return <g transform={`translate(${CX[cols[end]!]} ${CY[end]})`}>{body}</g>;
  return (
    <g opacity={0}>
      {body}
      <set attributeName="opacity" to="1" begin={`${begin}s`} fill="freeze" />
      <animateMotion path={pathD(cols)} begin={`${begin}s`} dur={`${dur}s`} fill="freeze" calcMode="paced" />
    </g>
  );
}

function Pine({ c, r }: { c: number; r: number }) {
  const x = CX[c]!, y = CY[r]!;
  return (
    <g>
      <path d={`M${x} ${y - 11}l9 15h-18z`} fill="#1F3A33" />
      <path d={`M${x} ${y - 11}l4 6h-8z`} fill="#F5F8FC" opacity=".9" />
      <rect x={x - 1.5} y={y + 4} width="3" height="4" fill="#4A3A2A" />
    </g>
  );
}

/** The slope, gates and lodge every scene sits on. */
function Slope({ children, gates = true }: { children?: ReactNode; gates?: boolean }) {
  return (
    <svg className="tut-scene" viewBox="0 0 300 190" aria-hidden="true">
      <rect x="0" y="0" width="300" height="190" rx="14" fill="#1C2E4A" />
      <path d="M0 40 60 8l40 22 50-26 60 30 40-20 50 26V0H0z" fill="#24395A" />
      <rect x="30" y="20" width="240" height="152" rx="10" fill="#F5F8FC" />
      {gates ? CX.map((x, i) => (
        <g key={x}>
          <path d={`M${x - 10} 14v12M${x + 10} 14v12`} stroke="#0E1A2B" strokeWidth="1.5" />
          <rect x={x - 10} y="12" width="20" height="6" fill={i % 2 ? '#2F6FB0' : '#FFB547'} />
        </g>
      )) : null}
      <path d="M128 182l22-14 22 14z" fill="#6B4A32" />
      <rect x="138" y="174" width="24" height="8" fill="#FFB547" opacity=".9" />
      {children}
    </svg>
  );
}

/** Step 1: a fresh mountain, snow falling. */
function SceneDaily() {
  return (
    <Slope>
      {[[1, 2], [3, 1], [4, 4], [0, 4]].map(([c, r]) => <Pine key={`${c}${r}`} c={c!} r={r!} />)}
      <g className="tut-snow">
        {Array.from({ length: 18 }, (_, i) => (
          <circle key={i} cx={36 + ((i * 53) % 230)} cy={10 + ((i * 37) % 60)} r={1.6 + (i % 3) * 0.6} fill="#F5F8FC" style={{ animationDelay: `${(i % 6) * 0.35}s` }} />
        ))}
      </g>
      <g className="tut-pop" style={{ animationDelay: '.4s' }}>
        <rect x="88" y="78" width="124" height="34" rx="17" fill="#0E1A2B" />
        <text x="150" y="100" textAnchor="middle" className="tut-svg-label" fill="#FFB547">NEW MOUNTAIN · 00:00 UTC</text>
      </g>
    </Slope>
  );
}

/** Step 2: tap a gate, step down row by row; rings show the legal next moves. */
function SceneDraw({ rider }: SceneProps) {
  const path = [2, 2, 1, 2, 3, 2];
  return (
    <Slope>
      <Pine c={0} r={2} /><Pine c={4} r={1} /><Pine c={3} r={4} /><Pine c={0} r={5} />
      <circle cx={CX[2]} cy={CY[0]} r="11" fill="none" stroke="#FF5A1F" strokeWidth="2.5" className="tut-pulse" />
      <polyline points={line(path)} fill="none" stroke="#FF5A1F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="tut-draw" style={{ animationTimingFunction: 'linear' }} />
      <g className="tut-fade" style={{ animationDelay: '2.2s' }}>
        {[1, 2, 3].map((c) => <circle key={c} cx={CX[c]} cy="172" r="7" fill="none" stroke="#FF5A1F" strokeWidth="2" opacity=".55" />)}
      </g>
      <g className="tut-finger">
        <circle cx={CX[2]} cy={CY[0]} r="9" fill="#0E1A2B" opacity=".18" />
        <path d={`M${CX[2]! + 4} ${CY[0]! + 4}l10 18-6 2-4-8-5 6z`} fill="#0E1A2B" />
      </g>
      <Skier cols={path} begin={0.3} dur={1.8} rider={rider} />
    </Slope>
  );
}

/** Step 3: earlier riders' grooves; your line takes the fresh snow. */
function SceneFresh({ rider }: SceneProps) {
  const tracked = [[1, 1, 1, 0, 1, 1], [1, 0, 1, 1, 1, 2], [3, 3, 4, 3, 4, 3]];
  return (
    <Slope>
      <Pine c={2} r={1} /><Pine c={2} r={4} />
      {tracked.map((p, i) => (
        <polyline key={i} points={line(p)} fill="none" stroke="#8C9BB0" strokeWidth="3" strokeDasharray="3 3" pathLength={1}
          className="tut-draw" style={{ animationDelay: `${i * 0.5}s`, animationDuration: '1.1s' }} />
      ))}
      <polyline points={line([2, 3, 2, 1, 2, 2])} fill="none" stroke="#FF5A1F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" pathLength={1}
        className="tut-draw" style={{ animationDelay: '1.7s', animationTimingFunction: 'linear' }} />
      {[[2, 0], [3, 1], [2, 2], [2, 5]].map(([c, r], i) => (
        <path key={i} className="tut-pop" style={{ animationDelay: `${2.4 + i * 0.15}s` }}
          d={`M${CX[c!]! + 10} ${CY[r!]! - 9}l2 5 5 2-5 2-2 5-2-5-5-2 5-2z`} fill="#8FB8DE" />
      ))}
      <Skier cols={[2, 3, 2, 1, 2, 2]} begin={1.7} dur={1.8} rider={rider} />
    </Slope>
  );
}

/** Step 4: S-turns build a combo; two straight cells launch a cliff jump. */
function SceneCarve({ rider }: SceneProps) {
  return (
    <Slope>
      <polyline points={line([0, 1, 0, 1, 0, 1])} fill="none" stroke="#FF5A1F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="tut-draw" style={{ animationTimingFunction: 'linear' }} />
      {['×1.5', '×2', '×2.5', '×3'].map((t, i) => (
        <text key={t} x={CX[1]! + 22} y={CY[i + 1]! + 4} className="tut-svg-label tut-pop" fill="#FF5A1F" style={{ animationDelay: `${0.5 + i * 0.35}s` }}>{t}</text>
      ))}
      <rect x={CX[3]! - 22} y={CY[3]! - 8} width="92" height="16" rx="3" fill="#4A4F5A" />
      <rect x={CX[3]! - 24} y={CY[3]! - 11} width="96" height="5" rx="2.5" fill="#F5F8FC" />
      <polyline points={line([3, 3, 3], 0)} fill="none" stroke="#FFB547" strokeWidth="5" strokeLinecap="round" pathLength={1} className="tut-draw" style={{ animationDelay: '1.6s', animationDuration: '.8s' }} />
      <path d={`M${CX[3]} ${CY[2]} Q${CX[3]! + 26} ${CY[3]} ${CX[3]} ${CY[4]}`} fill="none" stroke="#FFB547" strokeWidth="3" strokeDasharray="4 5" pathLength={1} className="tut-draw" style={{ animationDelay: '2.4s', animationDuration: '.6s' }} />
      <polyline points={line([3, 3], 4)} fill="none" stroke="#FFB547" strokeWidth="5" strokeLinecap="round" pathLength={1} className="tut-draw" style={{ animationDelay: '3s', animationDuration: '.5s' }} />
      <g className="tut-pop" style={{ animationDelay: '2.7s' }}>
        <rect x={CX[3]! + 14} y={CY[3]! - 30} width="56" height="20" rx="10" fill="#0E1A2B" />
        <text x={CX[3]! + 42} y={CY[3]! - 16} textAnchor="middle" className="tut-svg-label" fill="#FFB547">AIR!</text>
      </g>
      <Skier cols={[0, 1, 0, 1, 0, 1]} begin={0.3} dur={1.8} rider={rider} />
    </Slope>
  );
}

/** Step 5: three trees block every next move; the game says how far to back up. */
function SceneDeadEnd() {
  const blocked = [1, 2, 3];
  return (
    <Slope>
      {blocked.map((c) => <Pine key={c} c={c} r={3} />)}
      <polyline points={line([1, 1, 2])} fill="none" stroke="#FF5A1F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="tut-draw" style={{ animationDuration: '1.1s' }} />
      <g className="tut-fade" style={{ animationDelay: '1.3s' }}>
        {blocked.map((c) => (
          <path key={c} d={`M${CX[c]! - 6} ${CY[3]! + 12}l12 10m0-10-12 10`} stroke="#E5484D" strokeWidth="3" strokeLinecap="round" />
        ))}
      </g>
      <g className="tut-pop" style={{ animationDelay: '1.7s' }}>
        <rect x="58" y="138" width="184" height="26" rx="13" fill="#0E1A2B" />
        <text x="150" y="155" textAnchor="middle" className="tut-svg-label" fill="#F5F8FC">Dead end. Undo 1 step.</text>
      </g>
      <g className="tut-pop" style={{ animationDelay: '2.4s' }}>
        <rect x="200" y="28" width="62" height="32" rx="8" fill="#0E1A2B" />
        <text x="231" y="40" textAnchor="middle" className="tut-svg-label" fill="#A9BDD6" style={{ fontSize: '8px' }}>REWINDS</text>
        <text x="231" y="55" textAnchor="middle" className="tut-svg-num" fill="#F5F8FC">1</text>
      </g>
    </Slope>
  );
}

/** Step 6: your score against the best possible score at drop time. */
function SceneIQ() {
  return (
    <svg className="tut-scene" viewBox="0 0 300 190" aria-hidden="true">
      <rect width="300" height="190" rx="14" fill="#1C2E4A" />
      <text x="26" y="40" className="tut-svg-label" fill="#A9BDD6">YOUR SCORE</text>
      <rect x="26" y="48" width="248" height="16" rx="8" fill="#0E1A2B" />
      <rect x="26" y="48" width="186" height="16" rx="8" fill="#FF5A1F" className="tut-grow" />
      <text x="274" y="40" textAnchor="end" className="tut-svg-label" fill="#F5F8FC">345</text>
      <text x="26" y="88" className="tut-svg-label" fill="#A9BDD6">BEST POSSIBLE</text>
      <rect x="26" y="96" width="248" height="16" rx="8" fill="#FFB547" className="tut-grow" style={{ animationDelay: '.4s' }} />
      <text x="274" y="88" textAnchor="end" className="tut-svg-label" fill="#F5F8FC">460</text>
      <g className="tut-pop" style={{ animationDelay: '1.2s' }}>
        <text x="26" y="164" className="tut-svg-big" fill="#F5F8FC">75</text>
        <text x="96" y="148" className="tut-svg-label" fill="#A9BDD6">LINE IQ</text>
        <text x="96" y="164" className="tut-svg-label" fill="#F5F8FC">345 ÷ 460</text>
      </g>
      <g className="tut-pop" style={{ animationDelay: '1.9s' }}>
        <rect x="186" y="132" width="88" height="36" rx="10" fill="#FFB547" />
        <text x="230" y="148" textAnchor="middle" className="tut-svg-label" fill="#0E1A2B" style={{ fontSize: '8px' }}>RIDE THE BEST</text>
        <text x="230" y="161" textAnchor="middle" className="tut-svg-label" fill="#0E1A2B">= 100 IQ</text>
      </g>
    </svg>
  );
}

/** Step 7: the daily loop: share, streak, flair, tomorrow's cliff. */
function SceneDailyLoop() {
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return (
    <svg className="tut-scene" viewBox="0 0 300 190" aria-hidden="true">
      <rect width="300" height="190" rx="14" fill="#1C2E4A" />
      <g className="tut-pop">
        <rect x="18" y="16" width="264" height="58" rx="10" fill="#0E1A2B" />
        <text x="30" y="36" className="tut-svg-label" fill="#8FB8DE">u/you rode Untracked Powder #5</text>
        <text x="30" y="52" className="tut-svg-label" fill="#F5F8FC">Line IQ 100 · clean line</text>
        <text x="30" y="67" style={{ fontSize: '10px' }}>✨✨❄️✨✨✨✨🪂✨❄️✨✨✨❄️✨✨🏁</text>
      </g>
      {days.map((d, i) => (
        <g key={i} className="tut-pop" style={{ animationDelay: `${0.5 + i * 0.12}s` }}>
          <rect x={30 + i * 26} y="90" width="14" height="14" rx="2" transform={`rotate(45 ${37 + i * 26} 97)`} fill={i < 5 ? '#BFE3FF' : i === 5 ? '#FFB547' : '#2C4468'} />
          <text x={37 + i * 26} y="120" textAnchor="middle" className="tut-svg-label" fill="#A9BDD6" style={{ fontSize: '8px' }}>{d}</text>
        </g>
      ))}
      <text x="216" y="102" className="tut-svg-label tut-pop" fill="#F5F8FC" style={{ animationDelay: '1.4s' }}>6-day streak</text>
      <g className="tut-pop" style={{ animationDelay: '1.7s' }}>
        <rect x="18" y="134" width="142" height="26" rx="13" fill="#8FB8DE" />
        <text x="89" y="151" textAnchor="middle" className="tut-svg-label" fill="#0E1A2B">❄ Patroller · 6-day streak</text>
      </g>
      <g className="tut-pop" style={{ animationDelay: '2.1s' }}>
        <rect x="170" y="134" width="112" height="26" rx="4" fill="#6B4A32" />
        <text x="226" y="151" textAnchor="middle" className="tut-svg-label" fill="#F5F8FC">u/you’s Drop</text>
      </g>
    </svg>
  );
}

type Step = { scene: (p: SceneProps) => ReactNode; kicker: string; title: string; body: ReactNode };

const STEPS: Step[] = [
  {
    scene: SceneDaily, kicker: 'Welcome', title: 'One mountain. One run. Every day.',
    body: <>At midnight UTC fresh snow falls on a brand-new mountain, the same one for everyone on the subreddit. You get <b>one scored run</b> a day.</>,
  },
  {
    scene: SceneDraw, kicker: 'Plan', title: 'Draw your line',
    body: <>Tap a gate at the top, then step down <b>one row at a time</b>: straight, or one across. Drag with your finger or use <b>↙ ↓ ↘</b>. Rings show where you can go next. Reach the lodge and tap <b>Drop in</b>.</>,
  },
  {
    scene: SceneFresh, kicker: 'The twist', title: 'Fresh snow scores most',
    body: <>Every rider before you left tracks, and tracked snow is worth less: <b>fresh ×1</b>, soft ×0.6, chopped ×0.3, tracked out ×0.1. Deep <b>stashes</b> score big. The obvious line gets tracked out, so find the line nobody took.</>,
  },
  {
    scene: SceneCarve, kicker: 'Style', title: 'Carve or fly',
    body: <>Back-to-back S-turns build a <b>carve combo</b>, +50% each, up to ×3.5. Go <b>straight two cells</b> to build speed and jump a cliff for <b>air</b>, then land straight.</>,
  },
  {
    scene: SceneDeadEnd, kicker: 'Read ahead', title: 'Dead ends happen',
    body: <>Trees can box you in. When they do, the game tells you <b>how many steps to undo</b>. Undo is always free and never costs points, but each erased step counts as a rewind. Zero rewinds earns a <b>Clean line</b> badge.</>,
  },
  {
    scene: SceneIQ, kicker: 'Your result', title: 'Line IQ: fair all day',
    body: <>When you drop in, the server finds the <b>best line still open</b> on the snow as you found it. Line IQ is your score ÷ that best possible score. Ride it and you get <b>100, a Perfect Line</b>. Line IQ alone decides your rank, so 00:01 and 23:59 are equally fair.</>,
  },
  {
    scene: SceneDailyLoop, kicker: 'Come back tomorrow', title: 'Ride every day',
    body: <>Share a spoiler-free card to the comments. Keep your <b>streak</b>, climb from Rookie to Legend, and wear your rank as <b>flair</b>. The day’s best rider names <b>tomorrow’s cliff</b>.</>,
  },
];

/** Full walkthrough: shown on a first visit and replayable from How to ride. Skip any time. */
export function Tutorial({ onDone, avatar }: { onDone: () => void; avatar?: string | undefined }) {
  const [i, setI] = useState(0);
  const rider = useMemo<Rider>(() => ({ avatar, reduced: prefersReducedMotion() }), [avatar]);
  const next = useRef<HTMLButtonElement>(null);
  const last = i === STEPS.length - 1;
  const go = useCallback((d: number) => setI((v) => Math.max(0, Math.min(STEPS.length - 1, v + d))), []);

  useEffect(() => { next.current?.focus(); }, [i]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
      else if (e.key === 'ArrowRight') { if (last) onDone(); else go(1); }
      else if (e.key === 'ArrowLeft') go(-1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [onDone, go, last]);

  const step = STEPS[i]!;
  const Scene = step.scene;
  return (
    <div className="intro-wrap tut-wrap" onPointerDown={(e) => e.stopPropagation()}>
      <section className="tut panel" role="dialog" aria-modal="true" aria-labelledby="tut-title">
        <header className="tut-top">
          <span className="label">Tutorial · {i + 1} of {STEPS.length}</span>
          <button className="btn btn-quiet tut-skip" onClick={onDone}>Skip</button>
        </header>
        <div className="tut-stage" key={i}>
          <Scene rider={rider} />
          <p className="label tut-kicker">{step.kicker}</p>
          <h2 id="tut-title" className="display">{step.title}</h2>
          <p className="tut-body">{step.body}</p>
        </div>
        <div className="tut-dots" aria-hidden="true">
          {STEPS.map((_, k) => <i key={k} className={k === i ? 'on' : k < i ? 'done' : ''} />)}
        </div>
        <div className="tut-nav">
          <button className="btn btn-quiet" onClick={() => go(-1)} disabled={i === 0}>Back</button>
          <button ref={next} className="btn btn-primary" onClick={() => (last ? onDone() : go(1))}>{last ? 'Let’s ride' : 'Next'}</button>
        </div>
      </section>
    </div>
  );
}
