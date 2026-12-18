"""Original sound effects for Cadence (tonearm, dial, rewards, desk), synthesised from scratch.

Physical (modal) synthesis: each sound is a small set of damped resonances excited
by shaped noise/impulse transients, passed through a short body response, the way a
brass lever, a weighted arm and a wooden plinth actually ring. No samples or third
party recordings are used, so the output is wholly original (see LICENSE note in
src/assets/sfx/README.md).

Run:  python3 tools/sfx/synth_sfx.py   (needs numpy and ffmpeg on PATH)
Writes 48 kHz mono MP3s to src/assets/sfx/.
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 48_000
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'assets', 'sfx')
rng = np.random.default_rng(20261218)


def t_axis(sec):
    return np.arange(int(sec * SR)) / SR


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def onepole_hp(x, fc):
    return x - onepole_lp(x, fc)


def bandpass(x, lo, hi):
    return onepole_hp(onepole_lp(onepole_lp(x, hi), hi), lo)


def modes(sec, spec, start=0.0, jitter=0.0):
    """Sum of exponentially damped sinusoids. spec: (freq Hz, amp, decay s)."""
    t = t_axis(sec)
    y = np.zeros_like(t)
    for f, a, d in spec:
        f = f * (1 + jitter * rng.uniform(-1, 1))
        ph = rng.uniform(0, 2 * np.pi)
        tt = np.clip(t - start, 0, None)
        env = np.where(t >= start, np.exp(-tt / d), 0.0)
        # a 0.4 ms attack keeps each strike click-free but crisp
        env *= np.clip(tt / 0.0004, 0, 1)
        y += a * env * np.sin(2 * np.pi * f * tt + ph)
    return y


def transient(sec, at, width, lp, hp=40.0, amp=1.0):
    """A short noise burst: the contact itself (metal on metal, felt, rubber)."""
    t = t_axis(sec)
    n = rng.standard_normal(len(t))
    env = np.exp(-np.clip(t - at, 0, None) / width) * (t >= at)
    return amp * onepole_hp(onepole_lp(n * env, lp), hp)


def body(x, decay=0.012, lp=3500.0, mix=0.35):
    """Very short plinth/body response so strikes sound mounted, not floating."""
    n = int(decay * 6 * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (decay * SR))
    ir = onepole_lp(ir, lp)
    ir /= np.sqrt((ir ** 2).sum())
    wet = np.convolve(x, ir)[: len(x)]
    return (1 - mix) * x + mix * wet


def fade(x, ms_in=0.3, ms_out=8.0):
    a, b = int(ms_in / 1000 * SR), int(ms_out / 1000 * SR)
    x = x.copy()
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b)
    return x


def norm(x, peak_db):
    return x / (np.abs(x).max() + 1e-12) * 10 ** (peak_db / 20)


# --- the sounds ---------------------------------------------------------------

def cue_lift():
    """Delicate click as the cueing lever raises the stylus: a small two-stage brass detent."""
    sec = 0.16
    y = modes(sec, [(3150, 0.5, 0.010), (4870, 0.32, 0.007), (6920, 0.18, 0.005), (1460, 0.28, 0.018)], 0.002)
    y += 0.55 * modes(sec, [(3390, 0.45, 0.008), (5210, 0.25, 0.006), (1580, 0.2, 0.012)], 0.0105)
    y += transient(sec, 0.002, 0.0009, 9000, 900, 0.5) + transient(sec, 0.0105, 0.0007, 8000, 900, 0.3)
    # the hydraulic damper easing the arm up: a faint low "thff"
    y += 0.12 * bandpass(rng.standard_normal(len(y)), 180, 900) * np.exp(-np.clip(t_axis(sec) - 0.02, 0, None) / 0.05) * (t_axis(sec) > 0.012)
    return fade(norm(body(y, 0.006, 5000, 0.3), -9))


def cue_release():
    """Gentle release click from the rest: softer and a touch lower than the lift."""
    sec = 0.16
    y = modes(sec, [(2480, 0.5, 0.012), (3960, 0.3, 0.008), (5800, 0.12, 0.005), (1180, 0.35, 0.02)], 0.002)
    y += 0.35 * modes(sec, [(2610, 0.4, 0.009), (4100, 0.2, 0.006)], 0.016)
    y += transient(sec, 0.002, 0.0011, 7000, 600, 0.45) + transient(sec, 0.016, 0.0008, 6000, 600, 0.2)
    return fade(norm(body(y, 0.007, 4500, 0.35), -10))


def swing_texture():
    """Barely audible bearing whirr. The app shapes its level to the arm's speed."""
    sec = 1.3
    t = t_axis(sec)
    n = rng.standard_normal(len(t))
    air = bandpass(n, 240, 1400)
    grain = bandpass(rng.standard_normal(len(t)) * (rng.random(len(t)) < 0.02), 1500, 5000)
    # a faint, slightly wavering bearing tone (ball race) with its 2nd partial
    wob = 1 + 0.012 * np.sin(2 * np.pi * 7.3 * t)
    tone = 0.05 * np.sin(2 * np.pi * 182 * np.cumsum(wob) / SR) + 0.025 * np.sin(2 * np.pi * 371 * np.cumsum(wob) / SR)
    y = air + 0.35 * grain + tone
    return fade(norm(y, -20), 20, 60)


