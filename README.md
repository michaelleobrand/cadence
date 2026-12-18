# Cadence

Cadence's website. React + TypeScript + Vite, with Supabase in Sydney for accounts, data and live presence, hosted on Vercel with server functions in Sydney. It grew from the desktop-first prototype built from the approved Japanese hand-drawn, warm-parchment references (01–08). Without Supabase settings it still runs in guest mode, with everything kept on the device.

- [docs/SETUP.md](docs/SETUP.md): environment, database migrations, Supabase settings, Google sign-in, tests
- [docs/DEPLOY.md](docs/DEPLOY.md): how changes are checked and deployed, and the one-time account steps

## Run it

Requires Node 22.

```bash
npm ci
npm run dev          # http://localhost:5173
```

Other scripts: `npm run build` (type check + production build), `npm run preview` (serve the build on http://localhost:4173), `npm test` (unit tests), `npm run typecheck`, `npm run test:backend` (database and API tests against a local Supabase, needs Docker) and `npm run test:e2e` (browser tests). GitHub Actions runs all of them on every push; see [docs/DEPLOY.md](docs/DEPLOY.md).

## Routes

| Route | Page |
|---|---|
| `/` | Home: desk scene, record player, Start Study, streak, next test, weekly goal, today's plan, progress shelf, friends |
| `/focus` | Study: overhead vinyl timer with tonearm, goal, session plan, quote |
| `/friends` | Friends: My Friends / Study Together / Leaderboard, Add Friend and Create Study Room dialogs |
| `/settings` | Settings: General, Study, Notifications, Appearance, Study Preferences, Account (reset), Privacy & Safety, Help |
| `/store` | Store: themes, records & focus sounds, profile upgrades, demo coins |
| `/calendar` | Calendar: Month / Week / Agenda, day plan, add/edit/delete, upcoming tests |
| `/courses` | Courses: My Courses / All Courses, recommended |
| `/courses/methods/lesson` | Sample Methods practice (3 checked questions) |
| `/progress` | Progress placeholder: weekly minutes and record collection |

## Testing the study flow quickly

Settings → Study Preferences → turn on **Demo length: 10 s focus**. Then Home → Start Study. Pause/resume with the centre button or Space. When the record finishes you get a new record on the shelf, the weekly goal and streak update once, coins go up by 20, and a break starts (auto-start is on by default). Stop asks for confirmation and awards nothing; Skip ends focus without a record.

## How it is built

- `src/state/` — typed app state, reducer, seed data (dates seeded relative to today), selectors, localStorage persistence under `cadence.prototype.v1`. Reset from Settings → Account or the profile menu.
- `src/timer/` — pure timestamp-based timer maths (`timerCore.ts`), a root-level `TimerEngine` that completes sessions on any page and after reloads, and a locally synthesised completion chime.
- `src/components/` — AppShell, Sidebar (compact rail, expands on hover/focus, pin button), PageHeader, Card, ProgressBar, Tabs, Segmented, Toggle, CheckBox, Modal, toasts, `ArtImg` (supplied artwork with 1x/2x srcset) and `IllustratedTurntable` (Focus, canvas-composited supplied layers).
- `src/pages/` — one file per route. `src/styles/` — tokens and base, shared components, page layouts.
- `src/assets/cvp/` — web (WebP 1x/2x) subset of the Cadence Visual Production package, same folder layout; `src/assets/cvpArt.ts` maps each to src/srcSet/size. `ui/cadence-theme.css` is imported and applied on the shell.

Sizing is in `rem` with a viewport-scaled root size, so the 16:9 reference proportions hold from about 1280×800 to 1920×1080. Narrower windows stack and scroll.

## Artwork and theme

All page artwork comes from the Cadence Visual Production package (Home room, parked turntable, record shelf and records, Focus desk, blossom and notebooks, header boughs, avatars, store and course art, textures, emblem, favicon and flame). The Focus turntable uses the package's WebP layer equivalents (visually identical to the PNG masters, about a fifth of the size). Colours, card and page textures, primary-button treatment and focus rings follow the package tokens. Typography stays Source Serif 4 (bundled locally); headings use the package's 600 weight.

Known limits: the Home turntable is a single painted image, so it does not spin while a session runs; equipped records no longer tint any label, because the supplied label artwork is not recoloured. Friends beyond the five illustrated ones use initial avatars.

## Deliberately mock or out of scope

With Supabase configured, accounts and the social backend are real: profiles, friends, blocking, reports, shared study rooms, presence, and server-timed sessions, records and coins (status in docs/LIMITATIONS_AND_READINESS.md). In guest mode everything stays on the device and the Friends page shows a labelled sample. Not built yet: payments, AI, real messaging, camera or audio streaming. Store items, prices, course titles and notifications are still synthetic. Messaging/video buttons, store sound previews and Boosts are labelled demos. Only VCE Mathematical Methods is treated as a planned course; other subjects are marked as demo/future. The time zone preference is saved but dates use the device clock.

## Claude artifact build

`npm run build:artifact` builds to `dist-artifact/` with relative asset paths and an in-memory router mirrored to plain hashes (`#home`, `#focus`, `#friends`, `#preferences`, `#store`, `#calendar`, `#courses`, `#lesson`, `#progress`), because the Claude artifact viewer only passes simple `#name` hashes and reserves `#settings`. The normal `npm run dev` / `npm run build` still use clean URL paths.
