# Compact study companion: what was built

Source package: this folder (spec, prompt, references, starter, fallback art). The
starter was adapted into `src/compact/`; the fallback raster is kept for reference
only, because the companion draws the approved Focus record layers instead.

## Where it lives
- `src/compact/presentation.ts` pure rules: presentation states (immersive, openingCompact,
  compactPip, compactInApp, returning), interruption and close decisions. Tested in
  `src/__tests__/presentation.test.ts`.
- `src/compact/StudyPresentation.tsx` provider mounted in the app shell: Document
  Picture-in-Picture window (React portal, same store), in-app fallback card, full screen,
  interruption pause, return and close semantics.
- `src/compact/CompactTimer.tsx`, `compact-timer.css`, `MiniRecord.tsx` the card and the
  miniature record (grooves and label turn; lighting and spindle stay fixed).
- Focus screen: "Use study resources" icon (top right of the turntable column), "Enter full
  screen" offer, "Paused while you were away" note. Home Start Study and Focus Start/Resume
  request full screen. Sidebar hides only while the Focus screen is truly full screen.
- `useTimer.ts`: `nudgeTimers()` lets the floating window ask the one root TimerEngine to
  re-read the clock, so a finish is noticed promptly while the opener tab is throttled.
  There is still exactly one timer and one completion path.

## Behaviour
- One session; no mode selector. Compact keeps session id, elapsed time, phase and pause state.
- Immersive only, on the Focus screen: the tab being hidden for more than 5 s during a
  running focus interval pauses it, backdated to the moment the student left. Not applied
  to breaks, shared room timers, other pages, or a session that auto-started while away.
  Leaving full screen alone never pauses; it shows an "Enter full screen" offer.
- Compact: no visibility pause. Pause/resume/start and End use the existing actions; End
  asks first during focus (cancel changes nothing), a break simply ends as before.
- Return: closes the window intentionally, opens Focus, settles once the tab is visible.
  Full screen needs a click in the app, so the Focus screen offers a button.
- Close (X or the window's own close): during running focus, pauses and opens Focus with
  Resume/Stop; during a break, nothing changes. Opener reload/close is not treated as a close.
- Stop, sign-out or reset closes the companion.

## Tested
- Unit: 23 tests pass (`npm test`), typecheck and production + artifact builds pass.
- Real Google Chrome 158 (Playwright, Xvfb): native floating window opens, same session id,
  pause/resume from the window, end-confirm cancel and confirm (nothing awarded), return,
  native close pauses, repeat click guarded, completion while hidden awards once and the
  window flips to Short Break, window sizes 260/300/360 including 2-hour durations.
- Fallback (API removed): in-app card persists across pages, no pause in other tabs, close
  and return work; phone width.
- Tab hiding was simulated with visibility events, because automated Chrome keeps background
  tabs "visible". The requested 300 x 160 size was not honoured under automation (Chrome
  opened a large window); manual check in a desktop Chrome is still worthwhile.

## Limits
- The Claude artifact viewer is a sandboxed frame, so it always uses the in-app card and
  usually cannot go full screen. The native floating window needs the app served top-level
  (localhost or HTTPS) in Chrome/Edge 116+.
- No server changes. Interruption pauses use the existing local pause action; nothing new
  is sent to Supabase, and server reward rules are unchanged.
- `npm run test:integration` (needs a Supabase test project) and `npm run test:e2e`
  (script not present in the repo) were not run.
