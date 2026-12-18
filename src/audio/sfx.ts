// Interface sounds. Short, warm and wooden (kalimba, marimba, soft bells, paper), tuned
// to one pentatonic scale so any two sounds that overlap still sound good together. Every
// play varies pitch and level slightly, and repeats are throttled, so they never grate.
import { bus, reverbSend, setBusLevel, whenRunning } from './engine';
import { NOTE as N, blip, crackle, noiseBurst, pluck, thump } from './synth';

export type Sfx =
  | 'tap' | 'press' | 'nav' | 'tab' | 'toggleOn' | 'toggleOff'
  | 'check' | 'uncheck' | 'allDone' | 'start' | 'pause' | 'resume'
  | 'coins' | 'streak' | 'record' | 'correct' | 'wrong' | 'error'
  | 'open' | 'close';

let enabled = true;
let level = 0.6;

// The bus and the reverb send follow the volume setting together. At the default volume
// (60%) the bus sits near 1, the level the sounds were tuned at.
const DRY = 1.6;
const WET = 0.9;

/** Called from the root when settings change. */
export function configureSfx(on: boolean, volume: number): void {
  enabled = on;
  level = Math.max(0, Math.min(1, volume));
  setBusLevel('sfx', level * DRY);
}

const rnd = (spread: number) => (Math.random() * 2 - 1) * spread;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

type Voice = (ac: AudioContext, out: AudioNode, t: number, wet: AudioNode | null) => void;

