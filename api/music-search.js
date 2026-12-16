// GET /api/music-search: search Spotify, YouTube or Apple Music from inside Cadence.
//
//   /api/music-search                                   { services: { spotify, youtube, apple } }
//   /api/music-search?service=spotify&q=lofi&region=AU  { results: [...] }
//
// Each result is { id, kind, title, subtitle, image, url }. The url is the service's own
// share link, the same kind of link a person can paste into the picker.
//
// The keys stay here on the server, read from Vercel environment variables (never VITE_
// ones, never in the code). A service without its keys answers 501 not_configured, and the
// picker then shows no search box for it.
//   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET   an app at developer.spotify.com/dashboard
//   YOUTUBE_API_KEY                            a key for YouTube Data API v3 (Google Cloud)
//   Apple Music uses the APPLE_MUSIC_* variables of /api/apple-music-token.
// See docs/MUSIC.md for the steps.
//
// Vercel's CDN caches each search (an hour for Spotify, a day for YouTube and Apple Music):
// a free YouTube key allows only about 100 searches a day.
import { makeDeveloperToken } from './apple-music-token.js';

const SERVICES = ['spotify', 'youtube', 'apple'];
const MAX_QUERY = 100;
const PER_TYPE = 5;
const TIMEOUT_MS = 8000;
const TTL = { spotify: 3600, youtube: 86400, apple: 86400 };

class SearchError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const STATUS = { bad_key: 500, quota: 429, upstream: 502 };

/** Trims and folds spaces, so the same search shares one cache entry. */
export function normalizeQuery(q) {
  return String(q ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
}

export function configured(env = process.env) {
  const has = (k) => Boolean(env[k]?.trim());
  return {
    spotify: has('SPOTIFY_CLIENT_ID') && has('SPOTIFY_CLIENT_SECRET'),
    youtube: has('YOUTUBE_API_KEY'),
    apple: has('APPLE_MUSIC_TEAM_ID') && has('APPLE_MUSIC_KEY_ID') && has('APPLE_MUSIC_PRIVATE_KEY'),
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
/** YouTube returns titles with HTML entities ("Tom &amp; Jerry"). */
export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e) => {
    const key = e.toLowerCase();
    if (ENTITIES[key]) return ENTITIES[key];
    if (key.startsWith('#x')) return String.fromCodePoint(parseInt(key.slice(2), 16));
    if (key.startsWith('#')) return String.fromCodePoint(Number(key.slice(1)));
    return m;
  });
}

/** "PT1H2M3S" → "1:02:03"; empty for live streams and anything unexpected. */
export function formatDuration(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso ?? ''));
  if (!m) return '';
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2] ?? 0), Number(m[3] ?? 0)];
  if (!h && !min && !s) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
}

const names = (artists) => (artists ?? []).map((a) => a?.name).filter(Boolean).join(', ');

/** A small cover: the smallest image that is still at least 64 pixels wide. */
function cover(images) {
  const list = (images ?? []).filter((i) => i?.url);
  const fit = list.filter((i) => (i.width ?? 300) >= 64).sort((a, b) => (a.width ?? 300) - (b.width ?? 300));
  return (fit[0] ?? list[0])?.url ?? null;
}

const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;

export function spotifyResults(data) {
  const out = [];
  for (const p of data?.playlists?.items ?? []) {
    if (!p || !SPOTIFY_ID.test(p.id ?? '')) continue; // Spotify sometimes returns null entries
    out.push({ id: p.id, kind: 'playlist', title: p.name ?? 'Playlist', subtitle: `Playlist · ${p.owner?.display_name ?? 'Spotify'}`, image: cover(p.images), url: `https://open.spotify.com/playlist/${p.id}` });
  }
  for (const a of data?.albums?.items ?? []) {
    if (!a || !SPOTIFY_ID.test(a.id ?? '')) continue;
    out.push({ id: a.id, kind: 'album', title: a.name ?? 'Album', subtitle: `Album · ${names(a.artists) || 'Spotify'}`, image: cover(a.images), url: `https://open.spotify.com/album/${a.id}` });
  }
  for (const t of data?.tracks?.items ?? []) {
    if (!t || !SPOTIFY_ID.test(t.id ?? '')) continue;
    out.push({ id: t.id, kind: 'song', title: t.name ?? 'Song', subtitle: `Song · ${names(t.artists) || 'Spotify'}`, image: cover(t.album?.images), url: `https://open.spotify.com/track/${t.id}` });
  }
  return out;
}

