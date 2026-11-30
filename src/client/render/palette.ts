// Vintage alpine poster palette. Mirrors styles/tokens.css.
export const P = {
  night: '#0E1A2B',
  dusk: '#1C2E4A',
  glacier: '#8FB8DE',
  snow: '#F5F8FC',
  snowShade: '#DCE5F0',
  soft: '#C9D6E6',
  chopped: '#A9B8CC',
  packed: '#8C9BB0',
  pine: '#1F3A33',
  pineLight: '#2E5446',
  rock: '#4A4F5A',
  patrol: '#FF5A1F',
  lodge: '#FFB547',
  stash: '#BFE3FF',
  danger: '#E5484D',
  wood: '#5A3E2B',
  woodDark: '#3B281C',
  groove: 'rgba(52, 74, 104, 1)',
} as const;

export const TIER_COLORS = [P.snow, P.soft, P.chopped, P.packed] as const;

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function mix(a: string, b: string, t: number): [number, number, number] {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round((((x >> s) & 255) * (1 - t)) + (((y >> s) & 255) * t));
  return [ch(16), ch(8), ch(0)];
}
