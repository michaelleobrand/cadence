// One shared AudioContext for every sound in Cadence: interface effects, the completion
// chime and the focus soundscapes. Browsers only let audio start after the person has
// interacted with the page, so the context is created (or resumed) from the first tap or
// key press anywhere, not only from the Study button. Everything is synthesised here: no
// audio files, no network.

export type Bus = 'sfx' | 'chime' | 'ambience';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let buses: Record<Bus, GainNode> | null = null;
let room: ConvolverNode | null = null;
let roomSend: GainNode | null = null;
let noise: AudioBuffer | null = null;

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
  master = ac.createGain();
  master.gain.value = 1;
  master.connect(limiter).connect(ac.destination);
  buses = { sfx: ac.createGain(), chime: ac.createGain(), ambience: ac.createGain() };
  for (const b of Object.values(buses)) b.connect(master);
  // A small warm room for bell tails.
  room = ac.createConvolver();
  room.buffer = roomImpulse(ac, 1.8);
  roomSend = ac.createGain();
  roomSend.gain.value = 1;
  roomSend.connect(room).connect(master);
}

/** The context, created on demand. Returns null where Web Audio is unavailable. */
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

/**
 * Runs `fn` once audio is running: right away, or after the pending resume finishes
 * (the first tap both unlocks audio and asks for a sound). Never retries more than once.
 */
export function whenRunning(fn: (ac: AudioContext) => void): void {
  const ac = audioContext();
  if (!ac) return;
  if (ac.state === 'running') { fn(ac); return; }
  void ac.resume().then(() => { if (ac.state === 'running') fn(ac); }).catch(() => {});
}

/** True once sound can actually be heard (context created and running). */
export function audioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}

export function bus(name: Bus): GainNode | null {
  return audioContext() ? buses![name] : null;
}

/** Feed for the shared reverb. Connect a source's gain node to it for a soft tail. */
export function reverbSend(): GainNode | null {
  return audioContext() ? roomSend : null;
}

export function setBusLevel(name: Bus, level: number, ramp = 0.08): void {
  const ac = ctx;
  if (!ac || !buses) return;
  const g = buses[name].gain;
  const v = Math.max(0, Math.min(1.5, level));
  g.cancelScheduledValues(ac.currentTime);
  g.setTargetAtTime(v, ac.currentTime, ramp / 3);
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
 * Creates or resumes the context on the first real interaction, and again whenever the
 * page comes back after the system paused audio (Safari interruptions, sleep).
 */
export function installAudioUnlock(): () => void {
  if (installed || typeof window === 'undefined') return () => {};
  installed = true;
  // Let Web Audio play through the iPhone silent switch where Safari supports it.
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
  } catch { /* not supported */ }
  const unlock = () => { audioContext(); };
  const onVisible = () => { if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {}); };
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', unlock, opts);
  window.addEventListener('keydown', unlock, opts);
  window.addEventListener('touchend', unlock, opts);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    installed = false;
    window.removeEventListener('pointerdown', unlock, opts);
    window.removeEventListener('keydown', unlock, opts);
    window.removeEventListener('touchend', unlock, opts);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
