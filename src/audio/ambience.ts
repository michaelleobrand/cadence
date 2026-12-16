// Built-in focus soundscapes, all generated in the browser so they work offline and in
// every preview. Noise-based scapes loop pre-built buffers; the lo-fi side is composed live
// from a small chord loop, a bass line, soft drums and a kalimba melody that never quite
// repeats.
import { bus, existingContext, onAudioRunning, reverbSend, setBusLevel, whenRunning } from './engine';
import { NOTE as N, pluck } from './synth';

export type Ambience = 'off' | 'rain' | 'vinyl' | 'brown' | 'lofi';

export const AMBIENCES: { id: Exclude<Ambience, 'off'>; name: string; blurb: string }[] = [
  { id: 'lofi', name: 'Lantern lo-fi', blurb: 'Slow chords, soft drums, a kalimba that wanders' },
  { id: 'rain', name: 'Soft rain', blurb: 'Rain on the window, a distant hush' },
  { id: 'vinyl', name: 'Vinyl room', blurb: 'Crackle and warm room tone between songs' },
  { id: 'brown', name: 'Brown noise', blurb: 'A deep, steady hush for blocking out noise' },
];

export function ambienceName(id: Ambience): string {
  return AMBIENCES.find((a) => a.id === id)?.name ?? 'Off';
}

interface Scape { stop(fade: number): void }

const buffers = new Map<string, AudioBuffer>();

function makeBuffer(ac: AudioContext, key: string, seconds: number, fill: (d: Float32Array[], sr: number) => void): AudioBuffer {
  const k = `${key}@${ac.sampleRate}`;
  const hit = buffers.get(k);
  if (hit) return hit;
  const len = Math.floor(seconds * ac.sampleRate);
  const b = ac.createBuffer(2, len, ac.sampleRate);
  fill([b.getChannelData(0), b.getChannelData(1)], ac.sampleRate);
  // Cross-fade the loop point so the seam is inaudible.
  const xf = Math.floor(ac.sampleRate * 0.25);
  for (const d of [b.getChannelData(0), b.getChannelData(1)]) {
    for (let i = 0; i < xf; i++) { const w = i / xf; d[i] = d[i] * w + d[len - xf + i] * (1 - w); }
  }
  buffers.set(k, b);
  return b;
}

const pink = (ac: AudioContext) => makeBuffer(ac, 'pink', 7.3, (ch) => {
  for (const d of ch) {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
});

const brown = (ac: AudioContext) => makeBuffer(ac, 'brown', 8.1, (ch) => {
  for (const d of ch) {
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.2;
    }
  }
});

const crackles = (ac: AudioContext) => makeBuffer(ac, 'crackle', 6.7, (ch, sr) => {
  for (const d of ch) {
    const n = Math.round((d.length / sr) * 22);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.random() * (d.length - 400));
      const amp = Math.random() < 0.06 ? 0.5 + Math.random() * 0.3 : 0.05 + Math.random() * 0.18;
      const len = 20 + Math.floor(Math.random() * (amp > 0.4 ? 260 : 90));
      for (let i = 0; i < len; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (len * 0.25));
    }
  }
});

const drops = (ac: AudioContext) => makeBuffer(ac, 'drops', 9.4, (ch, sr) => {
  for (const d of ch) {
    const n = Math.round((d.length / sr) * 9);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.random() * (d.length - sr * 0.08));
      const f = 1800 + Math.random() * 2600;
      const amp = 0.03 + Math.random() * 0.07;
      const len = Math.floor(sr * (0.02 + Math.random() * 0.04));
      for (let i = 0; i < len; i++) {
        const tt = i / sr;
        d[at + i] += Math.sin(2 * Math.PI * f * tt * (1 + tt * 6)) * amp * Math.exp(-i / (len * 0.22));
      }
    }
  }
});

