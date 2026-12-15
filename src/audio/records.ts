// Store previews for the focus records. Rainy Day previews the rain soundscape; the two
// classical records play a few bars generated in the browser: the opening of Bach's
// Prelude in C major (BWV 846) and a slow waltz after Satie's Gymnopédie No. 1 (both long
// in the public domain). Each preview is a short taste that fades by itself.
import { audioContext, bus, reverbSend, whenRunning } from './engine';
import { pluck } from './synth';
import { endPreview, previewAmbience } from './ambience';

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// MIDI numbers: C4 = 60.
const C3 = 48, D3 = 50, G2 = 43, B2 = 47, E3 = 52, A2 = 45;

let stopCurrent: (() => void) | null = null;
let ended: (() => void) | null = null;

/** The opening of the Prelude in C: each bar is one broken chord, played twice. */
function bach(ac: AudioContext, out: AudioNode, wet: AudioNode | null, t0: number): number {
  const bars = [
    [60, 64, 67, 72, 76], // C
    [60, 62, 69, 74, 77], // Dm7 over C
    [59, 62, 67, 74, 77], // G7 over B
    [60, 64, 67, 72, 76], // C
  ];
  const step = 0.17;
  let t = t0;
  for (const [a, b, c, d, e] of bars) {
    for (let half = 0; half < 2; half++) {
      const notes = [a, b, c, d, e, c, d, e];
      notes.forEach((n, i) => {
        const held = i < 2; // the two lowest notes ring on through the half bar
        pluck(ac, out, t + i * step, hz(n), { gain: held ? 0.11 : 0.085, decay: held ? 1.9 : 0.9, ratio: 1, index: 1.1, strike: 0.12, lowpass: 3200, wet: 0.35, wetNode: wet });
      });
      t += step * 8;
    }
  }
  return t - t0;
}

/** A slow waltz after Satie: low note on one, soft chord on two and three, the tune above. */
function waltz(ac: AudioContext, out: AudioNode, wet: AudioNode | null, t0: number): number {
  const beat = 0.62;
  const chords: [number, number[]][] = [
    [G2, [59, 62, 66]], [D3, [57, 61, 66]], [G2, [59, 62, 66]], [D3, [57, 61, 66]],
    [E3, [55, 59, 62]], [A2, [57, 60, 64]], [C3, [55, 60, 64]], [B2, [54, 59, 62]],
  ];
  // Tune: [bar, beat, midi, beats long]
  const tune: [number, number, number, number][] = [
    [2, 1, 78, 1], [2, 2, 81, 1], [3, 0, 79, 1], [3, 1, 78, 1], [3, 2, 73, 1],
    [4, 0, 71, 1], [4, 1, 73, 1], [4, 2, 74, 1], [5, 0, 69, 3], [6, 0, 66, 3], [7, 0, 67, 3],
  ];
  chords.forEach(([bass, chord], bar) => {
    const t = t0 + bar * beat * 3;
    pluck(ac, out, t, hz(bass), { gain: 0.12, decay: 2.2, ratio: 1, index: 0.9, strike: 0.15, lowpass: 2200, wet: 0.4, wetNode: wet });
    for (const b of [1, 2]) for (const n of chord) {
      pluck(ac, out, t + b * beat, hz(n), { gain: 0.045, decay: 1.2, ratio: 1, index: 0.8, strike: 0.12, lowpass: 2600, wet: 0.4, wetNode: wet });
    }
  });
  for (const [bar, b, n, len] of tune) {
    pluck(ac, out, t0 + (bar * 3 + b) * beat, hz(n), { gain: 0.1, decay: 0.9 + len * 0.6, ratio: 1, index: 1.3, strike: 0.1, lowpass: 3600, wet: 0.45, wetNode: wet });
  }
  return chords.length * 3 * beat;
}

/** Plays a record's preview. `onEnd` runs when it finishes or is stopped. */
export function previewRecord(id: string, volume: number, onEnd: () => void): void {
  stopRecordPreview();
  ended = onEnd;
  if (id === 'record-rainy') {
    previewAmbience('rain', volume, 8);
    const timer = window.setTimeout(finish, 8000);
    stopCurrent = () => { window.clearTimeout(timer); endPreview(); };
    return;
  }
  whenRunning(() => {
    const ac = audioContext();
    const sfx = bus('chime');
    if (!ac || !sfx) return;
    const out = ac.createGain();
    out.gain.value = Math.max(0.25, volume) * 1.4;
    out.connect(sfx);
    const t0 = ac.currentTime + 0.05;
    const length = id === 'record-bach' ? bach(ac, out, reverbSend(), t0) : waltz(ac, out, reverbSend(), t0);
    const total = Math.min(length, 12);
    out.gain.setValueAtTime(out.gain.value, t0 + total - 1.2);
    out.gain.linearRampToValueAtTime(0.0001, t0 + total + 0.4);
    const timer = window.setTimeout(finish, (total + 0.6) * 1000);
    stopCurrent = () => {
      window.clearTimeout(timer);
      out.gain.cancelScheduledValues(ac.currentTime);
      out.gain.setTargetAtTime(0, ac.currentTime, 0.08);
      window.setTimeout(() => out.disconnect(), 600);
    };
  });
}

function finish() {
  stopCurrent = null;
  const cb = ended;
  ended = null;
  cb?.();
}

export function stopRecordPreview(): void {
  stopCurrent?.();
  finish();
}