const SOUNDS: Record<Sfx, Voice> = {
  // A light wooden tick for ordinary buttons. The most frequent sound, so it stays the
  // softest, but loud enough to be felt on laptop speakers (about 8 dB under "press").
  tap: (ac, out, t) => {
    noiseBurst(ac, out, t, { gain: 0.2, dur: 0.028, freq: 2300 + rnd(300), q: 5 });
    blip(ac, out, t, 1500 + rnd(80), 1100, 0.1, 0.04);
  },
  // Primary actions: the tick plus a small marimba note.
  press: (ac, out, t, wet) => {
    noiseBurst(ac, out, t, { gain: 0.1, dur: 0.03, freq: 2000, q: 4 });
    pluck(ac, out, t + 0.005, N.D6, { gain: 0.13, decay: 0.22, ratio: 4, index: 1.6, detuneCents: rnd(12), wet: 0.12, wetNode: wet });
  },
  nav: (ac, out, t) => {
    noiseBurst(ac, out, t, { gain: 0.18, dur: 0.03, freq: 1700 + rnd(200), q: 4 });
    blip(ac, out, t, 1150 + rnd(60), 880, 0.085, 0.04);
  },
  tab: (ac, out, t) => {
    noiseBurst(ac, out, t, { gain: 0.07, dur: 0.025, freq: 2600, q: 5 });
    pluck(ac, out, t, pick([N.A5, N.B5, N.D6]), { gain: 0.12, decay: 0.18, ratio: 4, index: 1.4, detuneCents: rnd(10) });
  },
  toggleOn: (ac, out, t) => {
    pluck(ac, out, t, N.E5, { gain: 0.15, decay: 0.2, ratio: 4, index: 1.5 });
    pluck(ac, out, t + 0.06, N.B5, { gain: 0.17, decay: 0.28, ratio: 4, index: 1.8 });
  },
  toggleOff: (ac, out, t) => {
    pluck(ac, out, t, N.B5, { gain: 0.12, decay: 0.16, ratio: 4, index: 1.2, lowpass: 2600 });
    pluck(ac, out, t + 0.06, N.E5, { gain: 0.12, decay: 0.22, ratio: 4, index: 1.2, lowpass: 2200 });
  },
  // Ticking off a task: a bright two-note "ding-ding" from a small set of pairs.
  check: (ac, out, t, wet) => {
    const [a, b] = pick([[N.A5, N.D6], [N.B5, N.E6], [N.D6, N.Fs6]] as const);
    pluck(ac, out, t, a, { gain: 0.2, decay: 0.32, ratio: 4, index: 2.2, detuneCents: rnd(8), wet: 0.18, wetNode: wet });
    pluck(ac, out, t + 0.075, b, { gain: 0.24, decay: 0.55, ratio: 4, index: 2.6, detuneCents: rnd(8), wet: 0.25, wetNode: wet });
    pluck(ac, out, t + 0.08, b * 2, { gain: 0.035, decay: 0.4, ratio: 3.5, index: 1.2 });
  },
  uncheck: (ac, out, t) => {
    pluck(ac, out, t, N.Fs5, { gain: 0.1, decay: 0.18, ratio: 4, index: 1, lowpass: 2000 });
  },
  // Every task today done: a rising pentatonic run that lands on a bright chord.
  allDone: (ac, out, t, wet) => {
    [N.D6, N.E6, N.Fs6, N.A6, N.D7].forEach((f, i) =>
      pluck(ac, out, t + 0.16 + i * 0.07, f, { gain: 0.15 - i * 0.012, decay: 0.5 + i * 0.12, ratio: 3.5, index: 1.6, wet: 0.35, wetNode: wet }));
  },
  // Needle drop: a soft thump, a little crackle, then a warm two-note bell.
  start: (ac, out, t, wet) => {
    thump(ac, out, t, 0.32);
    crackle(ac, out, t + 0.02, 0.45, 26, 0.05);
    pluck(ac, out, t + 0.12, N.D5, { gain: 0.15, decay: 0.7, ratio: 4, index: 1.6, wet: 0.3, wetNode: wet });
    pluck(ac, out, t + 0.26, N.A5, { gain: 0.17, decay: 0.95, ratio: 4, index: 1.8, wet: 0.35, wetNode: wet });
  },
  pause: (ac, out, t) => {
    pluck(ac, out, t, N.A5, { gain: 0.13, decay: 0.24, ratio: 4, index: 1.2, lowpass: 1800 });
    pluck(ac, out, t + 0.09, N.D5, { gain: 0.13, decay: 0.34, ratio: 4, index: 1.2, lowpass: 1500 });
  },
  resume: (ac, out, t, wet) => {
    pluck(ac, out, t, N.D5, { gain: 0.13, decay: 0.24, ratio: 4, index: 1.4 });
    pluck(ac, out, t + 0.09, N.A5, { gain: 0.16, decay: 0.42, ratio: 4, index: 1.8, wet: 0.2, wetNode: wet });
  },
  // Coins: two quick glassy pings.
  coins: (ac, out, t, wet) => {
    pluck(ac, out, t, N.E6, { gain: 0.11, decay: 0.3, ratio: 3.5, index: 2.4, wet: 0.2, wetNode: wet });
    pluck(ac, out, t + 0.065, N.A6, { gain: 0.13, decay: 0.45, ratio: 3.5, index: 2.6, wet: 0.25, wetNode: wet });
  },
  streak: (ac, out, t, wet) => {
    noiseBurst(ac, out, t, { gain: 0.06, dur: 0.32, freq: 500, toFreq: 4200, q: 1.1, attack: 0.12 });
    [N.A5, N.D6, N.Fs6].forEach((f, i) => pluck(ac, out, t + 0.28 + i * 0.08, f, { gain: 0.14, decay: 0.6, ratio: 3.5, index: 1.5, wet: 0.35, wetNode: wet }));
  },
  record: (ac, out, t, wet) => {
    [N.D5, N.Fs5, N.A5, N.D6].forEach((f, i) => pluck(ac, out, t + i * 0.11, f, { gain: 0.14, decay: 1.1, ratio: 4, index: 1.6, wet: 0.4, wetNode: wet }));
  },
  // Lesson answers: an unmistakable bright "yes", and a soft, kind "not quite".
  correct: (ac, out, t, wet) => {
    pluck(ac, out, t, N.D6, { gain: 0.2, decay: 0.35, ratio: 4, index: 2.4, wet: 0.2, wetNode: wet });
    pluck(ac, out, t + 0.09, N.A6, { gain: 0.24, decay: 0.7, ratio: 4, index: 2.8, wet: 0.3, wetNode: wet });
    pluck(ac, out, t + 0.1, N.D7, { gain: 0.04, decay: 0.5, ratio: 3.5, index: 1.2 });
  },
  wrong: (ac, out, t) => {
    pluck(ac, out, t, N.E5, { gain: 0.13, decay: 0.2, ratio: 4, index: 1, lowpass: 1600 });
    pluck(ac, out, t + 0.1, N.C5, { gain: 0.13, decay: 0.32, ratio: 4, index: 1, lowpass: 1400 });
  },
  error: (ac, out, t) => {
    blip(ac, out, t, 230, 170, 0.16, 0.13);
  },
  open: (ac, out, t) => {
    noiseBurst(ac, out, t, { gain: 0.08, dur: 0.16, freq: 700, toFreq: 2600, q: 1.2, attack: 0.05 });
  },
  close: (ac, out, t) => {
    noiseBurst(ac, out, t, { gain: 0.06, dur: 0.13, freq: 2400, toFreq: 800, q: 1.2, attack: 0.03 });
  },
};

const lastPlayed = new Map<Sfx, number>();
let windowStart = 0;
let inWindow = 0;

/** Plays an interface sound if interface sounds are on. Safe to call anywhere. */
export function playSfx(name: Sfx, opts: { force?: boolean; delay?: number } = {}): void {
  if ((!enabled || level <= 0) && !opts.force) return;
  whenRunning((ac) => play(ac, name, opts));
}

function play(ac: AudioContext, name: Sfx, opts: { force?: boolean; delay?: number }): void {
  const out = bus('sfx');
  if (!out) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? 0) < 45) return; // double events (label + input)
  if (now - windowStart > 1000) { windowStart = now; inWindow = 0; }
  if (++inWindow > 14) return; // a burst of clicks never becomes a wall of sound
  lastPlayed.set(name, now);
  const v = ac.createGain();
  v.gain.value = 1 + rnd(0.08);
  v.connect(out);
  // The reverb send follows the same volume as the dry sound.
  const send = reverbSend();
  const wet = ac.createGain();
  wet.gain.value = level * WET;
  if (send) wet.connect(send);
  SOUNDS[name](ac, v, ac.currentTime + 0.005 + (opts.delay ?? 0), wet);
  window.setTimeout(() => { v.disconnect(); wet.disconnect(); }, 3500 + (opts.delay ?? 0) * 1000);
}

export const SFX_NAMES = Object.keys(SOUNDS) as Sfx[];
