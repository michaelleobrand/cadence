# Cadence sound effects

| File | Used for | Source |
|---|---|---|
| `tonearm-cue-lift.mp3` | Stylus cued up off the record (pause) | Original, synthesised |
| `tonearm-cue-release.mp3` | Arm released from its rest (resume) | Original, synthesised |
| `tonearm-swing.mp3` | Bearing whirr while the arm swings; level follows arm speed at runtime | Original, synthesised |
| `tonearm-rest-settle.mp3` | Arm settling into its rest: muted knock, damped ring, latch tick | Original, synthesised |
| `stylus-touchdown.mp3` | Stylus contact with a brief run-in crackle | Original, synthesised |
| `dial-detent.mp3` | Each 5-minute detent of the brass duration dial | Original, synthesised |
| `session-complete.mp3` | Completed session: two soft rin strikes a fifth apart (Completion chime setting) | Original, synthesised |
| `milestone-flourish.mp3` | First and every tenth record: the rin opened into a gentle triad | Original, synthesised |
| `sleeve-slide.mp3` | Record sliding into its paper sleeve (reward, collection) | Original, synthesised |
| `sleeve-seat.mp3` | Record settling at the bottom of the sleeve | Original, synthesised |

All files are generated from scratch by `tools/sfx/synth_sfx.py` (modal synthesis:
damped resonances excited by shaped noise, through a short body response). No recordings,
samples or third-party material are included. They are original works of this project and
carry no third-party licence obligations. Re-run the script to regenerate them (needs numpy
and ffmpeg). 48 kHz mono MP3, VBR quality 2.
