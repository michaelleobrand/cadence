// A soft, locally synthesised three-note chime. No audio files or streaming.
let ctx: AudioContext | null = null;

/** Set by the sound-effects module once it can play the recorded completion sound. */
let completionSample: ((volume: number, rare: boolean, delaySec: number) => boolean) | null = null;
export function registerCompletionSample(fn: typeof completionSample): void { completionSample = fn; }

/** The app's single AudioContext (created lazily, resumed on use). */
export function audio(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Plays the warm completion sound; falls back to a synthesised chime if the sample isn't loaded. */
export function playChime(volume = 0.6, opts: { rare?: boolean; delaySec?: number } = {}): void {
  if (completionSample?.(volume, opts.rare ?? false, opts.delaySec ?? 0)) return;
  const ac = audio();
  if (!ac) return;
  const out = ac.createGain();
  out.gain.value = Math.max(0.05, Math.min(1, volume)) * 0.5;
  out.connect(ac.destination);
  [[659.25, 0], [783.99, 0.18], [987.77, 0.36]].forEach(([f, d]) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    const t = ac.currentTime + d;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.7);
  });
}

/** Call from a user gesture so later chimes are allowed by autoplay policy. */
export function unlockAudio(): void {
  audio();
}
