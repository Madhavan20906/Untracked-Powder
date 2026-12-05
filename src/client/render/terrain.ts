import { CLIFF, ROCK, STASH, TREE } from '../../shared/types.ts';
import type { Mountain } from '../../shared/types.ts';
import { hash32, mulberry32 } from '../../shared/rng.ts';
import type { Rng } from '../../shared/rng.ts';
import { canStart } from '../../shared/rules.ts';
import { skyFor } from '../../shared/daily.ts';
import type { Sky } from '../../shared/daily.ts';
import { cx, cy, LODGE_ROWS } from './layout.ts';
import type { Layout } from './layout.ts';
import { mix, P, rgba } from './palette.ts';

export type SignRect = { x: number; y: number; w: number; h: number; text: string };
export type Terrain = { canvas: HTMLCanvasElement; sign: SignRect | null; lodge: { x: number; y: number; w: number } };

export const SIGN_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

export function makeCanvas(L: Layout, dpr: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(L.w * dpr);
  canvas.height = Math.round(L.h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  ctx.scale(dpr, dpr);
  return { canvas, ctx };
}

type Drawable = { y: number; draw: () => void };

/** Backdrop per bluebird sky: sky gradient, sun or moon, distant ranges, off-piste snow. The ridable field is never tinted. */
/** wash tints the sky; ambient is a faint, uniform light over the whole scene (small enough that tier contrast holds). */
type Look = { sky: string[]; orb: string; glow: string; orbY: number; ranges: [number, string, string][]; slope: [string, string]; wash?: string; ambient?: string };
const LOOKS: Record<Sky, Look> = {
  midday: {
    sky: ['#0E1A2B', '#24446E', '#6E9BC9', '#C4DAEE'], orb: '#FFF8EA', glow: 'rgba(255, 246, 226, 0.55)', orbY: 0.32,
    ranges: [[0.8, '#7FA3C9', 'rgba(240,246,252,0.9)'], [0.5, '#4E6F98', 'rgba(245,248,252,0.95)']], slope: ['#C6D5E6', '#B7C8DC'],
  },
  golden: {
    sky: ['#1B2A4A', '#4A5C8C', '#E0A06C', '#F6D7A6'], orb: '#FFE3A8', glow: 'rgba(255, 210, 140, 0.6)', orbY: 0.62,
    ranges: [[0.8, '#A48F9E', 'rgba(255,236,208,0.92)'], [0.5, '#6E6A8C', 'rgba(255,240,222,0.95)']], slope: ['#D3D2DC', '#BFC5D6'],
    wash: 'rgba(255, 186, 110, 0.10)', ambient: 'rgba(255, 170, 90, 0.07)',
  },
  dusk: {
    sky: ['#120F2A', '#3B2E5E', '#A8607E', '#E9A48F'], orb: '#FFC9AE', glow: 'rgba(255, 170, 150, 0.5)', orbY: 0.8,
    ranges: [[0.8, '#73628F', 'rgba(242,214,230,0.86)'], [0.5, '#4A4472', 'rgba(246,226,236,0.9)']], slope: ['#C9C6DC', '#B3B4CE'],
    wash: 'rgba(190, 120, 170, 0.10)', ambient: 'rgba(150, 90, 170, 0.07)',
  },
  night: {
    sky: ['#040914', '#0A1730', '#16305A', '#2C4C78'], orb: '#EEF3FF', glow: 'rgba(196, 218, 255, 0.35)', orbY: 0.3,
    ranges: [[0.8, '#2E4566', 'rgba(205,220,240,0.78)'], [0.5, '#22385A', 'rgba(215,228,245,0.86)']], slope: ['#A9BBD2', '#98ABC5'],
    wash: 'rgba(40, 70, 130, 0.12)', ambient: 'rgba(30, 60, 130, 0.10)',
  },
};

/** Night sky: fixed stars and two faint aurora ribbons, all seeded so the feed card and game match. */
function nightSky(ctx: CanvasRenderingContext2D, L: Layout, rng: Rng, skyBottom: number): void {
  for (let i = 0; i < 90; i++) {
    const x = rng() * L.w, y = rng() * skyBottom * 0.95, r = rng() < 0.12 ? 1.4 : 0.8;
    ctx.fillStyle = `rgba(235, 242, 255, ${(0.35 + rng() * 0.6).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [y0, hue, a] of [[0.18, 'rgba(110, 255, 196,', 0.16], [0.32, 'rgba(120, 190, 255,', 0.12]] as const) {
    const y = skyBottom * y0;
    const g = ctx.createLinearGradient(0, y - skyBottom * 0.16, 0, y + skyBottom * 0.16);
    g.addColorStop(0, `${hue} 0)`);
    g.addColorStop(0.5, `${hue} ${a})`);
    g.addColorStop(1, `${hue} 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-10, y);
    const k = rng() * 0.2;
    ctx.bezierCurveTo(L.w * (0.25 + k), y - skyBottom * 0.22, L.w * (0.6 - k), y + skyBottom * 0.22, L.w + 10, y - skyBottom * 0.05);
    ctx.lineTo(L.w + 10, y + skyBottom * 0.14);
    ctx.bezierCurveTo(L.w * 0.6, y + skyBottom * 0.34, L.w * 0.3, y - skyBottom * 0.08, -10, y + skyBottom * 0.14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Static mountain art, drawn once per mountain + size. */
export function renderTerrain(m: Mountain, L: Layout, dpr: number, signName: string): Terrain {
  const { canvas, ctx } = makeCanvas(L, dpr);
  const rng = mulberry32(hash32(`${m.dayId}:${m.attempt}:art`));
  const { cw, ch } = L;
  const top = L.y0, bot = L.y0 + L.H * ch, left = L.x0, right = L.x0 + L.W * cw;
  const storm = m.condition === 'storm', big = m.condition === 'big';
  const look = LOOKS[skyFor(m.dayId) ?? 'midday'];
  const crest = top - ch * 0.32;

  // ── sky
  const sky = ctx.createLinearGradient(0, 0, 0, crest + ch);
  const skyStops = storm
    ? ['#2E3B4E', '#56677D', '#8E9DB2', '#BAC6D6']
    : big
      ? ['#15233B', '#3F4F7E', '#C98E93', '#F3C9BC']
      : look.sky;
  skyStops.forEach((s, i) => sky.addColorStop(i / 3, s));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, L.w, crest + ch * 1.2);
  if (!storm && !big && look === LOOKS.night) nightSky(ctx, L, mulberry32(hash32(`${m.dayId}:stars`)), crest);

  if (!storm) {
    const sx = L.w * 0.44, sy = Math.max(ch * 0.5, crest * (big ? 0.32 : look.orbY)), sr = ch * 0.42;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 4);
    const glowColor = big ? 'rgba(255, 246, 226, 0.55)' : look.glow;
    glow.addColorStop(0, glowColor);
    glow.addColorStop(1, glowColor.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = glow;
    ctx.fillRect(sx - sr * 4, sy - sr * 4, sr * 8, sr * 8);
    ctx.fillStyle = big ? '#FFE2C8' : look.orb;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // ── distant ranges (two parallax layers, snow-capped)
  const skyH = Math.max(ch * 0.8, crest);
  const ranges: [number, string, string][] = storm
    ? [[0.75, '#7F8EA3', 'rgba(220,228,238,0.75)'], [0.45, '#66778E', 'rgba(230,236,244,0.85)']]
    : big
      ? [[0.8, '#8C8BB0', 'rgba(255,214,204,0.9)'], [0.5, '#5D6690', 'rgba(255,232,224,0.95)']]
      : look.ranges;
  for (const [hScale, body, cap] of ranges) {
    const pts: { x: number; y: number }[] = [];
    const n = 7 + Math.floor(rng() * 4);
    for (let i = -1; i <= n + 1; i++) {
      const x = (i / n) * L.w + (rng() - 0.5) * (L.w / n) * 0.6;
      const peak = i % 2 === 0;
      pts.push({ x, y: crest + ch * 0.4 - (peak ? (0.55 + rng() * 0.45) : (0.15 + rng() * 0.25)) * skyH * hScale });
    }
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-10, crest + ch * 2);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(L.w + 10, crest + ch * 2);
    ctx.closePath();
    ctx.fill();
    // snow caps: from each summit, down both flanks a little, ragged lower edge
    ctx.fillStyle = cap;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1]!, p = pts[i]!, b = pts[i + 1]!;
      if (p.y > a.y || p.y > b.y) continue;
      const t = 0.32 + rng() * 0.12;
      const la = { x: p.x + (a.x - p.x) * t, y: p.y + (a.y - p.y) * t };
      const lb = { x: p.x + (b.x - p.x) * t, y: p.y + (b.y - p.y) * t };
      ctx.beginPath();
      ctx.moveTo(la.x, la.y);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(lb.x, lb.y);
      const steps = 4;
      for (let s = 1; s < steps; s++) {
        const u = 1 - s / steps;
        ctx.lineTo(la.x + (lb.x - la.x) * u + (rng() - 0.5) * cw * 0.15, Math.max(la.y, lb.y) + (rng() * 0.5) * ch * 0.35);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  if (big) {
    const glowBand = ctx.createLinearGradient(0, crest - skyH, 0, crest + ch * 4);
    glowBand.addColorStop(0, 'rgba(255,179,167,0)');
    glowBand.addColorStop(0.6, 'rgba(255,179,167,0.12)');
    glowBand.addColorStop(1, 'rgba(255,179,167,0)');
    ctx.fillStyle = glowBand;
    ctx.fillRect(0, 0, L.w, crest + ch * 4);
  }

  // ── mountain body: summit crest with shoulders falling away on both sides
  const slopeTop = storm ? '#B9C6D6' : big ? '#C6D5E6' : look.slope[0];
  const body = ctx.createLinearGradient(0, crest, 0, L.h);
  body.addColorStop(0, slopeTop);
  body.addColorStop(1, storm ? '#AEBBCC' : big ? '#B7C8DC' : look.slope[1]);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-10, crest + ch * 3.2);
  ctx.lineTo(left - cw * 1.6, crest + ch * 1.1);
  ctx.quadraticCurveTo(left - cw * 0.6, crest + ch * 0.1, left, crest + ch * 0.05);
  const crestPts = 10;
  for (let i = 1; i <= crestPts; i++) {
    const x = left + ((right - left) * i) / crestPts;
    const bump = Math.sin((i / crestPts) * Math.PI) * ch * 0.18 + (rng() - 0.5) * ch * 0.08;
    ctx.lineTo(x, crest - bump);
  }
  ctx.quadraticCurveTo(right + cw * 0.6, crest + ch * 0.1, right + cw * 1.6, crest + ch * 1.1);
  ctx.lineTo(L.w + 10, crest + ch * 3.2);
  ctx.lineTo(L.w + 10, L.h + 10);
  ctx.lineTo(-10, L.h + 10);
  ctx.closePath();
  ctx.fill();

  // shoulders fall into shadow toward the edges
  for (const side of [-1, 1]) {
    const edge = side < 0 ? 0 : L.w;
    const inner = side < 0 ? left - cw * 0.2 : right + cw * 0.2;
    const g = ctx.createLinearGradient(edge, 0, inner, 0);
    g.addColorStop(0, 'rgba(28, 46, 74, 0.32)');
    g.addColorStop(1, 'rgba(28, 46, 74, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(edge, inner), crest, Math.abs(inner - edge), L.h - crest);
  }

  // ── the ridable snow field: tiny colour image, smoothly upscaled
  const gw = L.W + 2, gh = L.H + 3;
  const field = document.createElement('canvas');
  field.width = gw;
  field.height = gh;
  const fctx = field.getContext('2d');
  if (fctx) {
    const img = fctx.createImageData(gw, gh);
    const edge = mix(slopeTop, slopeTop, 0);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const r = y - 1, c = x - 1;
      let col: [number, number, number];
      if (c < 0 || c >= L.W || r < 0) col = edge;
      else if (r >= L.H) col = mix(P.snowShade, P.snow, 0.8);
      else {
        const i = r * L.W + c;
        const s = m.shade[i] ?? 0.5;
        const d = m.depth[i] ?? 1;
        const lift = d >= 2 ? 0.72 + 0.28 * s : 0.3 + 0.35 * s;
        col = mix(P.snowShade, P.snow, Math.min(1, lift));
        if (s < 0.25) col = mix(`#${col.map((v) => v.toString(16).padStart(2, '0')).join('')}`, P.glacier, 0.12);
      }
      const o = (y * gw + x) * 4;
      img.data[o] = col[0];
      img.data[o + 1] = col[1];
      img.data[o + 2] = col[2];
      img.data[o + 3] = 255;
    }
    fctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath();
    ctx.moveTo(left - cw * 0.35, crest + ch * 0.12);
    for (let i = 0; i <= crestPts; i++) ctx.lineTo(left + ((right - left) * i) / crestPts, crest + ch * 0.12 - Math.sin((i / crestPts) * Math.PI) * ch * 0.12);
    ctx.lineTo(right + cw * 0.35, crest + ch * 0.12);
    // wobbly, feathered sides: the bilinear edge ring blends into the shoulders, no hard box
    const yEnd = bot + ch * LODGE_ROWS + ch;
    for (let y = crest + ch * 0.6; y < yEnd; y += ch * 0.7) ctx.lineTo(right + cw * (0.75 + rng() * 0.2), y);
    ctx.lineTo(right + cw * 0.9, yEnd);
    ctx.lineTo(left - cw * 0.9, yEnd);
    for (let y = yEnd - ch * 0.7; y > crest + ch * 0.6; y -= ch * 0.7) ctx.lineTo(left - cw * (0.75 + rng() * 0.2), y);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(field, 0.5, 0.5, gw - 1, gh - 1, left - cw * 0.5, top - ch * 0.5, cw * (gw - 1), ch * (gh - 1));
    ctx.restore();
  }

  // the day's light over everything outside the ridable field's own colours (golden, dusk and night tint the air)
  if (!storm && !big && look.wash) {
    ctx.fillStyle = look.wash;
    ctx.fillRect(0, 0, L.w, crest + ch * 1.2);
  }

  // sun from the upper left
  const light = ctx.createLinearGradient(left, top, right, bot);
  light.addColorStop(0, 'rgba(255,255,255,0.22)');
  light.addColorStop(0.5, 'rgba(255,255,255,0)');
  light.addColorStop(1, 'rgba(70,100,150,0.10)');
  ctx.fillStyle = light;
  ctx.fillRect(0, crest, L.w, L.h - crest);
  if (!storm && !big && look.ambient) {
    ctx.fillStyle = look.ambient;
    ctx.fillRect(0, 0, L.w, L.h);
  }

  // boundary ridges: soft, hand-drawn edges so the play area reads as terrain, not a box
  for (const side of [-1, 1]) {
    for (const [off, a] of [[0.12, 0.22], [0.42, 0.1]] as const) {
      ctx.strokeStyle = `rgba(28, 46, 74, ${a})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const x = side < 0 ? left - cw * off : right + cw * off;
      ctx.moveTo(x, crest + ch * 0.2);
      for (let y = crest + ch * 0.2; y < bot + ch * 1.4; y += ch * 0.5) ctx.lineTo(x + (rng() - 0.5) * cw * 0.12 + side * (y - top) * 0.004, y);
      ctx.stroke();
    }
  }

  // hand-drawn fall-line hatching
  ctx.lineCap = 'round';
  for (let i = 0; i < L.W * L.H * 0.9; i++) {
    const x = left + rng() * (right - left), y = top + rng() * (bot - top);
    const len = cw * (0.15 + rng() * 0.22);
    const a = 0.05 + rng() * 0.05;
    if (i % 3) continue; // sparse texture: readability on small screens beats decoration
    ctx.strokeStyle = `rgba(110, 138, 176, ${a})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.3, y + len * 0.4, x + len * 0.1, y + len);
    ctx.stroke();
  }
  // grain
  const grains = Math.floor((L.w * (L.h - crest)) / 38);
  for (let i = 0; i < grains; i++) {
    const x = rng() * L.w, y = crest + rng() * (L.h - crest);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(28,46,74,0.045)' : 'rgba(255,255,255,0.35)';
    ctx.fillRect(x, y, 1, 1);
  }

  // ── objects, painted back to front
  const items: Drawable[] = [];
  const unit = Math.min(cw, ch * 1.2);

  // decorative forest on the shoulders, thicker toward the treeline
  for (const side of [-1, 1]) {
    const room = side < 0 ? left - cw * 0.35 : L.w - right - cw * 0.35;
    if (room < cw * 0.3) continue;
    for (let y = crest + ch * 1.4; y < L.h + ch; y += ch * 0.34) {
      const density = Math.min(1, (y - crest) / (ch * 6));
      if (rng() > 0.25 + density * 0.6) continue;
      const x = side < 0 ? rng() * room : right + cw * 0.35 + rng() * room;
      const s = 0.55 + density * 0.45 + rng() * 0.2;
      const yy = y, xx = x, seed = rng();
      items.push({ y: yy, draw: () => pine(ctx, xx, yy, ch * 1.05 * s, unit * 0.62 * s, mulberry32(Math.floor(seed * 1e9))) });
    }
  }

  for (let r = 0; r < m.h; r++) {
    for (let c = 0; c < m.w; c++) {
      const k = m.kind[r * m.w + c];
      const x = cx(L, c), y = cy(L, r);
      if (k === TREE) {
        const n = 2 + Math.floor(rng() * 3);
        for (let t = 0; t < n; t++) {
          const px = x + (rng() - 0.5) * cw * 0.72;
          const py = y - ch * 0.05 + rng() * ch * 0.48;
          const s = 0.82 + rng() * 0.38;
          const seed = rng();
          items.push({ y: py, draw: () => pine(ctx, px, py, ch * 1.12 * s, unit * 0.6 * s, mulberry32(Math.floor(seed * 1e9))) });
        }
      } else if (k === ROCK) {
        const seed = rng();
        items.push({ y: y + ch * 0.2, draw: () => rock(ctx, x, y + ch * 0.06, unit * 0.36, mulberry32(Math.floor(seed * 1e9))) });
      } else if (k === STASH) {
        items.push({ y: y - ch * 0.4, draw: () => stash(ctx, x, y, cw, ch) });
      }
    }
  }

  // cliff bands: contiguous CLIFF cells per row
  let sign: SignRect | null = null;
  let signPlaced = false;
  for (let r = 0; r < m.h; r++) {
    let c = 0;
    while (c < m.w) {
      if (m.kind[r * m.w + c] !== CLIFF) { c++; continue; }
      const c0 = c;
      while (c < m.w && m.kind[r * m.w + c] === CLIFF) c++;
      const c1 = c - 1;
      const seed = rng();
      const withSign = !signPlaced;
      signPlaced = true;
      items.push({
        y: L.y0 + r * ch + ch * 0.3,
        draw: () => {
          const s = cliff(ctx, L, r, c0, c1, mulberry32(Math.floor(seed * 1e9)), withSign ? signName : null);
          if (s) sign = s;
        },
      });
    }
  }

  // start gates over every legal gate
  for (let c = 0; c < m.w; c++) {
    if (!canStart(m, c)) continue;
    const x = cx(L, c);
    items.push({ y: top - ch * 0.2, draw: () => gate(ctx, x, top + ch * 0.12, cw, ch, c) });
  }

  // finish rope + lodge
  const lodgeW = Math.min(cw * 2.6, (right - left) * 0.42);
  const lodge = { x: (left + right) / 2, y: bot + ch * LODGE_ROWS * 0.86, w: lodgeW };
  items.push({ y: bot + ch * 0.2, draw: () => finish(ctx, left, right, bot + ch * 0.22, ch) });
  items.push({ y: lodge.y, draw: () => drawLodge(ctx, lodge.x, lodge.y, lodgeW, ch) });

  items.sort((a, b) => a.y - b.y).forEach((d) => d.draw());
  return { canvas, sign, lodge };
}

