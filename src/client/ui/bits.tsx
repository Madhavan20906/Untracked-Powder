import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { DayIQ } from '../../shared/api.ts';
import { initials } from '../lib/game.ts';

/** UNTRACKED POWDER with two ski grooves carving under the letters. */
export function Wordmark({ size = 22, tone = 'light' }: { size?: number; tone?: 'light' | 'dark' }) {
  const fill = tone === 'light' ? '#F5F8FC' : '#0E1A2B';
  const w = size * 10.25;
  return (
    <svg width={w} height={size * 1.44} viewBox="0 0 256 36" role="img" aria-label="Untracked Powder">
      <text x="0" y="24" fill={fill} style={{ font: '900 28px "Big Shoulders Display", Impact, sans-serif', letterSpacing: '0.5px' }}>
        UNTRACKED POWDER
      </text>
      <path d="M2 30 C 64 27, 111 34, 165 30 S 236 28, 254 27" stroke="#FF5A1F" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M2 33.5 C 64 30.5, 111 37.5, 165 33.5 S 236 31.5, 254 30.5" stroke="#FF5A1F" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Avatar({ name, src, size = 32 }: { name: string; src?: string | undefined; size?: number }) {
  const [ok, setOk] = useState(Boolean(src));
  return (
    <span className="avatar" style={{ width: size, height: size }} aria-hidden="true">
      {src && ok ? <img src={src} alt="" onError={() => setOk(false)} /> : initials(name)}
    </span>
  );
}

/** Counts up from 0 over `ms` (instant with reduced motion). */
export function CountUp({ value, ms = 700, reduced }: { value: number; ms?: number; reduced: boolean }) {
  const [v, setV] = useState(reduced ? value : 0);
  const raf = useRef(0);
  useEffect(() => {
    if (reduced) return;
    const t0 = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      setV(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, ms, reduced]);
  return <>{(reduced ? value : v).toLocaleString('en-US')}</>;
}

const paths: Record<string, ReactNode> = {
  sound: <path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" fill="currentColor" />,
  mute: <path d="M4 9v6h4l5 4V5L8 9H4zm12.6 3 2.7-2.7-1.3-1.3-2.7 2.7-2.7-2.7-1.3 1.3 2.7 2.7-2.7 2.7 1.3 1.3 2.7-2.7 2.7 2.7 1.3-1.3z" fill="currentColor" />,
  help: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 16h-2v-2h2v2zm2.1-7.7-.9.9c-.7.7-1.2 1.3-1.2 2.8h-2v-.5c0-1.1.5-2.1 1.2-2.8l1.2-1.3c.4-.4.6-.9.6-1.4a2 2 0 0 0-4 0H8a4 4 0 1 1 8 0c0 .9-.4 1.7-.9 2.3z" fill="currentColor" />,
  close: <path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z" fill="currentColor" />,
  undo: <path d="M12.5 8c-2.6 0-5 1-6.9 2.6L2 7v9h9l-3.6-3.6A8 8 0 0 1 20.2 16l2.4-.8A10.5 10.5 0 0 0 12.5 8z" fill="currentColor" />,
  trophy: <path d="M18 2H6v2H2v3a4 4 0 0 0 4 4h.3A6 6 0 0 0 11 14.9V18H7v2h10v-2h-4v-3.1a6 6 0 0 0 4.7-3.9h.3a4 4 0 0 0 4-4V4h-4V2zM4 7V6h2v3a2 2 0 0 1-2-2zm16 0a2 2 0 0 1-2 2V6h2v1z" fill="currentColor" />,
};

export function Icon({ name }: { name: keyof typeof paths | string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

/** The last 7 days as a chain: ridden = ice, perfect = gold, today unridden = open. */
export function WeekChain({ history }: { history: DayIQ[] }) {
  const ridden = history.filter((d) => d.iq !== null).length;
  return (
    <span className="week-chain" role="img" aria-label={`Rode ${ridden} of the last 7 days`}>
      {history.map((d, i) => {
        const wd = 'SMTWTFS'[new Date(`${d.dayId}T00:00:00Z`).getUTCDay()];
        const cls = d.iq === null ? (i === history.length - 1 ? 'open' : 'miss') : d.iq >= 100 ? 'gold' : 'on';
        return (
          <span key={d.dayId} className={`wc-day ${cls}`} title={d.iq === null ? d.dayId : `${d.dayId}: ${d.iq} IQ`}>
            <span className="wc-gem" />
            <span className="wc-wd">{wd}</span>
          </span>
        );
      })}
    </span>
  );
}
