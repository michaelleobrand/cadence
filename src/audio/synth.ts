// Small synthesis voices shared by the interface sounds, the chime and the soundscapes.
// Each schedules itself at time `t` on the audio clock and cleans up after it ends.
import { noiseBuffer } from './engine';

export const NOTE = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.26, Fs5: 739.99, G5: 783.99, A5: 880.0, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, Fs6: 1479.98, G6: 1567.98, A6: 1760.0, B6: 1975.53, D7: 2349.32,
} as const;

function env(g: AudioParam, t: number, peak: number, attack: number, decay: number) {
  g.setValueAtTime(0.0001, t);
  g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

export interface PluckOpts {
  gain?: number;
  decay?: number;
  /** Modulator ratio: 4 gives a woody marimba/kalimba, 3.5 a glassy bell. */
  ratio?: number;
  /** Brightness of the strike. */
  index?: number;
  /** How quickly the strike mellows, in seconds. */
  strike?: number;
  detuneCents?: number;
  /** Extra send to the shared room, 0 to 1. */
  wet?: number;
  wetNode?: AudioNode | null;
  lowpass?: number;
}

/** A struck tone: FM with a fast-decaying index (bright attack, round tail) plus a sine body. */
export function pluck(ac: AudioContext, out: AudioNode, t: number, freq: number, o: PluckOpts = {}): OscillatorNode[] {
  const { gain = 0.3, decay = 0.6, ratio = 4, index = 2.4, strike = 0.06, detuneCents = 0, wet = 0, wetNode = null, lowpass } = o;
  const f = freq * Math.pow(2, detuneCents / 1200);
  const car = ac.createOscillator();
  const mod = ac.createOscillator();
  const modGain = ac.createGain();
  const amp = ac.createGain();
  car.frequency.value = f;
  mod.frequency.value = f * ratio;
  modGain.gain.setValueAtTime(f * index, t);
  modGain.gain.exponentialRampToValueAtTime(f * 0.02, t + strike);
  mod.connect(modGain).connect(car.frequency);
  env(amp.gain, t, gain, 0.003, decay);
  let last: AudioNode = amp;
  car.connect(amp);
  if (lowpass) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = lowpass; lp.Q.value = 0.5;
    amp.connect(lp); last = lp;
  }
  last.connect(out);
  if (wet > 0 && wetNode) { const s = ac.createGain(); s.gain.value = wet; last.connect(s).connect(wetNode); }
  // A soft sine body an octave down gives warmth without muddying the strike.
  const body = ac.createOscillator();
  const bodyAmp = ac.createGain();
  body.frequency.value = f / 2;
  env(bodyAmp.gain, t, gain * 0.18, 0.006, decay * 0.7);
  body.connect(bodyAmp).connect(out);
  const end = t + decay + 0.1;
  const nodes = [car, mod, body];
  for (const o2 of nodes) { o2.start(t); o2.stop(end); }
  return nodes;
}

/** A short sine "blip" that glides from `from` to `to` Hz. Cute and round. */
export function blip(ac: AudioContext, out: AudioNode, t: number, from: number, to: number, gain = 0.2, dur = 0.09): void {
  const o = ac.createOscillator();
  const a = ac.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur * 0.8);
  env(a.gain, t, gain, 0.004, dur);
  o.connect(a).connect(out);
  o.start(t); o.stop(t + dur + 0.05);
}

/** Band-passed noise: wood ticks, paper swishes, crackle. Frequencies can glide. */
export function noiseBurst(ac: AudioContext, out: AudioNode, t: number, o: { gain?: number; dur?: number; freq?: number; toFreq?: number; q?: number; attack?: number; type?: BiquadFilterType } = {}): void {
  const { gain = 0.2, dur = 0.04, freq = 2400, toFreq, q = 3, attack = 0.002, type = 'bandpass' } = o;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const off = Math.random() * 1.5;
  const f = ac.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (toFreq) f.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
  const a = ac.createGain();
  env(a.gain, t, gain, attack, dur);
  src.connect(f).connect(a).connect(out);
  src.start(t, off, dur + attack + 0.05);
}

/** A soft low thump, like a needle settling into a groove. */
export function thump(ac: AudioContext, out: AudioNode, t: number, gain = 0.4): void {
  blip(ac, out, t, 120, 46, gain, 0.22);
}

/** Random vinyl crackle for a short stretch. */
export function crackle(ac: AudioContext, out: AudioNode, t: number, seconds: number, perSecond = 30, gain = 0.06): void {
  const n = Math.round(seconds * perSecond);
  for (let i = 0; i < n; i++) {
    const at = t + Math.random() * seconds;
    noiseBurst(ac, out, at, { gain: gain * (0.3 + Math.random()), dur: 0.002 + Math.random() * 0.004, freq: 2500 + Math.random() * 3500, q: 1.5, attack: 0.0005 });
  }
}