function tri(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, cxp: number, cyp: number) {
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineTo(cxp, cyp);
  ctx.closePath();
  ctx.fill();
}

/** A snow-loaded pine: three tiers, lit from the left, snow on every tier. */
export function pine(ctx: CanvasRenderingContext2D, x: number, yb: number, h: number, w: number, rng: Rng): void {
  ctx.fillStyle = 'rgba(28, 46, 74, 0.17)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.42, yb + h * 0.02, w * 0.7, h * 0.09, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(x - w * 0.05, yb - h * 0.14, w * 0.1, h * 0.15);
  const lean = (rng() - 0.5) * w * 0.08;
  for (let i = 0; i < 3; i++) {
    const tb = yb - h * 0.1 - i * h * 0.25;
    const tt = tb - h * (0.42 - i * 0.02);
    const hw = (w * (1 - i * 0.26)) / 2;
    const ax = x + lean * (i + 1);
    ctx.fillStyle = P.pine;
    tri(ctx, ax - hw, tb, ax + hw, tb, ax, tt);
    ctx.fillStyle = P.pineLight;
    tri(ctx, ax - hw, tb, ax - hw * 0.05, tb + h * 0.01, ax, tt);
    // snow along the tier's lower edge
    ctx.fillStyle = P.snow;
    ctx.beginPath();
    ctx.moveTo(ax - hw * 1.02, tb + 0.5);
    const bumps = 4;
    for (let b = 0; b <= bumps; b++) {
      const bx = ax - hw + (2 * hw * b) / bumps;
      ctx.lineTo(bx, tb - h * (0.035 + rng() * 0.05) * (b % 2 ? 1 : 0.4));
    }
    ctx.lineTo(ax + hw * 0.6, tb + 0.5);
    ctx.closePath();
    ctx.fill();
    // cap on the tip
    tri(ctx, ax - hw * 0.28, tt + (tb - tt) * 0.3, ax + hw * 0.22, tt + (tb - tt) * 0.26, ax, tt - 0.5);
  }
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rng: Rng): void {
  const pts: { x: number; y: number }[] = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.4;
    const k = 0.72 + rng() * 0.36;
    pts.push({ x: x + Math.cos(a) * r * k, y: y + Math.sin(a) * r * 0.74 * k });
  }
  ctx.fillStyle = 'rgba(28, 46, 74, 0.2)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y + r * 0.55, r * 1.05, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  const poly = () => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  };
  ctx.fillStyle = P.rock;
  poly();
  ctx.fill();
  ctx.save();
  poly();
  ctx.clip();
  ctx.fillStyle = '#676D7A';
  ctx.beginPath();
  ctx.moveTo(x - r * 1.2, y - r);
  ctx.lineTo(x + r * 0.1, y - r);
  ctx.lineTo(x - r * 0.15, y + r * 0.6);
  ctx.lineTo(x - r * 1.2, y + r * 0.6);
  ctx.fill();
  ctx.fillStyle = P.snow;
  ctx.beginPath();
  ctx.ellipse(x - r * 0.1, y - r * 0.62, r * 0.95, r * 0.42, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function stash(ctx: CanvasRenderingContext2D, x: number, y: number, cw: number, ch: number): void {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, cw * 0.62);
  glow.addColorStop(0, rgba(P.stash, 0.75));
  glow.addColorStop(1, rgba(P.stash, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - cw, y - ch, cw * 2, ch * 2);
  ctx.fillStyle = 'rgba(60, 96, 146, 0.16)';
  ctx.beginPath();
  ctx.ellipse(x + cw * 0.06, y + ch * 0.2, cw * 0.4, ch * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  const lump = (lx: number, ly: number, rx: number, ry: number) => {
    const g = ctx.createRadialGradient(lx - rx * 0.35, ly - ry * 0.5, 0, lx, ly, rx * 1.15);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.65, P.snow);
    g.addColorStop(1, '#B7D6F2');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  lump(x + cw * 0.14, y + ch * 0.06, cw * 0.24, ch * 0.17);
  lump(x - cw * 0.08, y, cw * 0.3, ch * 0.22);
}

function cliff(ctx: CanvasRenderingContext2D, L: Layout, r: number, c0: number, c1: number, rng: Rng, signName: string | null): SignRect | null {
  const { cw, ch } = L;
  const xL = L.x0 + c0 * cw - cw * 0.04, xR = L.x0 + (c1 + 1) * cw + cw * 0.04;
  const yT = L.y0 + r * ch + ch * 0.14, yB = L.y0 + (r + 1) * ch - ch * 0.04;
  // cast shadow onto the landing
  const sh = ctx.createLinearGradient(0, yB - ch * 0.1, 0, yB + ch * 0.75);
  sh.addColorStop(0, 'rgba(40, 70, 120, 0.32)');
  sh.addColorStop(1, 'rgba(40, 70, 120, 0)');
  ctx.fillStyle = sh;
  ctx.fillRect(xL - cw * 0.1, yB - ch * 0.1, xR - xL + cw * 0.2, ch * 0.85);
  // rock face with a ragged base
  const face = ctx.createLinearGradient(0, yT, 0, yB);
  face.addColorStop(0, '#5C626F');
  face.addColorStop(1, '#2C3038');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.moveTo(xL, yT + ch * 0.12);
  ctx.lineTo(xR, yT + ch * 0.1);
  const steps = Math.max(4, Math.round(((xR - xL) / cw) * 4));
  for (let i = 0; i <= steps; i++) {
    const x = xR - ((xR - xL) * i) / steps;
    ctx.lineTo(x, yB - rng() * ch * 0.22);
  }
  ctx.closePath();
  ctx.fill();
  // striations + ledges
  ctx.strokeStyle = 'rgba(14, 26, 43, 0.45)';
  ctx.lineWidth = 1;
  for (let x = xL + cw * 0.15; x < xR - cw * 0.05; x += cw * (0.12 + rng() * 0.14)) {
    ctx.beginPath();
    ctx.moveTo(x, yT + ch * 0.2);
    ctx.lineTo(x + (rng() - 0.5) * cw * 0.1, yB - ch * (0.15 + rng() * 0.15));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(245, 248, 252, 0.55)';
  for (let i = 0; i < (c1 - c0 + 1) * 2; i++) {
    const x = xL + rng() * (xR - xL - cw * 0.3), y = yT + ch * (0.35 + rng() * 0.3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cw * (0.12 + rng() * 0.15), y + 0.5);
    ctx.stroke();
  }
  // cornice: overhanging snow lip with a scalloped underside
  ctx.fillStyle = 'rgba(70, 105, 160, 0.35)';
  ctx.fillRect(xL - cw * 0.06, yT + ch * 0.16, xR - xL + cw * 0.12, ch * 0.06);
  ctx.fillStyle = P.snow;
  ctx.beginPath();
  ctx.moveTo(xL - cw * 0.12, yT + ch * 0.02);
  ctx.quadraticCurveTo((xL + xR) / 2, yT - ch * 0.12, xR + cw * 0.12, yT + ch * 0.02);
  const sc = Math.max(3, Math.round(((xR - xL) / cw) * 3));
  for (let i = 0; i <= sc; i++) {
    const x = xR + cw * 0.12 - ((xR - xL + cw * 0.24) * i) / sc;
    ctx.quadraticCurveTo(x + cw * 0.08, yT + ch * (0.28 + rng() * 0.06), x, yT + ch * 0.16);
  }
  ctx.closePath();
  ctx.fill();

  if (!signName) return null;
  // wooden trail sign beside the band
  const fs = Math.max(9, Math.min(13, ch * 0.3));
  ctx.font = `600 ${fs}px ${SIGN_FONT}`;
  const maxW = cw * 2.6;
  let text = signName.toUpperCase();
  while (ctx.measureText(text).width > maxW - 8 && text.length > 4) text = `${text.slice(0, -2)}…`;
  const pw = ctx.measureText(text).width + 10, ph = fs + 6;
  const roomRight = L.x0 + L.W * cw + cw * 0.3 - xR;
  const onRight = roomRight > pw + cw * 0.1 || c0 * cw < pw;
  const px = onRight ? xR + cw * 0.12 : xL - cw * 0.12 - pw;
  const py = yT - ph * 0.2;
  const postX = onRight ? px + 5 : px + pw - 5;
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(postX - 1.5, py, 3, yB - py + ch * 0.1);
  ctx.fillStyle = 'rgba(28, 46, 74, 0.25)';
  ctx.fillRect(px + 2, py + 2, pw, ph);
  ctx.fillStyle = P.wood;
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = P.woodDark;
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
  ctx.fillStyle = P.snow;
  ctx.fillRect(px, py - 1.5, pw, 2);
  ctx.fillStyle = '#FFF4E2';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, px + 5, py + ph / 2 + 0.5);
  return { x: px, y: py, w: pw, h: ph, text: signName };
}

function gate(ctx: CanvasRenderingContext2D, x: number, y: number, cw: number, ch: number, c: number): void {
  const h = ch * 0.62, dx = cw * 0.3;
  ctx.strokeStyle = P.night;
  ctx.lineWidth = 1.4;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + s * dx, y);
    ctx.lineTo(x + s * dx, y - h);
    ctx.stroke();
  }
  ctx.fillStyle = c % 2 ? '#2B5A8C' : P.lodge;
  ctx.beginPath();
  ctx.moveTo(x - dx, y - h);
  ctx.lineTo(x + dx, y - h);
  ctx.lineTo(x + dx, y - h + ch * 0.2);
  ctx.lineTo(x, y - h + ch * 0.27);
  ctx.lineTo(x - dx, y - h + ch * 0.2);
  ctx.closePath();
  ctx.fill();
}

