import { CLIFF, STASH } from '../../shared/types.ts';
import type { CellScore, Mountain, Tier } from '../../shared/types.ts';
import { gates, tryStep } from '../lib/planner.ts';
import { curveAt, cx, cy, fitLayout, smoothPath } from './layout.ts';
import type { Insets, Layout, Pt } from './layout.ts';
import { drawLodge, renderTerrain } from './terrain.ts';
import type { Terrain } from './terrain.ts';
import { groovePoints, renderTracks, sparkle } from './tracks.ts';
import type { Groove } from './tracks.ts';
import { P, rgba } from './palette.ts';

type Float = { x: number; y: number; text: string; color: string; t0: number; big?: boolean };
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; kind: 0 | 1 };
type Incoming = { pts: Pt[]; t0: number; done: () => void };

export type RideOpts = {
  cells: CellScore[];
  avatar: HTMLImageElement | null;
  initials: string;
  celebrate: boolean;
  onEvent?: (e: RideEvent) => void;
};
export type RideEvent = { kind: 'cell'; cell: CellScore } | { kind: 'land' } | { kind: 'carve'; chain: number } | { kind: 'finish' };

type RideState = {
  pts: Pt[];
  /** cumulative normalised time at each point */
  times: number[];
  dur: number;
  t0: number;
  opts: RideOpts;
  cols: number[];
  lastIdx: number;
  air: { from: number; to: number }[];
  resolve: () => void;
  done: boolean;
  firstStashCalled: boolean;
};