def rest_settle():
    """The signature: arm meets its rubber-lined brass cradle, then the clip seats.

    A weighted, muted low body knock (wood plinth + arm tube), a damped metal ring and,
    26 ms later, the small precise latch tick of the rest clip, shutter-like.
    """
    sec = 0.42
    t = t_axis(sec)
    knock = modes(sec, [(118, 1.0, 0.045), (176, 0.65, 0.035), (263, 0.45, 0.026), (412, 0.3, 0.018)], 0.002)
    metal = modes(sec, [(920, 0.32, 0.055), (1436, 0.24, 0.042), (2213, 0.16, 0.03), (3171, 0.09, 0.02), (4420, 0.05, 0.012)], 0.0025)
    felt = transient(sec, 0.002, 0.004, 1800, 60, 0.9)  # rubber damping: soft, dark contact
    latch = 0.42 * modes(sec, [(2860, 0.5, 0.009), (4310, 0.35, 0.006), (6150, 0.2, 0.004), (1720, 0.25, 0.014)], 0.028)
    latch += transient(sec, 0.028, 0.0006, 9000, 1200, 0.22)
    settle = 0.08 * modes(sec, [(131, 1.0, 0.03), (930, 0.3, 0.02)], 0.061)  # the arm's last tiny rock
    y = 0.95 * knock + metal + felt + latch + settle
    y = body(y, 0.014, 2800, 0.4)
    y *= np.exp(-np.clip(t - 0.25, 0, None) / 0.05)
    return fade(norm(y, -6), 0.3, 30)


def stylus_touchdown():
    """Soft stylus contact, then a brief, delicate run-in crackle and surface hiss."""
    sec = 0.9
    t = t_axis(sec)
    thud = modes(sec, [(212, 0.8, 0.022), (338, 0.45, 0.016), (95, 0.5, 0.03)], 0.004)
    contact = transient(sec, 0.004, 0.003, 2600, 80, 0.55)
    # crackle: sparse, varied pops, denser right after contact
    pops = np.zeros_like(t)
    when = 0.012 + rng.exponential(0.06, 40).cumsum() * 0.55
    for w in when[when < 0.75]:
        i = int(w * SR)
        a = rng.uniform(0.15, 1.0) * np.exp(-w / 0.28)
        L = int(rng.uniform(0.0002, 0.0012) * SR)
        if i + L < len(pops):
            pops[i:i + L] += a * rng.standard_normal(L) * np.hanning(L)
    pops = onepole_hp(onepole_lp(pops, 7500), 700)
    hiss = 0.07 * bandpass(rng.standard_normal(len(t)), 1800, 9000) * np.exp(-np.clip(t - 0.01, 0, None) / 0.3) * np.clip((t - 0.008) / 0.02, 0, 1)
    rumble = 0.06 * bandpass(rng.standard_normal(len(t)), 30, 120) * np.exp(-t / 0.35)
    y = thud + contact + 0.9 * pops + hiss + rumble
    return fade(norm(body(y, 0.01, 3500, 0.3), -9), 0.3, 120)


def dial_detent():
    """One detent of the brass duration dial: a tiny ball-spring tick, felt more than heard."""
    sec = 0.07
    y = modes(sec, [(4100, 0.5, 0.004), (6300, 0.3, 0.003), (2300, 0.35, 0.006), (820, 0.25, 0.008)], 0.001, jitter=0.01)
    y += transient(sec, 0.001, 0.0005, 10000, 1500, 0.35)
    return fade(norm(body(y, 0.004, 6000, 0.25), -12), 0.2, 10)


def rin(sec, f0, amp, start, damp=1.0):
    """A small Japanese rin (bowl bell), struck softly with a felt mallet."""
    ratios = [(1.0, 1.0, 1.9), (2.76, 0.42, 0.95), (5.40, 0.16, 0.42), (8.9, 0.05, 0.2)]
    spec = []
    for r, a, d in ratios:
        # each bowl mode is a slightly split pair, giving the slow, warm beating of a real rin
        spec += [(f0 * r, a * 0.55, d * damp), (f0 * r * 1.0021, a * 0.45, d * damp)]
    y = amp * modes(sec, spec, start)
    y += amp * 0.25 * transient(sec, start, 0.002, 1400, 80, 1.0)  # felt contact
    return y


