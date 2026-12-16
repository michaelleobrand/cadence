// One shared AudioContext for every sound in Cadence: interface effects, the completion
// chime and the focus soundscapes. Everything is synthesised here: no audio files, no
// network.
//
// Browsers only let audio start from a tap or a key press. So the context is created, or
// woken, only by one (the first anywhere in the app, not only the Study button), and a
// sound asked for while audio is still asleep is dropped unless that tap is waking it.
// Kept instead, every such sound would burst out together on the first tap.

export type Bus = 'sfx' | 'chime' | 'ambience';

let ctx: AudioContext | null = null;
let buses: Record<Bus, GainNode> | null = null;
let roomSend: GainNode | null = null;
let noise: AudioBuffer | null = null;
/** Bus levels, kept from before the context exists: settings load before the first tap. */
const levels: Record<Bus, number> = { sfx: 0.96, chime: 1, ambience: 1 };
/** When the person last tapped or pressed a key in this page (performance.now()). */
let lastGesture = -Infinity;
const runningListeners = new Set<() => void>();

type AudioCtor = typeof AudioContext;
function ctor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext ?? null;
}

function build(ac: AudioContext) {
  // A gentle limiter so overlapping sounds never clip.
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 6;
  limiter.attack.value = 0.003; limiter.release.value = 0.2;
  const master = ac.createGain();
  master.gain.value = 1;
  master.connect(limiter).connect(ac.destination);
  buses = { sfx: ac.createGain(), chime: ac.createGain(), ambience: ac.createGain() };
  for (const name of Object.keys(buses) as Bus[]) {
    buses[name].gain.value = levels[name];
    buses[name].connect(master);
  }
  // A small warm room for bell tails.
  const room = ac.createConvolver();
  room.buffer = roomImpulse(ac, 1.8);
  roomSend = ac.createGain();
  roomSend.gain.value = 1;
  roomSend.connect(room).connect(master);
  ac.addEventListener('statechange', () => {
    if (ac.state === 'running') runningListeners.forEach((l) => l());
  });
}

/**
 * The shared context, created and woken if need be. Call it only while handling a tap or
 * a key press: any earlier, browsers keep the context silent and warn in the console.
 */
export function audioContext(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = ctor();
      if (!AC) return null;
      ctx = new AC({ latencyHint: 'interactive' });
      build(ctx);
    }
    if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

/** The context if there is one, without creating or waking it: for fades and clean-up. */
export function existingContext(): AudioContext | null {
  return ctx;
}

/** The context, only if sound can be heard right now. */
export function runningContext(): AudioContext | null {
  return ctx?.state === 'running' ? ctx : null;
}

/** True while the page handles a tap or key press, when browsers let audio start. */
function inGesture(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return ua ? ua.isActive : performance.now() - lastGesture < 1000;
}

/**
 * Runs `fn` once audio is running: right away, or, when the person's tap is what wakes
 * audio up, as soon as it has started. Any other time the sound is dropped.
 */
export function whenRunning(fn: (ac: AudioContext) => void): void {
  if (ctx?.state === 'running') { fn(ctx); return; }
  if (!inGesture()) return;
  const ac = audioContext();
  if (!ac) return;
  const asked = performance.now();
  void ac.resume().then(() => {
    // A sound well after the tap that asked for it reads as a glitch, so it is skipped.
    if (ac.state === 'running' && performance.now() - asked < 600) fn(ac);
  }).catch(() => {});
}

/** Calls `listener` each time audio starts running: after the first tap, or a system pause. */
export function onAudioRunning(listener: () => void): () => void {
  runningListeners.add(listener);
  return () => { runningListeners.delete(listener); };
}

/** True once sound can actually be heard (context created and running). */
export function audioReady(): boolean {
  return ctx?.state === 'running';
}

export function bus(name: Bus): GainNode | null {
  return ctx && buses ? buses[name] : null;
}

/** Feed for the shared reverb. Connect a source's gain node to it for a soft tail. */
export function reverbSend(): GainNode | null {
  return ctx ? roomSend : null;
}

/** Sets a bus's level now, or for when audio starts if it hasn't yet. */
export function setBusLevel(name: Bus, level: number, ramp = 0.08): void {
  const v = Math.max(0, Math.min(1.6, level));
  levels[name] = v;
  if (!ctx || !buses) return;
  const g = buses[name].gain;
  g.cancelScheduledValues(ctx.currentTime);
  g.setTargetAtTime(v, ctx.currentTime, ramp / 3);
}

/** Two seconds of white noise, shared by every noisy sound. */
export function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ac.sampleRate) return noise;
  const len = Math.floor(ac.sampleRate * 2);
  const b = ac.createBuffer(1, len, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noise = b;
  return b;
}

function roomImpulse(ac: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds);
  const b = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += 0.35 * ((Math.random() * 2 - 1) - lp); // darker, woodier tail
      d[i] = lp * Math.pow(1 - t, 3.2) * 0.6;
    }
  }
  return b;
}

let installed = false;
/**
 * Wakes audio on the person's first tap or key press anywhere, and again whenever the page
 * comes back after the system paused audio (Safari interruptions, sleep).
 */
export function installAudioUnlock(): () => void {
  if (installed || typeof window === 'undefined') return () => {};
  installed = true;
  // Let Web Audio play through the iPhone silent switch where Safari supports it.
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
  } catch { /* not supported */ }
  // A finger counts as a tap only when it lifts, so a touch's pointerdown is noted but
  // doesn't try to start audio, which would only earn a console warning.
  const unlock = () => {
    lastGesture = performance.now();
    if (inGesture()) audioContext();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
  };
  const opts = { capture: true, passive: true } as const;
  const events = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
  for (const e of events) window.addEventListener(e, unlock, opts);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    installed = false;
    for (const e of events) window.removeEventListener(e, unlock, opts);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