/** Results for YouTube. `playable` maps video ids to durations; a missing id can't be embedded. */
export function youtubeResults(data, playable) {
  const out = [];
  for (const item of data?.items ?? []) {
    const s = item?.snippet ?? {};
    const image = s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url ?? null;
    const channel = decodeEntities(s.channelTitle) || 'YouTube';
    if (item?.id?.kind === 'youtube#video') {
      const id = item.id.videoId ?? '';
      if (!/^[\w-]{11}$/.test(id) || (playable && !playable.has(id))) continue;
      if (s.liveBroadcastContent === 'upcoming') continue; // can't play until it starts
      const length = s.liveBroadcastContent === 'live' ? 'Live' : formatDuration(playable?.get(id));
      out.push({ id, kind: 'video', title: decodeEntities(s.title) || 'Video', subtitle: [length, channel].filter(Boolean).join(' · '), image, url: `https://www.youtube.com/watch?v=${id}` });
    } else if (item?.id?.kind === 'youtube#playlist') {
      const id = item.id.playlistId ?? '';
      if (!/^[\w-]{10,64}$/.test(id)) continue;
      out.push({ id, kind: 'playlist', title: decodeEntities(s.title) || 'Playlist', subtitle: `Playlist · ${channel}`, image, url: `https://www.youtube.com/playlist?list=${id}` });
    }
  }
  return out;
}

function art(artwork) {
  const url = artwork?.url;
  return url ? url.replace('{w}', '120').replace('{h}', '120').replace('{f}', 'jpg') : null;
}

export function appleResults(data) {
  const out = [];
  const add = (items, kind, label, by) => {
    for (const item of items ?? []) {
      const a = item?.attributes ?? {};
      if (!item?.id || !/^https:\/\/music\.apple\.com\//.test(a.url ?? '')) continue;
      out.push({ id: String(item.id), kind, title: a.name ?? label, subtitle: `${label} · ${by(a) || 'Apple Music'}`, image: art(a.artwork), url: a.url });
    }
  };
  const r = data?.results ?? {};
  add(r.playlists?.data, 'playlist', 'Playlist', (a) => a.curatorName);
  add(r.albums?.data, 'album', 'Album', (a) => a.artistName);
  add(r.songs?.data, 'song', 'Song', (a) => a.artistName);
  return out;
}

const timeout = () => AbortSignal.timeout(TIMEOUT_MS);

let spotifyToken = null; // { value, exp } in ms
async function spotifyAccess(env, fetchImpl) {
  if (spotifyToken && spotifyToken.exp - Date.now() > 60_000) return spotifyToken.value;
  const basic = Buffer.from(`${env.SPOTIFY_CLIENT_ID.trim()}:${env.SPOTIFY_CLIENT_SECRET.trim()}`).toString('base64');
  const res = await fetchImpl('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { authorization: `Basic ${basic}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
    signal: timeout(),
  });
  if (!res.ok) throw new SearchError(res.status === 400 || res.status === 401 ? 'bad_key' : 'upstream');
  const data = await res.json();
  if (!data?.access_token) throw new SearchError('upstream');
  spotifyToken = { value: data.access_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return spotifyToken.value;
}

async function searchSpotify(q, region, env, fetchImpl) {
  const params = new URLSearchParams({ q, type: 'playlist,album,track', limit: String(PER_TYPE) });
  if (region) params.set('market', region);
  const call = async () => fetchImpl(`https://api.spotify.com/v1/search?${params}`, {
    headers: { authorization: `Bearer ${await spotifyAccess(env, fetchImpl)}` },
    signal: timeout(),
  });
  let res = await call();
  if (res.status === 401) { spotifyToken = null; res = await call(); } // token revoked early
  if (res.status === 400 && params.has('market')) { params.delete('market'); res = await call(); } // not a Spotify market
  if (res.status === 429) throw new SearchError('quota');
  if (res.status === 401 || res.status === 403) throw new SearchError('bad_key');
  if (!res.ok) throw new SearchError('upstream');
  return spotifyResults(await res.json());
}

function youtubeError(status, body) {
  const reason = body?.error?.errors?.[0]?.reason ?? '';
  if (/quota|limitexceeded/i.test(reason)) return new SearchError('quota');
  if (status === 400 || status === 403) return new SearchError('bad_key');
  return new SearchError('upstream');
}

async function searchYouTube(q, region, env, fetchImpl) {
  const key = env.YOUTUBE_API_KEY.trim();
  const params = new URLSearchParams({ part: 'snippet', q, type: 'video,playlist', maxResults: '12', safeSearch: 'strict', key });
  if (region) params.set('regionCode', region);
  const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: timeout() });
  if (!res.ok) throw youtubeError(res.status, await res.json().catch(() => null));
  const data = await res.json();
  // Leave out videos whose owners don't let them play on other sites, and add lengths.
  // (videos.list costs one unit from the general allowance, not a search.)
  const ids = (data?.items ?? []).filter((i) => i?.id?.kind === 'youtube#video').map((i) => i.id.videoId).filter(Boolean);
  let playable = null;
  if (ids.length) {
    const vp = new URLSearchParams({ part: 'status,contentDetails', id: ids.join(','), key });
    const vr = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?${vp}`, { signal: timeout() }).catch(() => null);
    if (vr?.ok) {
      const vd = await vr.json();
      playable = new Map((vd?.items ?? []).filter((v) => v?.status?.embeddable !== false).map((v) => [v.id, v.contentDetails?.duration]));
    }
  }
  return youtubeResults(data, playable);
}

let appleToken = null; // { token, exp } in seconds
async function searchApple(q, region, env, fetchImpl) {
  const now = Math.floor(Date.now() / 1000);
  if (!appleToken || appleToken.exp - now < 3600) {
    try {
      // No origin claim: this token is only ever used from the server.
      appleToken = makeDeveloperToken({
        teamId: env.APPLE_MUSIC_TEAM_ID.trim(),
        keyId: env.APPLE_MUSIC_KEY_ID.trim(),
        privateKey: env.APPLE_MUSIC_PRIVATE_KEY.replace(/\\n/g, '\n').trim(),
        now,
      });
    } catch {
      throw new SearchError('bad_key');
    }
  }
  const storefront = (region || 'US').toLowerCase();
  const params = new URLSearchParams({ term: q, types: 'playlists,albums,songs', limit: String(PER_TYPE) });
  const res = await fetchImpl(`https://api.music.apple.com/v1/catalog/${storefront}/search?${params}`, {
    headers: { authorization: `Bearer ${appleToken.token}` },
    signal: timeout(),
  });
  if (res.status === 401 || res.status === 403) throw new SearchError('bad_key');
  if (res.status === 429) throw new SearchError('quota');
  if (!res.ok) throw new SearchError('upstream');
  return appleResults(await res.json());
}

