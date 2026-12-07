(function (global) {
  'use strict';

  const sampleRate = 22050;
  const length = 24 * sampleRate;
  const fadeSeconds = 0.14;

  function createLoop() {
    let seed = 781003;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    // Warm the filters with samples from the end of the loop.
    const white = Float32Array.from({ length }, () => random() * 2 - 1);
    const loop = new Float32Array(length);
    let soft = 0;
    let low = 0;
    let bass = 0;
    for (let i = -2048; i < length; i += 1) {
      const sample = white[(i + length) % length];
      soft += .57 * (sample - soft);
      low += .085 * (sample - low);
      bass += .016 * (sample - bass);
      if (i >= 0) {
        const flutter = 1 + .055 * Math.sin(i * Math.PI * 2 * 13 / length);
        loop[i] = (.10 * (soft - low) + .095 * (low - bass)) * flutter;
      }
    }

    for (let event = 0; event < 315; event += 1) {
      const start = Math.floor(random() * length);
      const strength = .010 + .065 * random() ** 2;
      const frequency = 1250 + random() * 2900;
      const decay = 25 + random() * 90;
      for (let i = 0; i < decay * 5; i += 1) {
        const envelope = (1 - Math.exp(-i / 4)) * Math.exp(-i / decay);
        const pulse = .68 * Math.sin(i * Math.PI * 2 * frequency / sampleRate)
          + .32 * (random() * 2 - 1);
        loop[(start + i) % length] += strength * envelope * pulse;
      }
    }

    // A soft ceiling keeps the crackles close to the level of the surface hiss.
    for (let i = 0; i < length; i += 1) {
      loop[i] = .21 * Math.tanh(loop[i] / .15);
    }
    return loop;
  }

  function createVinylAmbience() {
    const AudioContext = global.AudioContext || global.webkitAudioContext;
    let context;
    let gain;
    let playing = false;
    let volume = 0;
    let suspendTimer;
    let disposed = false;

    function update() {
      if (!AudioContext || disposed) return;
      clearTimeout(suspendTimer);
      const audible = playing && volume > 0;

      if (audible && !context) {
        context = new AudioContext();
        const buffer = context.createBuffer(1, length, sampleRate);
        buffer.copyToChannel(createLoop(), 0);
        gain = context.createGain();
        gain.gain.value = 0;
        gain.connect(context.destination);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(gain);
        source.start();
      }
      if (!context) return;

      const now = context.currentTime;
      if (gain.gain.cancelAndHoldAtTime) {
        gain.gain.cancelAndHoldAtTime(now);
      } else {
        const current = gain.gain.value;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(current, now);
      }
      const level = audible ? (volume / 100) ** 1.35 : 0;
      gain.gain.linearRampToValueAtTime(level, now + fadeSeconds);
      if (audible) {
        if (context.state !== 'running') context.resume().catch(() => {});
      } else if (context.state !== 'suspended') {
        suspendTimer = global.setTimeout(
          () => context.suspend().catch(() => {}),
          (fadeSeconds + .035) * 1000
        );
      }
    }

    return {
      supported: Boolean(AudioContext),
      setVolume(level) {
        const next = Math.min(100, Math.max(0, Number(level) || 0));
        if (next === volume) return;
        volume = next;
        update();
      },
      setPlaying(active) {
        if (active === playing) return;
        playing = active;
        update();
      },
      dispose() {
        disposed = true;
        clearTimeout(suspendTimer);
        if (context) context.close().catch(() => {});
      }
    };
  }

  global.createVinylAmbience = createVinylAmbience;
})(window);