function finish(ctx: CanvasRenderingContext2D, left: number, right: number, y: number, ch: number): void {
  ctx.strokeStyle = 'rgba(14, 26, 43, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.quadraticCurveTo((left + right) / 2, y + ch * 0.12, right, y);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const x of [left, right]) {
    ctx.strokeStyle = P.night;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y + ch * 0.15);
    ctx.lineTo(x, y - ch * 0.5);
    ctx.stroke();
    ctx.fillStyle = P.night;
    ctx.fillRect(x, y - ch * 0.5, ch * 0.14, ch * 0.14);
    ctx.fillStyle = P.snow;
    ctx.fillRect(x + ch * 0.14, y - ch * 0.5, ch * 0.14, ch * 0.14);
    ctx.fillRect(x, y - ch * 0.36, ch * 0.14, ch * 0.14);
    ctx.fillStyle = P.night;
    ctx.fillRect(x + ch * 0.14, y - ch * 0.36, ch * 0.14, ch * 0.14);
  }
}

/** A-frame lodge with warm windows; base sits at y. */
export function drawLodge(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, ch: number, glow = 0.35): void {
  const h = Math.min(ch * 1.55, w * 0.72);
  const g = ctx.createRadialGradient(x, y - h * 0.3, 0, x, y - h * 0.3, w * 1.1);
  g.addColorStop(0, rgba(P.lodge, glow));
  g.addColorStop(1, rgba(P.lodge, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - w * 1.2, y - h * 1.5, w * 2.4, h * 2);
  ctx.fillStyle = 'rgba(28, 46, 74, 0.2)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.12, y + 1, w * 0.62, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // chimney
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(x + w * 0.2, y - h * 0.92, w * 0.08, h * 0.3);
  // roof
  ctx.fillStyle = P.wood;
  tri(ctx, x - w * 0.5, y - h * 0.08, x + w * 0.5, y - h * 0.08, x, y - h);
  ctx.fillStyle = P.snow;
  ctx.beginPath();
  ctx.moveTo(x, y - h - 2);
  ctx.lineTo(x - w * 0.53, y - h * 0.06);
  ctx.lineTo(x - w * 0.44, y - h * 0.1);
  ctx.lineTo(x, y - h * 0.86);
  ctx.lineTo(x + w * 0.44, y - h * 0.1);
  ctx.lineTo(x + w * 0.53, y - h * 0.06);
  ctx.closePath();
  ctx.fill();
  // gable + windows
  ctx.fillStyle = P.woodDark;
  tri(ctx, x - w * 0.36, y, x + w * 0.36, y, x, y - h * 0.78);
  ctx.fillStyle = P.lodge;
  const rows = 3;
  for (let i = 0; i < rows; i++) {
    const wy = y - h * (0.16 + i * 0.19);
    const half = w * 0.3 * (1 - (i + 0.6) / (rows + 0.8));
    const pane = (2 * half) / 3;
    for (let p = 0; p < 3; p++) ctx.fillRect(x - half + p * pane + 1, wy - h * 0.13, pane - 2, h * 0.13);
  }
  ctx.fillStyle = P.woodDark;
  ctx.fillRect(x - w * 0.05, y - h * 0.16, w * 0.1, h * 0.16);
}