const now = () => performance.now();
const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private m: Mountain | null = null;
  private signName = '';
  private insets: Insets = { top: 0, bottom: 0 };
  layout: Layout | null = null;
  private terrain: Terrain | null = null;
  private tracksLayer: HTMLCanvasElement | null = null;
  private tiers: Tier[] = [];
  private grooves: Groove[] = [];
  /** latest grooves held back from the tracks layer while the intro replay draws them in */
  private held = 0;
  private raf = 0;
  private floats: Float[] = [];
  private particles: Particle[] = [];
  private incoming: Incoming[] = [];
  private flashes: { r: number; c: number; t0: number }[] = [];
  private flakes: { x: number; y: number; s: number; v: number }[] = [];
  private rs: RideState | null = null;
  private shakeUntil = 0;
  private lodgeFlash = 0;
  private cam = { x: 0, y: 0, z: 1 };

  // live state, set by React
  line: number[] = [];
  ghost: number[] | null = null;
  highlight: number[] | null = null;
  planning = false;
  cursorCol: number | null = null;
  demo = false;
  reducedMotion = false;
  dim = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');
    this.ctx = ctx;
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.rs?.resolve();
  }

  setMountain(m: Mountain, signName: string): void {
    this.m = m;
    this.signName = signName;
    this.rebuild();
  }

  setInsets(insets: Insets): void {
    this.insets = insets;
    this.rebuild();
  }

  resize(): void {
    this.rebuild();
  }

  setSnow(tiers: Tier[], grooves: Groove[]): void {
    this.tiers = tiers;
    this.grooves = grooves;
    this.rebuildTracks();
  }

  get sign() {
    return this.terrain?.sign ?? null;
  }

  private rebuild(): void {
    const m = this.m;
    const rect = this.canvas.getBoundingClientRect();
    if (!m || rect.width < 10 || rect.height < 10) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.layout = fitLayout(m, rect.width, rect.height, this.insets);
    this.terrain = renderTerrain(m, this.layout, this.dpr, this.signName);
    this.cam = { x: rect.width / 2, y: rect.height * 0.45, z: 1 };
    this.flakes = Array.from({ length: m.condition === 'storm' ? 80 : 0 }, () => ({
      x: Math.random() * rect.width, y: Math.random() * rect.height, s: 0.8 + Math.random() * 1.8, v: 18 + Math.random() * 30,
    }));
    this.rebuildTracks();
  }

  private rebuildTracks(): void {
    if (!this.m || !this.layout) return;
    this.tracksLayer = renderTracks(this.m, this.layout, this.dpr, this.tiers, this.held ? this.grooves.slice(0, -this.held) : this.grooves);
  }

  addFloat(r: number, c: number, text: string, color: string, big = false): void {
    const L = this.layout;
    if (!L || this.reducedMotion) return;
    this.floats.push({ x: cx(L, c), y: cy(L, r) - L.ch * 0.3, text, color, t0: now(), big });
    if (this.floats.length > 12) this.floats.shift();
  }

  flashCell(r: number, c: number): void {
    this.flashes.push({ r, c, t0: now() });
  }

  /** Animate a just-arrived rider's grooves, then hand them to the tracks layer. */
  /** Feed-card intro: the day's latest real runs draw down the mountain one after another. */
  replay(n: number): void {
    const k = Math.min(n, this.grooves.length);
    if (!k || this.reducedMotion || !this.m || !this.layout) return;
    this.held = k;
    this.rebuildTracks();
    this.grooves.slice(-k).forEach((g, i) => {
      setTimeout(() => this.addIncoming(g.cols, g.key, () => {
        this.held = Math.max(0, this.held - 1);
        this.rebuildTracks();
      }, true), 350 + i * 280);
    });
  }

  addIncoming(cols: number[], key: string, done: () => void, force = false): void {
    const m = this.m, L = this.layout;
    if (!m || !L || this.reducedMotion || (!force && this.incoming.length > 3)) { done(); return; }
    const segs = groovePoints(m, L, cols, key);
    const pts: Pt[] = [];
    for (const seg of segs) for (let i = 0; i <= (seg.length - 1) * 5; i++) pts.push(curveAt(seg, i / ((seg.length - 1) * 5)));
    this.incoming.push({ pts, t0: now(), done });
  }

  /** Screen coords → fractional cell coords. */
  cellAt(x: number, y: number): { c: number; r: number } | null {
    const L = this.layout;
    if (!L) return null;
    return { c: (x - L.x0) / L.cw - 0.5, r: (y - L.y0) / L.ch };
  }

  startRide(cols: number[], opts: RideOpts): Promise<void> {
    const m = this.m, L = this.layout;
    if (!m || !L) return Promise.resolve();
    const pts: Pt[] = [{ x: cx(L, cols[0]!), y: L.y0 - L.ch * 0.35 }];
    cols.forEach((c, r) => pts.push({ x: cx(L, c), y: cy(L, r) }));
    const last = cols[cols.length - 1]!;
    pts.push({ x: cx(L, last), y: L.y0 + m.h * L.ch + L.ch * 0.35 });
    const lodge = this.terrain?.lodge;
    pts.push({ x: lodge ? lodge.x + (cx(L, last) < lodge.x ? -1 : 1) * lodge.w * 0.75 : cx(L, last), y: (lodge?.y ?? pts[pts.length - 1]!.y) - L.ch * 0.15 });
    // time weights: straights are quick, carves take a beat, air is fast
    const w: number[] = [];
    const air: { from: number; to: number }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const r = i - 1;
      const dc = r >= 0 && r + 1 < cols.length ? cols[r + 1]! - cols[r]! : 0;
      let wt = dc === 0 ? 0.8 : 1.05;
      if (r + 1 < cols.length && r + 1 >= 0 && m.kind[(r + 1) * m.w + cols[r + 1]!] === CLIFF) {
        wt = 0.75;
        air.push({ from: i, to: i + 2 });
      }
      if (i === pts.length - 2) wt = 1.6;
      w.push(wt);
    }
    const total = w.reduce((a, b) => a + b, 0);
    const times = [0];
    w.forEach((x) => times.push(times[times.length - 1]! + x / total));
    return new Promise((resolve) => {
      this.rs = {
        pts, times, cols, opts, air, resolve, done: false, firstStashCalled: false, lastIdx: -1, t0: now(),
        dur: this.reducedMotion ? 1100 : 5200 + m.h * 70,
      };
    });
  }

  skipRide(): void {
    const r = this.rs;
    if (!r || r.done) return;
    r.t0 = now() - r.dur;
  }

  get riding(): boolean {
    return Boolean(this.rs && !this.rs.done);
  }

  endRide(): void {
    this.rs = null;
    this.cam = { x: (this.layout?.w ?? 0) / 2, y: (this.layout?.h ?? 0) * 0.45, z: 1 };
  }

  private emit(x: number, y: number, n: number, dir: number, speed: number, kind: 0 | 1 = 0): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < n; i++) {
      if (this.particles.length > 260) this.particles.shift();
      const a = -Math.PI / 2 + dir * (0.6 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.8;
      const s = speed * (0.4 + Math.random() * 0.8);
      const max = 450 + Math.random() * 500;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: max, max, r: 1 + Math.random() * 2.6, kind });
    }
  }

  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    const L = this.layout, m = this.m;
    if (!L || !m || !this.terrain) return;
    if (document.hidden) return;
    const t = now();
    const ctx = this.ctx;
    const { w, h } = L;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const ride = this.rs;
    let riderPos: (Pt & { dx: number; air: number }) | null = null;
    if (ride) riderPos = this.updateRide(ride, t, L, m);

    // camera
    ctx.save();
    if (ride && riderPos && !this.reducedMotion) {
      const p = Math.min(1, (t - ride.t0) / 700);
      const out = ride.done ? Math.max(0, 1 - (t - ride.t0 - ride.dur) / 700) : 1;
      const z = 1 + 0.6 * easeIO(p) * easeIO(out);
      const tx = riderPos.x, ty = riderPos.y + L.ch * 1.2;
      const halfW = w / (2 * z), topH = (h * 0.45) / z, botH = (h * 0.55) / z;
      this.cam.z = z;
      this.cam.x += (Math.min(w - halfW, Math.max(halfW, tx)) - this.cam.x) * 0.18;
      this.cam.y += (Math.min(h - botH, Math.max(topH, ty)) - this.cam.y) * 0.18;
      let sx = 0, sy = 0;
      if (t < this.shakeUntil) {
        sx = (Math.random() - 0.5) * 8;
        sy = (Math.random() - 0.5) * 8;
      }
      ctx.translate(w / 2 + sx, h * 0.45 + sy);
      ctx.scale(this.cam.z, this.cam.z);
      ctx.translate(-this.cam.x, -this.cam.y);
    }
    ctx.drawImage(this.terrain.canvas, 0, 0, w, h);
    if (this.tracksLayer) ctx.drawImage(this.tracksLayer, 0, 0, w, h);

    this.drawStashTwinkles(ctx, L, m, t);
    this.drawIncoming(ctx, L, t);
    if (this.highlight) this.drawLine(ctx, L, m, this.highlight, 'rgba(255,255,255,0.95)', 2.4, false, [0, 0]);
    if (this.ghost) this.drawLine(ctx, L, m, this.ghost, 'rgba(255,255,255,0.95)', 2.2, false, [6, 5]);
    if (ride) this.drawRideTrail(ctx, L, ride, t);
    else if (this.line.length) this.drawLine(ctx, L, m, this.line, P.patrol, 3, true, [0, 0]);
    if (this.planning && !ride) this.drawPlanAids(ctx, L, m, t);
    if (this.demo && !ride && this.line.length === 0) this.drawDemoHand(ctx, L, m, t);
    for (const f of this.flashes) {
      const a = 1 - (t - f.t0) / 380;
      if (a <= 0) continue;
      ctx.strokeStyle = rgba(P.danger, a);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx(L, f.c), cy(L, f.r), L.cw * 0.42, L.ch * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.flashes = this.flashes.filter((f) => t - f.t0 < 380);
    if (this.lodgeFlash && this.terrain.lodge) {
      const a = Math.max(0, 1 - (t - this.lodgeFlash) / 1400);
      if (a > 0) {
        const lg = this.terrain.lodge;
        drawLodge(ctx, lg.x, lg.y, lg.w, L.ch, 0.35 + 0.6 * a * (0.6 + 0.4 * Math.sin((t - this.lodgeFlash) / 70)));
      }
    }
    this.drawParticles(ctx, t);
    if (ride && riderPos) this.drawRider(ctx, L, riderPos, ride.opts);
    this.drawFloats(ctx, t);
    ctx.restore();

    if (this.flakes.length && !this.reducedMotion) this.drawSnowfall(ctx, w, h);
    if (this.dim > 0) {
      ctx.fillStyle = `rgba(14, 26, 43, ${this.dim})`;
      ctx.fillRect(0, 0, w, h);
    }
  };

  private lastFrame = now();

  private updateRide(ride: RideState, t: number, L: Layout, m: Mountain): Pt & { dx: number; air: number } {
    const raw = Math.min(1, (t - ride.t0) / ride.dur);
    // find segment by cumulative time
    let i = 0;
    while (i < ride.times.length - 2 && ride.times[i + 1]! <= raw) i++;
    const seg = (raw - ride.times[i]!) / Math.max(1e-6, ride.times[i + 1]! - ride.times[i]!);
    const n = ride.pts.length - 1;
    const pos = curveAt(ride.pts, (i + Math.min(1, seg)) / n);
    let air = 0;
    for (const a of ride.air) {
      if (i >= a.from && i < a.to) {
        const s = (i - a.from + seg) / (a.to - a.from);
        air = Math.sin(Math.PI * s);
      }
    }
    // events as the rider reaches each cell centre (pts index = row + 1)
    const reached = Math.min(ride.cols.length - 1, i - 1 + (seg >= 0.5 ? 1 : 0));
    while (ride.lastIdx < reached) {
      ride.lastIdx++;
      const cell = ride.opts.cells[ride.lastIdx];
      if (!cell) continue;
      ride.opts.onEvent?.({ kind: 'cell', cell });
      const x = cx(L, cell.col), y = cy(L, cell.row);
      if (cell.jump) continue;
      const prev = ride.opts.cells[ride.lastIdx - 1];
      if (prev?.jump) {
        this.shakeUntil = this.reducedMotion ? 0 : t + 260;
        this.emit(x, y, 26, 0, 90);
        this.emit(x, y, 26, Math.PI, 90);
        ride.opts.onEvent?.({ kind: 'land' });
        this.addFloat(cell.row, cell.col, 'AIR', P.lodge, true);
      }
      if (cell.chain >= 2) {
        this.addFloat(cell.row, cell.col, `CARVE ×${cell.chain}`, '#FFFFFF', true);
        ride.opts.onEvent?.({ kind: 'carve', chain: cell.chain });
      }
      if (m.kind[cell.row * m.w + cell.col] === STASH) {
        this.emit(x, y, 30, -0.5, 140);
        this.emit(x, y, 30, 0.5, 140);
        if (cell.freshCut && !ride.firstStashCalled) {
          ride.firstStashCalled = true;
          this.addFloat(cell.row, cell.col, 'FRESH CUT', P.stash, true);
        }
      }
    }
    // powder spray while on the snow
    const dt = Math.min(50, t - this.lastFrame);
    this.lastFrame = t;
    if (!ride.done && air < 0.05 && raw < 0.96) {
      const cur = ride.opts.cells[Math.max(0, Math.min(ride.cols.length - 1, i - 1))];
      const rate = cur ? [3, 1.6, 0.8, 0.3][cur.tier]! : 1;
      const dir = pos.dx > 0.5 ? -1 : pos.dx < -0.5 ? 1 : (Math.random() - 0.5) * 2;
      if (Math.random() < rate * (dt / 16)) this.emit(pos.x, pos.y + L.ch * 0.1, Math.ceil(rate), dir, 70 + rate * 25);
    }
    if (raw >= 1 && !ride.done) {
      ride.done = true;
      this.lodgeFlash = t;
      if (ride.opts.celebrate && this.terrain) {
        const lg = this.terrain.lodge;
        for (let k = 0; k < 40; k++) {
          const a = Math.random() * Math.PI * 2, s = 60 + Math.random() * 120;
          if (this.particles.length > 300) break;
          this.particles.push({ x: lg.x, y: lg.y - L.ch * 0.8, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 1400, max: 1400, r: 2.5 + Math.random() * 2.5, kind: 1 });
        }
      }
      ride.opts.onEvent?.({ kind: 'finish' });
      setTimeout(() => ride.resolve(), this.reducedMotion ? 150 : 900);
    }
    return { ...pos, air };
  }

  /** Orange-tinted grooves behind the rider, up to the rider. */
  private drawRideTrail(ctx: CanvasRenderingContext2D, L: Layout, ride: RideState, t: number): void {
    const raw = Math.min(1, (t - ride.t0) / ride.dur);
    let i = 0;
    while (i < ride.times.length - 2 && ride.times[i + 1]! <= raw) i++;
    const seg = (raw - ride.times[i]!) / Math.max(1e-6, ride.times[i + 1]! - ride.times[i]!);
    const n = ride.pts.length - 1;
    const upto = (i + Math.min(1, seg)) / n;
    const samples: Pt[][] = [[]];
    const steps = Math.ceil(upto * n * 6);
    for (let k = 0; k <= steps; k++) {
      const u = (k / Math.max(1, steps)) * upto;
      const segIdx = Math.floor(u * n);
      const inAir = ride.air.some((a) => segIdx >= a.from && segIdx < a.to);
      if (inAir) {
        if (samples[samples.length - 1]!.length) samples.push([]);
        continue;
      }
      samples[samples.length - 1]!.push(curveAt(ride.pts, u));
    }
    const off = Math.max(1.4, L.cw * 0.05);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of [-off, off]) {
      ctx.strokeStyle = 'rgba(220, 90, 40, 0.75)';
      ctx.lineWidth = Math.max(1.4, L.cw * 0.04);
      ctx.beginPath();
      for (const seg2 of samples) seg2.forEach((p, k) => (k ? ctx.lineTo(p.x + s, p.y) : ctx.moveTo(p.x + s, p.y)));
      ctx.stroke();
    }
  }

  private drawLine(ctx: CanvasRenderingContext2D, L: Layout, m: Mountain, cols: number[], color: string, width: number, glow: boolean, dash: [number, number]): void {
    const segs: Pt[][] = [[]];
    const arcs: [Pt, Pt][] = [];
    cols.forEach((c, r) => {
      const isCliff = m.kind[r * m.w + c] === CLIFF;
      if (isCliff) {
        const from = segs[segs.length - 1]![segs[segs.length - 1]!.length - 1];
        if (from) arcs.push([from, { x: cx(L, c), y: cy(L, r + 1) }]);
        segs.push([]);
        return;
      }
      segs[segs.length - 1]!.push({ x: cx(L, c), y: cy(L, r) });
    });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash[0] ? dash : []);
    const pass = (col: string, wd: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = wd;
      ctx.beginPath();
      for (const s of segs) if (s.length > 1) smoothPath(ctx, s);
      ctx.stroke();
    };
    if (glow) pass(rgba(P.patrol, 0.22), width * 3.2);
    pass(color, width);
    for (const s of segs) if (s.length === 1) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(s[0]!.x, s[0]!.y, width, 0, Math.PI * 2);
      ctx.fill();
    }
    // jumps: dotted arc over the band
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, width * 0.8);
    for (const [a, b] of arcs) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - L.ch * 0.9, b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** Cell dots + rings on the legal next cells: the planner always shows where you can go. */
  private drawPlanAids(ctx: CanvasRenderingContext2D, L: Layout, m: Mountain, t: number): void {
    ctx.fillStyle = 'rgba(28, 46, 74, 0.16)';
    for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) {
      const k = m.kind[r * m.w + c];
      if (k === 2 || k === 3) continue;
      ctx.beginPath();
      ctx.arc(cx(L, c), cy(L, r), 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t / 260);
    if (this.line.length === 0) {
      for (const c of gates(m)) {
        const sel = c === this.cursorCol;
        ctx.strokeStyle = sel ? rgba(P.patrol, 0.6 + 0.4 * pulse) : 'rgba(14, 26, 43, 0.35)';
        ctx.lineWidth = sel ? 2.5 : 1.4;
        ctx.beginPath();
        ctx.ellipse(cx(L, c), cy(L, 0), L.cw * 0.3 + (sel ? pulse * 3 : 0), L.ch * 0.3 + (sel ? pulse * 3 : 0), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }
    if (this.line.length >= m.h) return;
    const r = this.line.length - 1, c = this.line[r]!;
    for (const dc of [-1, 0, 1]) {
      if (tryStep(m, this.line, dc).fail) continue;
      const nc = c + dc;
      const jump = m.kind[(r + 1) * m.w + nc] === CLIFF;
      ctx.strokeStyle = jump ? rgba(P.lodge, 0.9) : `rgba(255, 90, 31, ${0.35 + 0.35 * pulse})`;
      ctx.lineWidth = jump ? 3 : 2.4;
      ctx.beginPath();
      ctx.ellipse(cx(L, nc), cy(L, r + 1), L.cw * 0.3, L.ch * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = jump ? rgba(P.lodge, 0.18) : rgba(P.patrol, 0.1 + 0.08 * pulse);
      ctx.fill();
    }
    // end marker
    ctx.fillStyle = P.patrol;
    ctx.beginPath();
    ctx.arc(cx(L, c), cy(L, r), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(P.patrol, 0.5 * (1 - pulse));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx(L, c), cy(L, r), 6 + pulse * 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawDemoHand(ctx: CanvasRenderingContext2D, L: Layout, m: Mountain, t: number): void {
    if (this.reducedMotion) return;
    const c0 = this.cursorCol ?? Math.floor(m.w / 2);
    const p = ((t / 2600) % 1);
    const rows = 4;
    const r = Math.min(rows, p * (rows + 1.5));
    const x = cx(L, c0) + Math.sin(r * 1.7) * L.cw * 0.6, y = cy(L, 0) + r * L.ch;
    const a = p < 0.1 ? p * 10 : p > 0.85 ? (1 - p) / 0.15 : 1;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * a})`;
    ctx.strokeStyle = `rgba(14, 26, 43, ${0.45 * a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawStashTwinkles(ctx: CanvasRenderingContext2D, L: Layout, m: Mountain, t: number): void {
    let n = 0;
    for (let i = 0; i < m.kind.length && n < 40; i++) {
      if (m.kind[i] !== STASH || (this.tiers[i] ?? 0) > 1) continue;
      const r = Math.floor(i / m.w), c = i % m.w;
      for (let k = 0; k < 3; k++, n++) {
        const ph = i * 1.7 + k * 2.1;
        const a = this.reducedMotion ? 0.7 : Math.max(0, Math.sin(t / 420 + ph));
        if (a < 0.05) continue;
        sparkle(ctx, cx(L, c) + Math.cos(ph) * L.cw * 0.28, cy(L, r) - L.ch * 0.1 + Math.sin(ph * 1.3) * L.ch * 0.2, 1.5 + a * 1.6, a);
      }
    }
  }

  private drawIncoming(ctx: CanvasRenderingContext2D, L: Layout, t: number): void {
    for (const inc of this.incoming) {
      const p = Math.min(1, (t - inc.t0) / 1200);
      const n = Math.max(1, Math.floor(inc.pts.length * p));
      ctx.strokeStyle = 'rgba(52, 74, 104, 0.45)';
      ctx.lineWidth = Math.max(1, L.cw * 0.03);
      const off = Math.max(1.4, L.cw * 0.05);
      for (const s of [-off, off]) {
        ctx.beginPath();
        inc.pts.slice(0, n).forEach((q, k) => (k ? ctx.lineTo(q.x + s, q.y) : ctx.moveTo(q.x + s, q.y)));
        ctx.stroke();
      }
      const head = inc.pts[n - 1];
      if (head && p < 1) {
        ctx.fillStyle = 'rgba(14, 26, 43, 0.7)';
        ctx.beginPath();
        ctx.arc(head.x, head.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const finished = this.incoming.filter((i) => t - i.t0 >= 1250);
    this.incoming = this.incoming.filter((i) => t - i.t0 < 1250);
    finished.forEach((f) => f.done());
  }

  private drawParticles(ctx: CanvasRenderingContext2D, t: number): void {
    const dt = 1 / 60;
    for (const p of this.particles) {
      p.life -= 16.7;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 140 * dt;
      p.vx *= 0.97;
      const a = Math.max(0, p.life / p.max);
      if (p.kind === 1) {
        ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const ang = (k * Math.PI) / 3 + t / 600;
          ctx.moveTo(p.x - Math.cos(ang) * p.r, p.y - Math.sin(ang) * p.r);
          ctx.lineTo(p.x + Math.cos(ang) * p.r, p.y + Math.sin(ang) * p.r);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.9})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + 0.4 * a), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private drawFloats(ctx: CanvasRenderingContext2D, t: number): void {
    for (const f of this.floats) {
      const p = (t - f.t0) / (f.big ? 1300 : 900);
      if (p >= 1) continue;
      const a = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
      ctx.font = f.big ? `900 ${16}px "Big Shoulders Display", Impact, sans-serif` : `600 13px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const y = f.y - p * (f.big ? 26 : 18);
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(14, 26, 43, ${0.55 * a})`;
      ctx.strokeText(f.text, f.x, y);
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
      ctx.globalAlpha = 1;
    }
    this.floats = this.floats.filter((f) => t - f.t0 < (f.big ? 1300 : 900));
    ctx.textAlign = 'left';
  }

  private drawSnowfall(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const f of this.flakes) {
      f.y += f.v / 60;
      f.x += Math.sin(f.y / 40) * 0.3 + 0.25;
      if (f.y > h) { f.y = -4; f.x = Math.random() * w; }
      if (f.x > w) f.x = 0;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Small vector skier in a Patrol Orange suit, leaning into the turn, with the player's badge. */
  private drawRider(ctx: CanvasRenderingContext2D, L: Layout, p: Pt & { dx: number; air: number }, opts: RideOpts): void {
    const s = Math.max(0.7, L.ch / 34);
    const lift = p.air * L.ch * 0.9;
    const scale = s * (1 + p.air * 0.35);
    const lean = Math.max(-0.5, Math.min(0.5, (p.dx / L.cw) * 0.35));
    // shadow stays on the snow
    ctx.fillStyle = `rgba(28, 46, 74, ${0.25 * (1 - p.air * 0.6)})`;
    ctx.beginPath();
    ctx.ellipse(p.x + 3, p.y + 4, 9 * s * (1 - p.air * 0.4), 3.5 * s * (1 - p.air * 0.4), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y - lift);
    ctx.scale(scale, scale);
    ctx.rotate(lean);
    // skis
    ctx.strokeStyle = P.night;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const o of [-3, 3]) {
      ctx.beginPath();
      ctx.moveTo(o - lean * 6, -9);
      ctx.lineTo(o + lean * 6, 9);
      ctx.stroke();
    }
    // poles
    ctx.strokeStyle = '#2B3A52';
    ctx.lineWidth = 1.1;
    for (const o of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(o * 6, -6);
      ctx.lineTo(o * 10, 6);
      ctx.stroke();
    }
    // legs + body
    ctx.fillStyle = P.night;
    ctx.fillRect(-4, -4, 8, 7);
    ctx.fillStyle = P.patrol;
    ctx.beginPath();
    ctx.ellipse(0, -8, 6.5, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#C8401A';
    ctx.fillRect(-6, -8, 12, 2);
    // helmet + goggles
    ctx.fillStyle = P.night;
    ctx.beginPath();
    ctx.arc(0, -15.5, 4.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.lodge;
    ctx.fillRect(-3.2, -15, 6.4, 2);
    ctx.restore();
    // badge floats above the helmet like a name tag (the whole skier stays visible), with a small pointer down to it
    const bx = p.x, by = p.y - lift - 20 * scale - 18;
    ctx.fillStyle = P.patrol;
    ctx.beginPath();
    ctx.moveTo(bx - 4, by + 9);
    ctx.lineTo(bx + 4, by + 9);
    ctx.lineTo(bx, by + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = P.snow;
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
    ctx.clip();
    if (opts.avatar && opts.avatar.complete && opts.avatar.naturalWidth > 0) {
      ctx.fillStyle = P.glacier;
      ctx.fillRect(bx - 10, by - 10, 20, 20);
      ctx.drawImage(opts.avatar, bx - 10, by - 12, 20, 24);
    } else {
      ctx.fillStyle = P.dusk;
      ctx.fillRect(bx - 10, by - 10, 20, 20);
      ctx.fillStyle = P.snow;
      ctx.font = '600 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.initials, bx, by + 0.5);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    ctx.strokeStyle = P.patrol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.stroke();
  }
}
