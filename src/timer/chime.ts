// The completion chime: a warm bell arpeggio, synthesised in the browser (no files).
// It can be scheduled ahead on the audio clock, which keeps time even when the tab is in
// the background and the page's own timers are throttled, so it rings on the second.
import { audioContext, bus, installAudioUnlock, reverbSend, runningContext, setBusLevel, whenRunning } from '../audio/engine';
import { NOTE as N, pluck } from '../audio/synth';

function ring(ac: AudioContext, t: number, volume: number): { stop: () => void } {
  const out = bus('chime')!;
  const v = ac.createGain();
  v.gain.value = 1;
  v.connect(out);
  const send = reverbSend();
  const wet = ac.createGain();
  wet.gain.value = Math.max(0, Math.min(1, volume)) * 0.8;
  if (send) wet.connect(send);
  setBusLevel('chime', Math.max(0, Math.min(1, volume)) * 1.1, 0.01);
  const oscs: OscillatorNode[] = [];
  [N.D5, N.Fs5, N.A5, N.D6].forEach((f, i) => {
    oscs.push(...pluck(ac, v, t + i * 0.17, f, { gain: 0.26, decay: 2.2 - i * 0.2, ratio: 3.5, index: 1.4, strike: 0.09, wet: 0.5, wetNode: wet }));
    oscs.push(...pluck(ac, v, t + i * 0.17, f * 2, { gain: 0.05, decay: 1.2, ratio: 4, index: 0.8 }));
  });
  return {
    stop: () => {
      const now = ac.currentTime;
      // A chime booked for later is cancelled outright; one already ringing fades out.
      if (now < t) for (const o of oscs) { try { o.stop(); } catch { /* already stopped */ } }
      v.gain.cancelScheduledValues(now);
      v.gain.setTargetAtTime(0, now, 0.02);
      wet.gain.setTargetAtTime(0, now, 0.02);
      window.setTimeout(() => { v.disconnect(); wet.disconnect(); }, 200);
    },
  };
}

/** Rings the chime now (or after delaySec), if audio is running or a tap is starting it. A volume of 0 is silent. */
export function playChime(volume = 0.6, delaySec = 0): void {
  if (volume <= 0) return;
  whenRunning((ac) => { if (bus('chime')) ring(ac, ac.currentTime + 0.02 + Math.max(0, delaySec), volume); });
}

let scheduled: { key: string; at: number; stop: () => void } | null = null;

/**
 * Schedules the chime for an exact wall-clock time (epoch ms). Calling again with the
 * same key keeps the existing schedule. Returns false if audio isn't running yet, in which
 * case the caller rings it when the session is noticed as complete.
 */
export function scheduleChime(key: string, atEpochMs: number, volume: number): boolean {
  const ac = runningContext();
  if (!ac || volume <= 0) { cancelScheduledChime(); return false; }
  if (scheduled && scheduled.key === key && Math.abs(scheduled.at - atEpochMs) < 250) return true;
  cancelScheduledChime();
  const delay = (atEpochMs - Date.now()) / 1000;
  if (delay < 0.05) return false;
  const h = ring(ac, ac.currentTime + delay, volume);
  scheduled = { key, at: atEpochMs, stop: h.stop };
  return true;
}

export function cancelScheduledChime(): void {
  scheduled?.stop();
  scheduled = null;
}

/** True when a chime for this key is booked on the audio clock (rung, ringing or still to ring). */
export function chimeBooked(key: string): boolean {
  return !!scheduled && scheduled.key === key;
}

/** Forget a finished schedule without silencing its tail. */
export function clearChime(key: string): void {
  if (scheduled?.key === key) scheduled = null;
}

/** Call from a user gesture so later sounds are allowed by the browser's autoplay rules. */
export function unlockAudio(): void {
  installAudioUnlock();
  audioContext();
}
