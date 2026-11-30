/** Line <-> compact string: one base-36 char per row ("44345..."). */
export const encodeLine = (cols: readonly number[]): string => cols.map((c) => c.toString(36)).join('');

export function decodeLine(s: unknown, w: number, h: number): number[] | null {
  if (typeof s !== 'string' || s.length !== h || !/^[0-9a-z]+$/.test(s)) return null;
  const cols = [...s].map((ch) => parseInt(ch, 36));
  return cols.every((c) => c >= 0 && c < w) ? cols : null;
}

/** Validates a client-sent cols array (trust boundary). */
export function parseCols(v: unknown, w: number, h: number): number[] | null {
  if (!Array.isArray(v) || v.length !== h) return null;
  const out: number[] = [];
  for (const x of v) {
    if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x >= w) return null;
    out.push(x);
  }
  return out;
}

/** Per-row emoji for the spoiler-free share card. */
export const SHARE_EMOJI = { fresh: '✨', soft: '❄️', chopped: '🌫️', tracked: '🟫', air: '🪂', finish: '🏁' } as const;