const SEARCH = { spotify: searchSpotify, youtube: searchYouTube, apple: searchApple };

/** Only Cadence's own pages may search, so other sites can't spend the allowance. */
export function sameSite(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const from = request.headers.get('origin') ?? request.headers.get('referer');
  if (!from) return true;
  try { return new URL(from).host === new URL(request.url).host; } catch { return false; }
}

// A rough per-instance limit, so one visitor can't use up the day's searches.
const hits = new Map();
export function rateLimited(ip, now = Date.now()) {
  const h = hits.get(ip);
  if (!h || now > h.reset) {
    if (hits.size > 5000) hits.clear();
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n += 1;
  return h.n > 20;
}

const NO_STORE = { 'cache-control': 'no-store' };

export function GET(request) {
  return handleSearch(request, process.env, fetch);
}

/** The handler, with the environment and fetch passed in so tests can stand in for them. */
export async function handleSearch(request, env, fetchImpl) {
  const url = new URL(request.url);
  const has = configured(env);
  const service = url.searchParams.get('service');
  if (!service) return Response.json({ services: has }, { headers: { 'cache-control': 'public, max-age=60, s-maxage=300' } });
  if (!SERVICES.includes(service)) return Response.json({ error: 'bad_request' }, { status: 400, headers: NO_STORE });
  if (!has[service]) return Response.json({ error: 'not_configured' }, { status: 501, headers: NO_STORE });
  if (!sameSite(request)) return Response.json({ error: 'forbidden' }, { status: 403, headers: NO_STORE });
  const q = normalizeQuery(url.searchParams.get('q'));
  if (q.length < 2) return Response.json({ error: 'bad_request' }, { status: 400, headers: NO_STORE });
  const regionParam = (url.searchParams.get('region') ?? '').toUpperCase();
  const region = /^[A-Z]{2}$/.test(regionParam) ? regionParam : '';
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  if (rateLimited(ip)) return Response.json({ error: 'slow_down' }, { status: 429, headers: { ...NO_STORE, 'retry-after': '60' } });
  try {
    const results = await SEARCH[service](q, region, env, fetchImpl);
    const ttl = TTL[service];
    return Response.json({ results }, { headers: { 'cache-control': `public, max-age=300, s-maxage=${ttl}, stale-while-revalidate=${ttl}` } });
  } catch (e) {
    // Never pass on upstream error bodies: they can echo the key or the query.
    const code = e instanceof SearchError ? e.code : 'upstream';
    return Response.json({ error: code }, { status: STATUS[code] ?? 502, headers: NO_STORE });
  }
}