def session_complete():
    """Warm, brief accomplishment: two soft rin strikes a fifth apart, no alarm-like repetition."""
    sec = 2.6
    y = rin(sec, 392.0, 1.0, 0.004) + rin(sec, 587.3, 0.55, 0.16, 0.85)
    y += 0.1 * modes(sec, [(98, 1.0, 0.5)], 0.004)  # a little body underneath
    return fade(norm(y, -8), 0.3, 300)


def milestone_flourish():
    """For genuinely significant records: the completion rin opened into a gentle triad."""
    sec = 3.4
    y = rin(sec, 392.0, 1.0, 0.004) + rin(sec, 493.9, 0.6, 0.22, 0.9) + rin(sec, 587.3, 0.55, 0.44, 0.9) + rin(sec, 784.0, 0.32, 0.7, 0.8)
    return fade(norm(y, -8), 0.3, 400)


def sleeve_slide():
    """Vinyl sliding into a paper inner sleeve: soft friction with the faint paper fibre texture."""
    sec = 0.62
    t = t_axis(sec)
    n = rng.standard_normal(len(t))
    fric = bandpass(n, 900, 6500)
    rough = 1 + 0.5 * onepole_lp(rng.standard_normal(len(t)), 35) * 6
    env = np.sin(np.pi * np.clip(t / 0.56, 0, 1)) ** 1.6
    y = fric * np.clip(rough, 0.2, None) * env
    y += 0.4 * bandpass(rng.standard_normal(len(t)), 150, 700) * env
    return fade(norm(y, -18), 10, 40)


def sleeve_seat():
    """The record coming to rest at the bottom of the sleeve: a soft, papery tap."""
    sec = 0.18
    y = modes(sec, [(160, 0.8, 0.02), (290, 0.5, 0.014), (610, 0.2, 0.01)], 0.002) + transient(sec, 0.002, 0.004, 3000, 120, 0.7)
    return fade(norm(body(y, 0.008, 3000, 0.4), -12), 0.3, 20)


def lamp_switch():
    """A vintage bakelite rotary lamp switch: a firm two-stage snap."""
    sec = 0.2
    y = modes(sec, [(2240, 0.5, 0.008), (3610, 0.35, 0.006), (5200, 0.15, 0.004), (980, 0.4, 0.014)], 0.002)
    y += 0.8 * modes(sec, [(2380, 0.5, 0.009), (3790, 0.3, 0.006), (1040, 0.35, 0.016)], 0.019)
    y += transient(sec, 0.002, 0.0007, 9000, 800, 0.4) + transient(sec, 0.019, 0.0008, 8000, 600, 0.5)
    y += 0.5 * modes(sec, [(140, 1.0, 0.02)], 0.019)
    return fade(norm(body(y, 0.008, 4000, 0.35), -10), 0.3, 20)


def page_turn():
    """A notebook page turning: a short paper sweep with a light flutter at the end."""
    sec = 0.42
    t = t_axis(sec)
    sweep = bandpass(rng.standard_normal(len(t)), 1200, 8000) * np.sin(np.pi * np.clip(t / 0.34, 0, 1)) ** 2
    flutter = bandpass(rng.standard_normal(len(t)), 400, 3000) * np.exp(-np.clip(t - 0.3, 0, None) / 0.03) * (t > 0.3) * (1 + np.sin(2 * np.pi * 40 * t))
    return fade(norm(sweep + 0.6 * flutter, -20), 5, 30)


def write_mp3(name, x):
    os.makedirs(OUT, exist_ok=True)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        path = f.name
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    out = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-codec:a', 'libmp3lame', '-q:a', '2', out], check=True)
    os.unlink(path)
    return out


if __name__ == '__main__':
    for name, fn in [('tonearm-cue-lift', cue_lift), ('tonearm-cue-release', cue_release),
                     ('tonearm-swing', swing_texture), ('tonearm-rest-settle', rest_settle),
                     ('stylus-touchdown', stylus_touchdown), ('dial-detent', dial_detent),
                     ('session-complete', session_complete), ('milestone-flourish', milestone_flourish),
                     ('sleeve-slide', sleeve_slide), ('sleeve-seat', sleeve_seat), ('lamp-switch', lamp_switch),
                     ('page-turn', page_turn)]:
        print(write_mp3(name, fn()))
