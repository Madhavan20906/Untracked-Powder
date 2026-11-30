/** FNV-1a 32-bit hash of a string. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export type Rng = () => number;

/** mulberry32: small, fast, good enough for level generation. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randInt = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

export function pick<T>(rng: Rng, arr: readonly T[]): T {
  const v = arr[Math.floor(rng() * arr.length)];
  if (v === undefined) throw new Error('pick from empty array');
  return v;
}

/** 2D value noise on a lattice of size `step`, smoothstep-interpolated. Returns 0..1. */
export function valueNoise(rng: Rng, w: number, h: number, step: number): number[] {
  const gw = Math.ceil(w / step) + 2;
  const gh = Math.ceil(h / step) + 2;
  const g: number[] = [];
  for (let i = 0; i < gw * gh; i++) g.push(rng());
  const at = (x: number, y: number) => g[y * gw + x] ?? 0;
  const sm = (t: number) => t * t * (3 - 2 * t);
  const out: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = x / step, fy = y / step;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = sm(fx - x0), ty = sm(fy - y0);
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out.push(a + (b - a) * ty);
    }
  }
  return out;
}

/** Two-octave value noise, normalised to 0..1. */
export function noise2(rng: Rng, w: number, h: number, step: number): number[] {
  const a = valueNoise(rng, w, h, step);
  const b = valueNoise(rng, w, h, step / 2);
  const mix = a.map((v, i) => v * 0.68 + (b[i] ?? 0) * 0.32);
  const lo = Math.min(...mix), hi = Math.max(...mix);
  return mix.map((v) => (hi - lo < 1e-9 ? 0.5 : (v - lo) / (hi - lo)));
}
