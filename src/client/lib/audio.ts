// WebAudio-synthesised sound. Muted by default; nothing loads until the player unmutes.
let ac: AudioContext | null = null;
let wind: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
let muted = true;

function ctx(): AudioContext | null {
  if (muted) return null;
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
    return ac;
  } catch {
    return null;
  }
}

function noise(a: AudioContext, seconds: number): AudioBuffer {
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export const isMuted = (): boolean => muted;

export function setMuted(m: boolean): void {
  muted = m;
  if (m) stopWind();
}

export function startWind(): void {
  const a = ctx();
  if (!a || wind) return;
  const src = a.createBufferSource();
  src.buffer = noise(a, 2);
  src.loop = true;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 420;
  const gain = a.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(0.09, a.currentTime + 0.8);
  src.connect(f).connect(gain).connect(a.destination);
  src.start();
  wind = { src, gain };
}

export function stopWind(): void {
  if (!wind || !ac) return;
  const w = wind;
  wind = null;
  w.gain.gain.linearRampToValueAtTime(0, ac.currentTime + 0.4);
  setTimeout(() => { try { w.src.stop(); } catch { /* already stopped */ } }, 500);
}

/** Carve swish, panned toward the turn. */
export function swish(dir: number, strength = 1): void {
  const a = ctx();
  if (!a) return;
  const src = a.createBufferSource();
  src.buffer = noise(a, 0.35);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(900, a.currentTime);
  f.frequency.exponentialRampToValueAtTime(2600, a.currentTime + 0.25);
  f.Q.value = 1.2;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.22 * strength, a.currentTime + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.32);
  const pan = a.createStereoPanner();
  pan.pan.value = Math.max(-1, Math.min(1, dir * 0.7));
  src.connect(f).connect(g).connect(pan).connect(a.destination);
  src.start();
}

export function thump(): void {
  const a = ctx();
  if (!a) return;
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, a.currentTime);
  o.frequency.exponentialRampToValueAtTime(45, a.currentTime + 0.2);
  const g = a.createGain();
  g.gain.setValueAtTime(0.5, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.25);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + 0.3);
}

export function chime(): void {
  const a = ctx();
  if (!a) return;
  [784, 988, 1319].forEach((hz, i) => {
    const o = a.createOscillator();
    o.type = 'triangle';
    o.frequency.value = hz;
    const g = a.createGain();
    const t = a.currentTime + i * 0.09;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 1);
  });
}

export function tick(): void {
  const a = ctx();
  if (!a) return;
  const o = a.createOscillator();
  o.type = 'square';
  o.frequency.value = 180;
  const g = a.createGain();
  g.gain.setValueAtTime(0.05, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.06);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + 0.08);
}
