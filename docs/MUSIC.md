# Music in Cadence

Students choose what plays while they focus, either on the Study page (Sound card, then
**Change**) or in **Settings → Sound & Music**:

| Source | How it plays | Needs from you | Needs from the student |
| --- | --- | --- | --- |
| **Cadence soundscapes** (lo-fi, rain, vinyl room, brown noise) | Generated in the browser with Web Audio. Nothing is downloaded. | Nothing | Nothing |
| **Spotify** | Spotify's official Embed iFrame API. Cadence starts it when focus starts and pauses it for breaks. | Nothing | Signed in to Spotify in the same browser for whole songs. Otherwise Spotify plays 30-second previews. |
| **YouTube and YouTube Music** | YouTube's official IFrame Player API (privacy-enhanced `youtube-nocookie.com` host). Controlled by the timer like Spotify. | Nothing | Nothing. A few songs are only allowed to play on YouTube itself; Cadence says so if one is picked. |
| **Apple Music** | Without a key: Apple's official embed, where the student presses play. With a key: MusicKit JS, controlled by the timer with Cadence's own small player. | Optional: an Apple Developer key (below) | An Apple Music subscription for whole songs; otherwise previews. |

The music follows the timer: it plays while a focus interval runs, pauses on pause,
breaks, stop and completion, and starts again with the next focus interval. Browsers
sometimes want one tap inside the player before sound can start; Cadence notices and
says "Press play in the player once".

The player stays alive when the student moves to another page: it floats in the
bottom-right corner while a session is on, with a link back to the study room and a
button to stop and hide it.

## Why there is no "Sign in with Spotify" or YouTube Music API

- **Spotify Web API / Web Playback SDK**: since February 2026, apps in development mode
  are limited to 5 allow-listed users and the app owner must have Premium. Extended access
  is only granted to registered businesses with 250,000+ monthly users. The embed has no
  such limits and plays whole songs for anyone signed in to Spotify, so it is the right fit.
- **YouTube Music** has no public API. Its songs and playlists are YouTube videos and
  playlists, so `music.youtube.com` links play through the YouTube player.
- Searching YouTube from inside Cadence would need a YouTube Data API key and a small
  server endpoint. Pasting a link and the curated picks cover the need without one.

## Optional: turn on full Apple Music control (MusicKit)

Costs US$99 a year (Apple Developer Program). About 10 minutes once enrolled.

1. In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list/musicId),
   create a **Media ID** (Identifiers → +, then Media IDs), with MusicKit enabled.
2. Under **Keys**, create a key, tick **Media Services (MusicKit, ShazamKit, Apple Music Feed)**,
   choose the Media ID, and download the `.p8` file (you can only download it once).
   Note the **Key ID** shown next to the key.
3. Note your **Team ID** (top right of the developer site, or Membership details).
4. In Vercel → the Cadence project → Settings → Environment Variables, add, for
   Production and Preview:
   - `APPLE_MUSIC_TEAM_ID` = the Team ID
   - `APPLE_MUSIC_KEY_ID` = the Key ID
   - `APPLE_MUSIC_PRIVATE_KEY` = the whole contents of the `.p8` file, including the
     `-----BEGIN PRIVATE KEY-----` lines
   - optional `APPLE_MUSIC_ALLOWED_ORIGINS` = the site's address(es), comma-separated,
     for example `https://cadence.example`, so the token only works from Cadence
5. Redeploy. `GET /api/apple-music-token` should now return a token instead of
   `501 not_configured`, and the Apple Music option switches to the controllable player
   with a **Sign in** button.

The private key stays on the server (`api/apple-music-token.js`); the browser only ever
sees short-lived signed tokens (12 hours). Never put it in a `VITE_` variable.

## Security policy

`vercel.json` allows exactly what the three players need: their scripts
(`open.spotify.com`, `embed-cdn.spotifycdn.com`, `www.youtube.com`, `s.ytimg.com`,
`js-cdn.music.apple.com`), their frames (`open.spotify.com`, `www.youtube.com`,
`www.youtube-nocookie.com`, `embed.music.apple.com`, `authorize.music.apple.com`), and
Apple's API, artwork and audio hosts for MusicKit. No third-party script loads until a
student picks that service.

## Curated picks

`src/audio/music/catalog.ts` lists a few picks per service. Each was checked against the
service's page in December 2026 (Spotify editorial playlists, Lofi Girl and Chillhop live
radios on YouTube, Apple Music editorial playlists). Editorial playlists can be renamed or
retired; a pick that stops working shows the player's own error, and students can paste
any link instead. Links are parsed by `src/audio/music/links.ts` (tested in
`links.test.ts`), which explains in plain words why a link can't be used (short links,
channel pages, YouTube personal mixes, Apple artist pages).
