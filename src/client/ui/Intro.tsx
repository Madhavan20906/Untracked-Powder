import { useEffect, useRef } from 'react';

/** One-time, one-screen primer: the whole game in three lines plus a key to the snow. */
export function Intro({ onDone }: { onDone: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') onDone(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onDone]);
  return (
    <div className="intro-wrap" onPointerDown={(e) => e.stopPropagation()}>
      <section className="intro panel" role="dialog" aria-modal="true" aria-labelledby="intro-title">
        <p className="label">One run a day</p>
        <h2 id="intro-title" className="display">Find the line nobody took</h2>
        <ol className="intro-steps">
          <li>
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 4v6M28 4v6" stroke="#0E1A2B" strokeWidth="2" /><path d="M20 10c0 8 9 8 9 15s-9 6-9 12" stroke="#FF5A1F" strokeWidth="3.5" fill="none" strokeLinecap="round" /></svg>
            <span><b>Draw your line.</b> Drag from a flag at the top down to the lodge.</span>
          </li>
          <li>
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 6l2.5 7.5L30 16l-7.5 2.5L20 26l-2.5-7.5L10 16l7.5-2.5z" fill="#8FB8DE" /><ellipse cx="20" cy="33" rx="12" ry="4" fill="#BFE3FF" /></svg>
            <span><b>Fresh snow scores most.</b> Everyone before you left tracks. Avoid them.</span>
          </li>
          <li>
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 5c10 4 10 7 0 11s0 7 10 11" stroke="#FF5A1F" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M30 4v14" stroke="#FFB547" strokeWidth="3" strokeLinecap="round" /><path d="M30 18q6 7 0 14" stroke="#FFB547" strokeWidth="2.5" strokeDasharray="2 3" fill="none" /></svg>
            <span><b>Zig-zag for a combo,</b> or go straight 2 cells to jump the cliff.</span>
          </li>
        </ol>
        <div className="intro-key" aria-label="Snow key">
          <span><i style={{ background: '#F5F8FC' }} />Fresh</span>
          <span><i style={{ background: '#C9D6E6' }} />Soft</span>
          <span><i style={{ background: '#A9B8CC' }} />Chopped</span>
          <span><i style={{ background: '#8C9BB0' }} />Tracked</span>
          <span><i style={{ background: '#BFE3FF', boxShadow: '0 0 6px #BFE3FF' }} />Stash</span>
        </div>
        <button ref={btn} className="btn btn-primary" onClick={onDone}>Got it</button>
      </section>
    </div>
  );
}
