import { describe, expect, it } from 'vitest';
import { iqTrend, needText, rankFor } from '../src/shared/progress.ts';

const s = (runs: number, freshCutsTotal: number, perfects = 0) => ({ runs, freshCutsTotal, perfects });

describe('patrol ranks', () => {
  it('climbs with runs and fresh cuts together', () => {
    expect(rankFor(s(0, 0)).rank.name).toBe('Rookie');
    expect(rankFor(s(3, 14)).rank.name).toBe('Rookie'); // runs met, cuts not
    expect(rankFor(s(3, 15)).rank.name).toBe('Patroller');
    expect(rankFor(s(14, 100)).rank.name).toBe('Powder Hound');
    expect(rankFor(s(40, 400)).rank.name).toBe('Powder Hound'); // Legend needs a Perfect Line
    expect(rankFor(s(30, 250, 1)).rank.name).toBe('Legend');
    expect(rankFor(s(30, 250, 1)).next).toBeNull();
  });
  it('says what is left', () => {
    expect(needText(rankFor(s(1, 10)).need)).toBe('2 more runs · 5 more fresh cuts');
    expect(needText(rankFor(s(29, 300)).need)).toBe('1 more run · a Perfect Line');
    expect(needText(null)).toBe('');
  });
});

describe('iq trend', () => {
  const day = (i: number, iq: number | null) => ({ dayId: `2026-12-${String(i + 1).padStart(2, '0')}`, iq });
  it('compares this week to last week', () => {
    const h = [...Array.from({ length: 7 }, (_, i) => day(i, 70)), ...Array.from({ length: 7 }, (_, i) => day(i + 7, i % 2 ? null : 80))];
    expect(iqTrend(h)).toEqual({ avg: 80, delta: 10 });
  });
  it('handles no history', () => {
    expect(iqTrend([])).toBeNull();
    expect(iqTrend([day(0, null), day(1, 90)])).toEqual({ avg: 90, delta: null });
  });
});
