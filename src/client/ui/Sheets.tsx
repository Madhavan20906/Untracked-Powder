import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { ArchiveDay, LbRow, StreakRow, WeekRow } from '../../shared/api.ts';
import { CONDITION_LABEL } from '../../shared/daily.ts';
import { api } from '../lib/api.ts';
import { fmt } from '../lib/game.ts';
import { Avatar, Icon } from './bits.tsx';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 5 }}>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 className="display" style={{ margin: 0, fontSize: 28 }}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

export function LeaderboardSheet({ onClose, onPick, rode, isToday }: { onClose: () => void; onPick: (row: LbRow) => void; rode: boolean; isToday: boolean }) {
  const [tab, setTab] = useState<'today' | 'week' | 'streaks'>('today');
  const [rows, setRows] = useState<(LbRow | StreakRow | WeekRow)[] | null>(null);
  useEffect(() => {
    api.leaderboard(tab).then((r) => setRows(r.rows)).catch(() => setRows([]));
  }, [tab]);
  return (
    <Sheet title="Leaderboard" onClose={onClose}>
      <div className="tabs" role="tablist">
        {(['today', 'week', 'streaks'] as const).map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => { setTab(t); setRows(null); }}>{t === 'today' ? 'Today' : t === 'week' ? 'This week' : 'Streaks'}</button>
        ))}
      </div>
      {tab === 'today' && rows?.length ? <p className="label" style={{ margin: '10px 4px 0' }}>Ranked by Line IQ. Equal IQ shares a rank.</p> : null}
      {tab === 'today' && isToday && !rode ? (
        <p className="empty">Today’s scores unlock after your run. Ride first, then see everyone’s Line IQ and lines.</p>
      ) : rows === null ? <p className="empty">Radioing the patrol…</p> : rows.length === 0 ? (
        <p className="empty">{tab === 'today' ? 'No riders yet. The whole mountain is yours.' : tab === 'week' ? 'Nobody on the board this week yet. Every run adds its Line IQ.' : 'No streaks yet. Ride two days in a row to start one.'}</p>
      ) : (
        <ol className="lb">
          {rows.map((row) => {
            const isLb = 'iq' in row;
            const content = (
              <>
                <span className="rank num">#{row.rank}</span>
                <Avatar name={row.u} src={row.a} />
                <span className="who">u/{row.u}{isLb ? <span className="sub num" style={{ display: 'block' }}>{fmt(row.score)} pts</span> : null}</span>
                <span className="val num">{isLb ? `${row.iq}` : 'week' in row ? fmt(row.week) : `${row.streak}d`}</span>
              </>
            );
            return (
              <li key={`${row.rank}-${row.u}`}>
                {isLb && row.line ? (
                  <button className={`row-btn lb-row${row.me ? ' me' : ''}`} onClick={() => onPick(row)} aria-label={`Show u/${row.u}'s line`}>{content}</button>
                ) : (
                  <div className={`lb-row${row.me ? ' me' : ''}`}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}

export function ArchiveSheet({ onClose, onPick, today, onToday }: { onClose: () => void; onPick: (d: ArchiveDay) => void; today: string; onToday?: (() => void) | undefined }) {
  const [days, setDays] = useState<ArchiveDay[] | null>(null);
  useEffect(() => {
    api.archive().then((r) => setDays(r.days.filter((d) => d.dayId !== today))).catch(() => setDays([]));
  }, [today]);
  return (
    <Sheet title="Past mountains" onClose={onClose}>
      <p className="label" style={{ margin: '0 4px 8px' }}>Practice runs score against each day’s tracks. Not ranked, and they leave no tracks.</p>
      {onToday ? (
        <button className="row-btn lb-row" onClick={onToday} style={{ gridTemplateColumns: '1fr auto', marginBottom: 6, background: 'var(--night)' }}>
          <span className="who">Today’s mountain<span className="sub" style={{ display: 'block' }}>Keep trying lines on the snow as it is right now</span></span>
          <span className="val">→</span>
        </button>
      ) : null}
      {days === null ? <p className="empty">Digging out the trail maps…</p> : days.length === 0 ? (
        <p className="empty">Nothing in the archive yet. Yesterday’s mountain lands here tomorrow.</p>
      ) : (
        <ol className="lb">
          {days.map((d) => (
            <li key={d.dayId}>
              <button className="row-btn lb-row" onClick={() => onPick(d)} style={{ gridTemplateColumns: '44px 1fr auto' }}>
                <span className="rank num">#{d.dayNumber}</span>
                <span className="who">{d.name}<span className="sub num" style={{ display: 'block' }}>{d.dayId} · {CONDITION_LABEL[d.condition]} · {fmt(d.riders)} riders</span>{d.bestU ? <span className="sub hof" style={{ display: 'block' }}>Line of the Day · u/{d.bestU} · {d.bestIQ} IQ</span> : null}</span>
                <span className="val num">{d.myIQ !== undefined ? d.myIQ : '—'}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}

const Art = {
  daily: (
    <svg viewBox="0 0 76 64"><rect width="76" height="64" rx="8" fill="#1C2E4A" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={7 + i * 9.4} y="12" width="6" height="6" rx="1" transform={`rotate(45 ${10 + i * 9.4} 15)`} fill={i === 3 ? '#FFB547' : i < 6 ? '#BFE3FF' : '#2C4468'} />)}<rect x="10" y="30" width="56" height="12" rx="4" fill="#8FB8DE" /><text x="38" y="39" textAnchor="middle" fill="#0E1A2B" style={{ font: '700 8px "Barlow Condensed", sans-serif', letterSpacing: '1px' }}>POWDER HOUND</text><text x="38" y="55" textAnchor="middle" fill="#FFB547" style={{ font: '700 7.5px "Barlow Condensed", sans-serif', letterSpacing: '0.5px' }}>U/YOU'S DROP</text></svg>
  ),
  draw: (
    <svg viewBox="0 0 76 64"><rect width="76" height="64" rx="8" fill="#F5F8FC" /><path d="M20 6v8M34 6v8" stroke="#0E1A2B" /><path d="M27 10c0 12 14 14 14 24s-12 12-10 24" stroke="#FF5A1F" strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx="31" cy="58" r="3" fill="#FF5A1F" /></svg>
  ),
  fresh: (
    <svg viewBox="0 0 76 64"><rect width="76" height="64" rx="8" fill="#F5F8FC" /><rect x="6" y="8" width="14" height="48" rx="3" fill="#F5F8FC" stroke="#C9D6E6" /><path d="M13 20l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#8FB8DE" /><rect x="23" y="8" width="14" height="48" rx="3" fill="#C9D6E6" /><rect x="40" y="8" width="14" height="48" rx="3" fill="#A9B8CC" /><rect x="57" y="8" width="14" height="48" rx="3" fill="#8C9BB0" />{[14, 20, 26, 32, 38, 44, 50].map((y) => <path key={y} d={`M58 ${y}h12`} stroke="#F5F8FC" strokeOpacity=".5" />)}</svg>
  ),
  carve: (
    <svg viewBox="0 0 76 64"><rect width="76" height="64" rx="8" fill="#F5F8FC" /><path d="M14 6c14 6 14 10 0 16s0 10 14 16-14 10 0 20" stroke="#FF5A1F" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M50 6v22" stroke="#FF5A1F" strokeWidth="3" strokeLinecap="round" /><rect x="40" y="30" width="22" height="7" fill="#4A4F5A" /><rect x="39" y="28" width="24" height="3" rx="1.5" fill="#fff" stroke="#C9D6E6" /><path d="M50 26q8 9 0 18" stroke="#FF5A1F" strokeWidth="2.5" strokeDasharray="2 4" fill="none" /><path d="M50 46v12" stroke="#FF5A1F" strokeWidth="3" strokeLinecap="round" /></svg>
  ),
  iq: (
    <svg viewBox="0 0 76 64"><rect width="76" height="64" rx="8" fill="#1C2E4A" /><text x="38" y="44" textAnchor="middle" fill="#F5F8FC" style={{ font: '900 34px "Big Shoulders Display", Impact, sans-serif' }}>94</text><text x="38" y="56" textAnchor="middle" fill="#8FB8DE" style={{ font: '700 9px "Barlow Condensed", sans-serif', letterSpacing: '1px' }}>LINE IQ</text></svg>
  ),
};

export function HelpSheet({ onClose, onTutorial }: { onClose: () => void; onTutorial: () => void }) {
  const cards: [ReactNode, string, string][] = [
    [Art.draw, 'Draw your line', 'Drag from a gate at the top down to the lodge to draw your line: one cell per row, straight or one across. Tap Undo to correct your route. Tap Drop in to ride it. Read ahead: trees can box you in.'],
    [Art.fresh, 'Fresh beats tracked', 'Every rider before you leaves tracks. Fresh snow scores full; soft, chopped and tracked-out snow score less. Stashes are deep.'],
    [Art.carve, 'Carve or fly', 'Back-to-back S-turns build a carve combo up to ×3.5. Two straight cells give you the speed to jump a cliff for air.'],
    [Art.iq, 'Chase the Perfect Line', 'Find the best route left on the mountain: seek fresh snow, build carve combos and jump cliffs for air. Your Line IQ is how close you came to the best score possible when you dropped in; 100 is a Perfect Line. Raw points change as the snow gets tracked, so Line IQ decides your rank. Equal IQ means equal rank.'],
    [Art.daily, 'Ride every day', 'Runs and fresh cuts raise your patrol rank, Rookie to Legend, shown as your flair. Keep your streak. The day’s best line names tomorrow’s cliff and stays in the Hall of Fame.'],
  ];
  return (
    <Sheet title="How to ride" onClose={onClose}>
      <button className="btn btn-primary help-tutorial" onClick={onTutorial}>Watch the tutorial</button>
      <div className="help-cards">
        {cards.map(([art, h, p]) => (
          <article key={h} className="help-card">
            {art}
            <div><h3>{h}</h3><p>{p}</p></div>
          </article>
        ))}
      </div>
    </Sheet>
  );
}