function loop(ac: AudioContext, buf: AudioBuffer, out: AudioNode, gain: number, chain: AudioNode[] = []): AudioBufferSourceNode {
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ac.createGain();
  g.gain.value = gain;
  let node: AudioNode = src;
  for (const c of chain) { node.connect(c); node = c; }
  node.connect(g).connect(out);
  src.start(ac.currentTime, Math.random() * buf.duration);
  return src;
}

function filter(ac: AudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ac.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  return f;
}

/** A very slow wobble on a filter, so noise breathes instead of droning. */
function drift(ac: AudioContext, param: AudioParam, hz: number, depth: number): OscillatorNode {
  const lfo = ac.createOscillator();
  const g = ac.createGain();
  lfo.frequency.value = hz;
  g.gain.value = depth;
  lfo.connect(g).connect(param);
  lfo.start();
  return lfo;
}

function noiseScape(ac: AudioContext, out: GainNode, kind: 'rain' | 'vinyl' | 'brown'): Scape {
  const nodes: AudioScheduledSourceNode[] = [];
  if (kind === 'rain') {
    const lp = filter(ac, 'lowpass', 4600);
    nodes.push(loop(ac, pink(ac), out, 0.55, [filter(ac, 'highpass', 380), lp]));
    nodes.push(drift(ac, lp.frequency, 0.045, 900));
    nodes.push(loop(ac, brown(ac), out, 0.3, [filter(ac, 'lowpass', 420)]));
    nodes.push(loop(ac, drops(ac), out, 0.55, [filter(ac, 'highpass', 900)]));
  } else if (kind === 'vinyl') {
    nodes.push(loop(ac, brown(ac), out, 0.45, [filter(ac, 'lowpass', 800)]));
    nodes.push(loop(ac, pink(ac), out, 0.04, [filter(ac, 'highpass', 4800)]));
    nodes.push(loop(ac, crackles(ac), out, 0.8, [filter(ac, 'bandpass', 3000, 0.4)]));
  } else {
    const lp = filter(ac, 'lowpass', 620);
    nodes.push(loop(ac, brown(ac), out, 0.5, [lp]));
    nodes.push(drift(ac, lp.frequency, 0.06, 220));
  }
  return { stop: () => { for (const n of nodes) { try { n.stop(); } catch { /* done */ } } } };
}

// ---- Lantern lo-fi -------------------------------------------------------------------

const D = { G2: 98.0, Fs2: 92.5, E2: 82.41, D2: 73.42 };
const CHORDS: { root: number; notes: number[] }[] = [
  { root: D.G2, notes: [196.0, 246.94, 293.66, 369.99] },   // Gmaj7
  { root: D.Fs2, notes: [185.0, 220.0, 277.18, 329.63] },   // F#m7
  { root: D.E2, notes: [164.81, 196.0, 246.94, 293.66] },   // Em7
  { root: D.D2, notes: [146.83, 185.0, 220.0, 277.18] },    // Dmaj7
];
const SCALE = [N.D5, N.E5, N.Fs5, N.A5, N.B5, N.D6, N.E6];

function keys(ac: AudioContext, out: AudioNode, t: number, f: number, gain: number, wow: AudioNode) {
  for (const det of [-5, 6]) {
    const car = ac.createOscillator();
    const mod = ac.createOscillator();
    const mg = ac.createGain();
    const a = ac.createGain();
    car.frequency.value = f; mod.frequency.value = f;
    car.detune.value = det; wow.connect(car.detune);
    mg.gain.setValueAtTime(f * 1.1, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.9);
    mod.connect(mg).connect(car.frequency);
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    car.connect(a).connect(out);
    car.start(t); mod.start(t); car.stop(t + 3.3); mod.stop(t + 3.3);
  }
}

