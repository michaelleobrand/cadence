// Mechanical sound effects (tonearm, and later other tactile controls).
// One shared AudioContext with the chime, its own fixed-level bus (independent of
// the chime volume, music or ambience), and every call wrapped so an audio failure
// can never reach the timer or the UI.
import { audio } from '../timer/chime';
import type { ArmState } from '../components/tonearmMotion';
import liftUrl from '../assets/sfx/tonearm-cue-lift.mp3';
import releaseUrl from '../assets/sfx/tonearm-cue-release.mp3';
import swingUrl from '../assets/sfx/tonearm-swing.mp3';
import settleUrl from '../assets/sfx/tonearm-rest-settle.mp3';
import touchdownUrl from '../assets/sfx/stylus-touchdown.mp3';

const SOURCES = { lift: liftUrl, release: releaseUrl, swing: swingUrl, settle: settleUrl, touchdown: touchdownUrl };
type SfxName = keyof typeof SOURCES;

/** Per-effect levels, balanced by ear against each other; the bus sets the overall level. */
const LEVEL: Record<SfxName, number> = { lift: 0.55, release: 0.5, swing: 0.6, settle: 0.62, touchdown: 0.5 };
const BUS_LEVEL = 0.7;

let enabled = true;
let bytes: Promise<Partial<Record<SfxName, ArrayBuffer>>> | null = null;
let decoded: Promise<void> | null = null;
const buffers: Partial<Record<SfxName, AudioBuffer>> = {};
let bus: GainNode | null = null;

interface Voice { name: SfxName; src: AudioBufferSourceNode; gain: GainNode; startAt: number }
/** Sounds belonging to the tonearm's current movement: cancelled when the movement changes. */
let armVoices: Voice[] = [];

export function setSoundEffectsEnabled(on: boolean): void {
  enabled = on;
  if (!on) cancelArmSounds();
}

let gestureHooked = false;
/** Fetch the files early (no AudioContext needed, so no autoplay warnings), and decode on the first gesture. */
export function preloadSoundEffects(): void {
  if (!gestureHooked && typeof window !== 'undefined') {
    gestureHooked = true;
    const once = () => { primeSoundEffects(); window.removeEventListener('pointerdown', once, true); window.removeEventListener('keydown', once, true); };
    window.addEventListener('pointerdown', once, true);
    window.addEventListener('keydown', once, true);
  }
  bytes ??= Promise.all(
    (Object.keys(SOURCES) as SfxName[]).map((k) =>
      fetch(SOURCES[k]).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then((b) => [k, b] as const)),
  ).then((pairs) => Object.fromEntries(pairs.filter(([, b]) => b)) as Partial<Record<SfxName, ArrayBuffer>>);
}

/** Decode once the context exists (call from a user gesture, e.g. alongside unlockAudio). */
export function primeSoundEffects(): void {
  try {
    preloadSoundEffects();
    const ac = audio();
    if (!ac || decoded) return;
    decoded = bytes!.then(async (raw) => {
      await Promise.all((Object.keys(raw) as SfxName[]).map(async (k) => {
        try { buffers[k] = await ac.decodeAudioData(raw[k]!.slice(0)); } catch { /* skip this one */ }
      }));
    });
  } catch { /* audio is optional */ }
}

function outBus(ac: AudioContext): GainNode {
  if (!bus || bus.context !== ac) {
    bus = ac.createGain();
    bus.gain.value = BUS_LEVEL;
    bus.connect(ac.destination);
  }
  return bus;
}

function play(name: SfxName, delaySec = 0, opts: { gainCurve?: Float32Array; durationSec?: number } = {}): void {
  if (!enabled) return;
  const ac = audio();
  const buf = buffers[name];
  if (!ac || !buf || ac.state !== 'running') return;
  const startAt = ac.currentTime + 0.004 + Math.max(0, delaySec);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const gain = ac.createGain();
  if (opts.gainCurve && opts.durationSec) {
    gain.gain.value = 0;
    gain.gain.setValueCurveAtTime(opts.gainCurve, startAt, opts.durationSec);
  } else gain.gain.value = LEVEL[name];
  src.connect(gain).connect(outBus(ac));
  src.start(startAt);
  if (opts.durationSec) src.stop(startAt + opts.durationSec + 0.02);
  const voice: Voice = { name, src, gain, startAt };
  armVoices.push(voice);
  src.onended = () => { armVoices = armVoices.filter((v) => v !== voice); try { gain.disconnect(); } catch { /* already gone */ } };
}

/** Stop anything not yet heard, and quickly fade a whirr that is still running. Clicks already sounding ring out. */
export function cancelArmSounds(): void {
  const ac = audio();
  if (!ac) return;
  const now = ac.currentTime;
  for (const v of armVoices) {
    try {
      if (v.startAt > now + 0.002) v.src.stop();
      else if (v.name === 'swing') {
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setValueAtTime(v.gain.gain.value, now);
        v.gain.gain.linearRampToValueAtTime(0, now + 0.06);
        v.src.stop(now + 0.07);
      }
    } catch { /* already stopped */ }
  }
  armVoices = armVoices.filter((v) => v.startAt <= now + 0.002 && v.name !== 'swing');
}

/** Level follows the arm's speed (minimum-jerk profile), so the whirr rises and dies with the swing. */
function swingCurve(level: number): Float32Array {
  const n = 48, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    c[i] = level * (30 * t * t * (1 - t) * (1 - t)) / 1.875;
  }
  return c;
}

/**
 * Sound for each tonearm phase, scheduled against the phase's real duration.
 * Contact sounds land at the end of the lowering step, when the arm actually touches.
 */
let phaseToken = 0;
export function tonearmSound(state: ArmState, durationMs: number): void {
  try {
    cancelArmSounds();
    const token = ++phaseToken;
    if (!enabled) return;
    if (!ready()) {
      // First gesture of the visit: the files are still decoding. Play late by at
      // most a few frames, or not at all, and never for a phase that has moved on.
      const asked = performance.now();
      void decoded?.then(() => {
        const late = performance.now() - asked;
        if (token === phaseToken && late < 120) schedule(state, durationMs, late);
      });
      return;
    }
    schedule(state, durationMs, 0);
  } catch { /* never let sound affect the session */ }
}

function ready(): boolean {
  const ac = audio();
  return !!ac && ac.state === 'running' && Object.keys(buffers).length > 0;
}

function schedule(state: ArmState, durationMs: number, lateMs: number): void {
  try {
    const sec = Math.max(0, durationMs - lateMs) / 1000;
    const shift = -lateMs / 1000;
    switch (state) {
      case 'lifting': play('lift'); break;
      case 'liftingFromRest': play('release'); break;
      case 'movingToRest':
      case 'returning':
        if (sec > 0.2) play('swing', 0, { gainCurve: swingCurve(LEVEL.swing * Math.min(1, sec / 0.65)), durationSec: sec });
        break;
      // The cradle and the groove are met just before the lever finishes settling.
      case 'loweringToRest': play('settle', durationMs / 1000 * 0.82 + shift); break;
      case 'lowering': play('touchdown', durationMs / 1000 * 0.88 + shift); break;
      default: break;
    }
  } catch { /* never let sound affect the session */ }
}
