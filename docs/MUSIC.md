# Music in Cadence

Students choose what plays while they focus. On the Study page, the Sound card has
**Spotify**, **YouTube** and **Apple Music** buttons under "Or play your own music" (and
**Change** for everything); the same picker is in **Settings → Sound & music**:

| Source | How it plays | Needs from you | Needs from the student |
| --- | --- | --- | --- |
| **Cadence soundscapes** (lo-fi, rain, vinyl room, brown noise) | Generated in the browser with Web Audio. Nothing is downloaded. | Nothing | Nothing |
| **Spotify** | Spotify's official Embed iFrame API. Cadence starts it when focus starts and pauses it for breaks. | Optional: an app's keys, for search (below) | Signed in to Spotify in the same browser for whole songs. Otherwise Spotify plays 30-second previews. |
| **YouTube and YouTube Music** | YouTube's official IFrame Player API (privacy-enhanced `youtube-nocookie.com` host). Controlled by the timer like Spotify. | Optional: an API key, for search (below) | Nothing. A few songs are only allowed to play on YouTube itself; Cadence says so if one is picked. |
| **Apple Music** | Without a key: Apple's official embed, where the student presses play. With a key: MusicKit JS, controlled by the timer with Cadence's own small player, and search. | Optional: an Apple Developer key (below) | An Apple Music subscription for whole songs; otherwise previews. |

Every source offers a few curated picks and a box to paste any link. Once a service's
keys are set up, it also gets a search box: students type an artist, a mood or a
playlist and pick from the results, with covers.

The music follows the timer: it plays while a focus interval runs, pauses on pause,
breaks, stop and completion, and starts again with the next focus interval. Browsers
sometimes want one tap inside the player before sound can start; Cadence notices and
says "Press play in the player once".

The player stays alive when the student moves to another page: it floats in the
bottom-right corner while a session is on, with a link back to the study room and a
button to stop and hide it.

## Search inside Cadence

`api/music-search.js` searches on the server, so the keys never reach the browser:

- **Spotify**: the Web API's search, with an app token (client credentials). No student
  signs in to anything, so the 5-user limit of development mode doesn't apply.
- **YouTube**: the YouTube Data API's search, with `safeSearch=strict`. Videos whose
  owners don't allow playing on other sites are left out, and video lengths are shown.
- **Apple Music**: the catalog search, signed with the same key as MusicKit below.

Each search is cached by Vercel's CDN (an hour for Spotify, a day for YouTube and Apple
Music) and only runs when the student presses **Search**, because a free YouTube key
allows about **100 searches a day** across all students. When they're used up, Cadence
says so and pasted links keep working. The endpoint only answers Cadence's own pages and
slows down anyone sending more than 20 searches a minute.

### Turn on Spotify search (about 5 minutes)

1. Open the [Spotify developer dashboard](https://developer.spotify.com/dashboard) and
   log in. Since February 2026 the account that owns the app needs **Spotify Premium**,
   and each person can have one app in development mode.
2. **Create app**: any name (Cadence) and description, the redirect URI
   `https://cadence-green-six.vercel.app/` (Spotify requires one, search doesn't use it),
   tick **Web API**, accept the terms and save.
3. In the app's **Settings**, copy the **Client ID**, then **View client secret** and
   copy that too.
4. In Vercel → the Cadence project → Settings →
   [Environment Variables](https://vercel.com/cadence-88d7/cadence/settings/environment-variables),
   add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`, ticking Production and Preview.

### Turn on YouTube search (about 5 minutes)

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate)
   (any name, Cadence). No billing account is needed.
2. [Enable YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
   for that project.
3. On [Credentials](https://console.cloud.google.com/apis/credentials), choose
   **Create credentials → API key**. Open the new key, set **API restrictions → Restrict
   key → YouTube Data API v3**, and save.
4. In Vercel's Environment Variables, add `YOUTUBE_API_KEY`, ticking Production and Preview.

Then redeploy (Vercel only gives new variables to new deployments).
`GET /api/music-search` lists which services can search, for example
`{"services":{"spotify":true,"youtube":true,"apple":false}}`.

## Why there is no "Sign in with Spotify" or YouTube Music API

- **Spotify Web API / Web Playback SDK** for playback: since February 2026, apps in
  development mode are limited to 5 allow-listed users and the app owner must have
  Premium. Extended access is only granted to registered businesses with 250,000+ monthly
  users. The embed has no such limits and plays whole songs for anyone signed in to
  Spotify, so it is the right fit. (Search needs no sign-in, so it works for everyone.)
- **YouTube Music** has no public API. Its songs and playlists are YouTube videos and
  playlists, so `music.youtube.com` links play through the YouTube player, and YouTube
  search finds them.

## One tab at a time

Cadence can be open in several tabs, all following the same timer. The session's audio
(the chime, the soundscape and the music) plays in one tab only: the tab where the
session was last started or resumed. If that tab closes, another open tab carries on
(`src/audio/sessionAudio.ts`, using a Web Lock). Sounds for things done in a tab, such as
ticking a task, play in that tab and nowhere else.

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
`www.youtube-nocookie.com`, `embed.music.apple.com`, `authorize.music.apple.com`),
Apple's API, artwork and audio hosts for MusicKit, and the cover art of search results
(`*.scdn.co`, `*.spotifycdn.com`, `*.ytimg.com`, `*.mzstatic.com`). Searches go to
Cadence's own `/api/music-search`. No third-party script loads until a student picks that
service.

## Curated picks

`src/audio/music/catalog.ts` lists a few picks per service. Each was checked against the
service's page in December 2026 (Spotify editorial playlists, Lofi Girl and Chillhop live
radios on YouTube, Apple Music editorial playlists). Editorial playlists can be renamed or
retired; a pick that stops working shows the player's own error, and students can paste
any link instead. Links are parsed by `src/audio/music/links.ts` (tested in
`links.test.ts`), which explains in plain words why a link can't be used (short links,
channel pages, YouTube personal mixes, Apple artist pages).
