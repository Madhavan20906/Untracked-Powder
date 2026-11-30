import type { Mountain } from '../../shared/types.ts';

/** Maps mountain cells to CSS pixels. Cells may be wider than tall: the slope reads foreshortened. */
export type Layout = {
  w: number;
  h: number;
  cw: number;
  ch: number;
  /** left edge of column 0 */
  x0: number;
  /** top edge of row 0 */
  y0: number;
  W: number;
  H: number;
};

export type Insets = { top: number; bottom: number; left?: number; right?: number };

/** Sky band above row 0 and lodge run-out below the last row, in cell heights. */
export const SKY_ROWS = 2.3;
export const LODGE_ROWS = 2.1;

export function fitLayout(m: Mountain, w: number, h: number, inset: Insets): Layout {
  const left = inset.left ?? 0, right = inset.right ?? 0;
  const availW = Math.max(100, w - left - right);
  const availH = Math.max(100, h - inset.top - inset.bottom);
  // the sky can tuck under a top HUD, so only part of it needs to fit
  let ch = availH / (m.h + LODGE_ROWS + 0.9);
  let cw = Math.min(availW / (m.w + 0.6), ch * 1.45);
  ch = Math.min(ch, cw * 1.05);
  cw = Math.max(cw, 24);
  const x0 = left + (availW - cw * m.w) / 2;
  const used = ch * (m.h + LODGE_ROWS);
  const y0 = Math.max(inset.top + ch * 0.9, inset.top + (availH - used) / 2 + ch * 0.45);
  return { w, h, cw, ch, x0, y0, W: m.w, H: m.h };
}

export const cx = (L: Layout, c: number): number => L.x0 + (c + 0.5) * L.cw;
export const cy = (L: Layout, r: number): number => L.y0 + (r + 0.5) * L.ch;

/** Screen point → fractional cell coords (col centred on integers, row floor = row). */
export const toCell = (L: Layout, x: number, y: number): { c: number; r: number } => ({
  c: (x - L.x0) / L.cw - 0.5,
  r: (y - L.y0) / L.ch,
});

export type Pt = { x: number; y: number };

/** Smooth path through points (Catmull-Rom → cubic Bézier). */
export function smoothPath(ctx: CanvasRenderingContext2D | Path2D, pts: readonly Pt[], tension = 0.5): void {
  if (pts.length === 0) return;
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  if (pts.length === 1) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    const k = tension / 3;
    ctx.bezierCurveTo(p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k, p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k, p2.x, p2.y);
  }
}

/** Point at parameter t (0..1) along the Catmull-Rom curve through pts, plus heading. */
export function curveAt(pts: readonly Pt[], t: number): Pt & { dx: number } {
  const n = pts.length - 1;
  if (n <= 0) return { ...(pts[0] ?? { x: 0, y: 0 }), dx: 0 };
  const f = Math.max(0, Math.min(n - 1e-6, t * n));
  const i = Math.floor(f), u = f - i;
  const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  const dcr = (a: number, b: number, c: number, d: number) =>
    0.5 * ((-a + c) + 2 * (2 * a - 5 * b + 4 * c - d) * u + 3 * (-a + 3 * b - 3 * c + d) * u * u);
  return { x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), dx: dcr(p0.x, p1.x, p2.x, p3.x) };
}
