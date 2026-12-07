# Cadence — compact study companion

Drop this directory into the existing project and ask Claude to read `IMPLEMENTATION.md` and `CLAUDE_PROMPT.md`.

- `references/full-context.png`: exact generated concept reference, including the existing focus-screen background.
- `references/popup-detail.png`: cropped visual reference, including the surrounding context and shadow. Not an implementation asset; do not flatten text or controls into an image.
- `assets/mini-record-fallback.png`: 122 × 122 transparent circular crop from the concept. Temporary small-size fallback only; prefer the current approved record and separate label/lighting layers from the actual app. Baked highlights in the fallback will rotate with the record.
- `starter/CompactTimer.tsx`, `starter/compact-timer.css`: presentation-only React starter with callback props, keyboard-accessible native buttons, reduced-motion support and isolated CSS. No timer, network or window lifecycle implementation is included in the starter.
- `IMPLEMENTATION.md`: design specification, behaviour, browser APIs, failure paths and acceptance criteria.
- `CLAUDE_PROMPT.md`: paste-ready integration command.

The current application source was not supplied for this task. Earlier prototype documentation indicates React/TypeScript/Vite and a root-level timer engine, but the live repository may differ. The starter is not a tested patch against the current app. Claude should adapt it, not replace the existing timer engine or recreate artwork unnecessarily.