function drum(ac: AudioContext, out: AudioNode, t: number, kind: 'kick' | 'snare' | 'hat', gain: number, noiseBuf: AudioBuffer) {
  if (kind === 'kick') {
    const o = ac.createOscillator(); const a = ac.createGain();
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.16);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(gain, t + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(a).connect(out); o.start(t); o.stop(t + 0.35);
    return;
  }
  const src = ac.createBufferSource(); src.buffer = noiseBuf;
  const f = kind === 'snare' ? filter(ac, 'bandpass', 1700, 0.7) : filter(ac, 'highpass', 7200, 0.7);
  const a = ac.createGain(); const len = kind === 'snare' ? 0.16 : 0.035;
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(gain, t + 0.003); a.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(a).connect(out); src.start(t, Math.random() * 3, len + 0.05);
}

function lofiScape(ac: AudioContext, out: GainNode): Scape {
  const bpm = 72, beat = 60 / bpm, eighth = beat / 2, bar = beat * 4;
  const mix = ac.createGain(); mix.gain.value = 1.15;
  const tone = filter(ac, 'lowpass', 3800, 0.5);
  mix.connect(tone).connect(out);
  const keysBus = ac.createGain(); keysBus.gain.value = 1; keysBus.connect(filter(ac, 'lowpass', 1900, 0.4)).connect(mix);
  const wet = ac.createGain(); wet.gain.value = 0.45; const send = reverbSend(); if (send) wet.connect(send);
  const wowLfo = ac.createOscillator(); const wow = ac.createGain();
  wowLfo.frequency.value = 0.27; wow.gain.value = 7; wowLfo.connect(wow); wowLfo.start();
  const bed = loop(ac, crackles(ac), mix, 0.22, [filter(ac, 'bandpass', 2800, 0.4)]);
  const hiss = loop(ac, pink(ac), mix, 0.018, [filter(ac, 'highpass', 5000)]);
  const noiseBuf = pink(ac);

  // A two-bar motif that repeats with small changes, so it sounds composed, not random.
  const makeMotif = () => Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 0.55 : 0.22) > Math.random() ? Math.floor(Math.random() * SCALE.length) : -1);
  let motif = makeMotif();
  let barIndex = 0;
  let nextBarAt = ac.currentTime + 0.12;
  let stopped = false;

  const scheduleBar = (t0: number, n: number) => {
    const chord = CHORDS[n % CHORDS.length];
    if (n % 8 === 0 && n > 0) motif = makeMotif();
    // Chords: a slow strum on 1, a lighter re-strike on the "and" of 3.
    chord.notes.forEach((f, i) => keys(ac, keysBus, t0 + i * 0.028, f, 0.05, wow));
    chord.notes.slice(1).forEach((f, i) => keys(ac, keysBus, t0 + beat * 2.5 + i * 0.02, f * 2, 0.022, wow));
    // Bass.
    keys(ac, mix, t0, chord.root, 0.09, wow);
    keys(ac, mix, t0 + beat * 2.5, chord.root, 0.06, wow);
    // Drums with a lazy swing.
    for (let e = 0; e < 8; e++) {
      const swing = e % 2 === 1 ? eighth * 0.16 : 0;
      const t = t0 + e * eighth + swing;
      drum(ac, mix, t, 'hat', e % 2 === 0 ? 0.03 : 0.018, noiseBuf);
      if (e === 0 || e === 5) drum(ac, mix, t, 'kick', 0.42, noiseBuf);
      if (e === 2 || e === 6) drum(ac, mix, t, 'snare', 0.085, noiseBuf);
    }
    // Melody: the motif over two bars, with a gentle chance to leave a note out.
    const half = (n % 2) * 8;
    for (let s = 0; s < 8; s++) {
      const deg = motif[half + s];
      if (deg < 0 || Math.random() < 0.12) continue;
      const t = t0 + s * eighth + (s % 2 ? eighth * 0.16 : 0);
      pluck(ac, mix, t, SCALE[deg], { gain: 0.075, decay: 0.9, ratio: 4, index: 1.8, detuneCents: (Math.random() - 0.5) * 8, wet: 0.5, wetNode: wet });
    }
  };

  const tick = () => {
    if (stopped) return;
    while (nextBarAt < ac.currentTime + 1.6) {
      scheduleBar(nextBarAt, barIndex++);
      nextBarAt += bar;
    }
  };
  tick();
  const id = window.setInterval(tick, 200);
  return {
    stop: () => {
      stopped = true;
      window.clearInterval(id);
      for (const n of [bed, hiss, wowLfo]) { try { n.stop(); } catch { /* done */ } }
      window.setTimeout(() => { mix.disconnect(); wet.disconnect(); keysBus.disconnect(); }, 4000);
    },
  };
}

