import { CLIFF, ROCK, TREE } from '../../shared/types.ts';
import type { Mountain, Tier } from '../../shared/types.ts';
import { hash32, mulberry32 } from '../../shared/rng.ts';
import { cx, cy } from './layout.ts';
import type { Layout, Pt } from './layout.ts';
import { smoothPath } from './layout.ts';
import { makeCanvas } from './terrain.ts';
import { P, rgba } from './palette.ts';

export type Groove = { cols: number[]; key: string; alpha?: number };

/** Groove points for one rider: cell centres with a per-rider wobble so grooves don't stack exactly. */
export function groovePoints(m: Mountain, L: Layout, cols: readonly number[], key: string): Pt[][] {
  const rng = mulberry32(hash32(key));
  const phase = rng() * Math.PI * 2, amp = L.cw * (0.06 + rng() * 0.1), freq = 0.6 + rng() * 0.6;
  const segs: Pt[][] = [];
  let cur: Pt[] = [];
  cols.forEach((c, r) => {
    if (m.kind[r * m.w + c] === CLIFF) {
      // airborne over the band: end at the take-off lip, resume on the landing
      cur.push({ x: cx(L, c), y: L.y0 + r * L.ch + L.ch * 0.12 });
      segs.push(cur);
      cur = [];
      return;
    }
    cur.push({ x: cx(L, c) + Math.sin(r * freq + phase) * amp, y: cy(L, r) + (cur.length === 0 && r > 0 ? -L.ch * 0.1 : 0) });
  });
  cur.push({ x: cur[cur.length - 1]?.x ?? 0, y: L.y0 + m.h * L.ch + L.ch * 0.2 });
  segs.push(cur);
  return segs.filter((s) => s.length > 1);
}

/** Two parallel ski grooves along a smooth path. */
export function strokeGroove(ctx: CanvasRenderingContext2D, segs: Pt[][], L: Layout, color: string, width: number): void {
  const off = Math.max(1.4, L.cw * 0.05);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of [-off, off]) {
    ctx.beginPath();
    for (const seg of segs) smoothPath(ctx, seg.map((p) => ({ x: p.x + s, y: p.y })));
    ctx.stroke();
  }
}

export const grooveAlpha = (n: number): number => Math.max(0.07, Math.min(0.32, 2.4 / (n + 6)));

/** Snow-condition layer: tier textures per cell + every recent rider's grooves. Redrawn when data changes. */
export function renderTracks(m: Mountain, L: Layout, dpr: number, tiers: readonly Tier[], grooves: readonly Groove[]): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(L, dpr);
  const { cw, ch } = L;
  const rng = mulberry32(hash32(`${m.dayId}:tex`));
  // packed-snow tint as a smooth field (tiny image, bilinear upscale) so it reads as snow, not tiles
  const tint = document.createElement('canvas');
  tint.width = m.w;
  tint.height = m.h;
  const tctx = tint.getContext('2d');
  if (tctx) {
    const img = tctx.createImageData(m.w, m.h);
    const alphaFor = [0, 0.1, 0.22, 0.36];
    for (let i = 0; i < m.w * m.h; i++) {
      const k = m.kind[i];
      const a = k === TREE || k === ROCK || k === CLIFF ? 0 : alphaFor[tiers[i] ?? 0] ?? 0;
      img.data[i * 4] = 122; img.data[i * 4 + 1] = 140; img.data[i * 4 + 2] = 166; img.data[i * 4 + 3] = Math.round(a * 255);
    }
    tctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tint, L.x0, L.y0, m.w * cw, m.h * ch);
  }
  for (let r = 0; r < m.h; r++) {
    for (let c = 0; c < m.w; c++) {
      const i = r * m.w + c;
      const k = m.kind[i];
      if (k === TREE || k === ROCK || k === CLIFF) continue;
      const t = tiers[i] ?? 0;
      const x = L.x0 + c * cw, y = L.y0 + r * ch;
      if (t === 0) {
        // fresh: a few sparkle points
        // one quiet sparkle per fresh cell (two read as noise on phones)
        const sx = x + cw * (0.2 + rng() * 0.6), sy = y + ch * (0.2 + rng() * 0.6), sr = 1.4 + rng() * 1.1;
        rng(); rng(); rng();
        sparkle(ctx, sx, sy, sr, 0.6);
        continue;
      }
      // texture per tier (colour-blind safe): soft = nothing extra, chopped = crosshatch, tracked out = corduroy
      if (t === 1) continue;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x + cw / 2, y + ch / 2, cw * 0.36, ch * 0.34, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.lineWidth = 1;
      if (t === 2) {
        ctx.strokeStyle = 'rgba(52, 74, 104, 0.1)';
        for (let d = -ch; d < cw + ch; d += 6) {
          ctx.beginPath();
          ctx.moveTo(x + d, y);
          ctx.lineTo(x + d - ch * 0.5, y + ch);
          ctx.moveTo(x + d - ch * 0.5, y);
          ctx.lineTo(x + d, y + ch);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = 'rgba(245, 248, 252, 0.4)';
        for (let yy = y + 1.5; yy < y + ch; yy += 3) {
          ctx.beginPath();
          ctx.moveTo(x, yy);
          ctx.lineTo(x + cw, yy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  const a = grooveAlpha(grooves.length);
  for (const g of grooves) {
    strokeGroove(ctx, groovePoints(m, L, g.cols, g.key), L, `rgba(52, 74, 104, ${a * (g.alpha ?? 1)})`, Math.max(1, cw * 0.028));
  }
  return canvas;
}

export function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 2);
  ctx.quadraticCurveTo(x, y, x + r * 2, y);
  ctx.quadraticCurveTo(x, y, x, y + r * 2);
  ctx.quadraticCurveTo(x, y, x - r * 2, y);
  ctx.quadraticCurveTo(x, y, x, y - r * 2);
  ctx.fill();
  ctx.fillStyle = rgba(P.glacier, a * 0.6);
  ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
}