// ---- Playback manager ------------------------------------------------------------------

let current: { kind: Ambience; gain: GainNode; scape: Scape } | null = null;
let wanted: Ambience = 'off';
let session: { kind: Ambience; volume: number } | null = null;
let previewing = false;
let previewTimer = 0;
let previewKind: Exclude<Ambience, 'off'> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** For the interface: tells subscribers when a preview starts or ends. */
export function subscribeAmbience(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The soundscape being previewed right now, if any. */
export function previewingKind(): Exclude<Ambience, 'off'> | null {
  return previewKind;
}

/**
 * Starts (or keeps) a soundscape, fading in. A different one cross-fades. If audio isn't
 * running yet, it starts with the person's first tap (see below).
 */
function playAmbience(kind: Ambience, volume: number): void {
  if (kind === 'off' || volume <= 0) { fadeOut(0.8); wanted = 'off'; return; }
  wanted = kind;
  whenRunning((ac) => { if (wanted === kind) start(ac, kind, volume); });
}

function start(ac: AudioContext, kind: Exclude<Ambience, 'off'>, volume: number): void {
  const out = bus('ambience');
  if (!out) return;
  setBusLevel('ambience', volume * 0.9, 0.3);
  if (current?.kind === kind) return;
  fadeOut(1.2);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(1, ac.currentTime + 2.2);
  gain.connect(out);
  const scape = kind === 'lofi' ? lofiScape(ac, gain) : noiseScape(ac, gain, kind);
  current = { kind, gain, scape };
}

function fadeOut(fade: number): void {
  const ac = existingContext();
  const c = current;
  current = null;
  if (!c || !ac) return;
  // Fade from wherever it is now, even halfway through fading in.
  const g = c.gain.gain;
  if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(ac.currentTime);
  else { const v = g.value; g.cancelScheduledValues(ac.currentTime); g.setValueAtTime(v, ac.currentTime); }
  g.setTargetAtTime(0, ac.currentTime, fade / 4);
  window.setTimeout(() => { c.scape.stop(0); c.gain.disconnect(); }, fade * 1000 + 300);
}

// A session that was already running when the page loaded (or before audio was allowed)
// gets its soundscape as soon as the person's first tap lets audio start.
onAudioRunning(() => {
  if (!previewing && session) playAmbience(session.kind, session.volume);
});

/**
 * What the focus session wants to hear right now (null for silence). A preview that is
 * playing finishes first, then hands back to this.
 */
export function setSessionAmbience(kind: Ambience | null, volume: number, fade = 0.8): void {
  session = kind && kind !== 'off' && volume > 0 ? { kind, volume } : null;
  if (previewing) return;
  if (session) playAmbience(session.kind, session.volume);
  else { wanted = 'off'; fadeOut(fade); }
}

export function ambiencePlaying(): Ambience {
  return current?.kind ?? 'off';
}

/** A short taste of a soundscape (Settings and the Store). */
export function previewAmbience(kind: Exclude<Ambience, 'off'>, volume: number, seconds = 8): void {
  previewing = true;
  previewKind = kind;
  playAmbience(kind, Math.max(volume, 0.35));
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(endPreview, seconds * 1000);
  notify();
}

export function endPreview(): void {
  window.clearTimeout(previewTimer);
  if (!previewing) return;
  previewing = false;
  previewKind = null;
  if (session) playAmbience(session.kind, session.volume);
  else { wanted = 'off'; fadeOut(1.5); }
  notify();
}

export function isPreviewing(): boolean {
  return previewing;
}
