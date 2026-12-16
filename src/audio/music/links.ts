// Turns a pasted Spotify, YouTube (including YouTube Music) or Apple Music link into
// something the matching player can load. Parsing is strict on purpose: an id that does
// not look right is rejected here with a plain reason, instead of failing later inside a
// third-party player with a vague error.

export type MusicService = 'spotify' | 'youtube' | 'apple';

export type MusicRef =
  | { service: 'spotify'; kind: 'playlist' | 'album' | 'track' | 'artist' | 'episode' | 'show'; id: string }
  | { service: 'youtube'; kind: 'video'; id: string; list?: string }
  | { service: 'youtube'; kind: 'playlist'; list: string }
  | { service: 'apple'; kind: 'playlist' | 'album' | 'song' | 'station'; id: string; storefront: string; slug: string; song?: string };

export type ParseResult = { ok: true; ref: MusicRef } | { ok: false; reason: string };

const SPOTIFY_KINDS = ['playlist', 'album', 'track', 'artist', 'episode', 'show'] as const;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const YT_VIDEO = /^[A-Za-z0-9_-]{11}$/;
const YT_LIST = /^[A-Za-z0-9_-]{10,64}$/;
const APPLE_NUMERIC = /^\d{5,15}$/;
const APPLE_PLAYLIST = /^pl\.[A-Za-z0-9-]{6,64}$/;
const APPLE_STATION = /^ra\.[A-Za-z0-9.-]{4,64}$/;
const STOREFRONT = /^[a-z]{2}$/;

function toUrl(input: string): URL | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

function parseSpotify(input: string, url: URL | null): ParseResult | null {
  const uri = /^spotify:(playlist|album|track|artist|episode|show):([A-Za-z0-9]+)$/.exec(input.trim());
  if (uri) {
    return SPOTIFY_ID.test(uri[2])
      ? { ok: true, ref: { service: 'spotify', kind: uri[1] as (typeof SPOTIFY_KINDS)[number], id: uri[2] } }
      : { ok: false, reason: 'That Spotify link looks cut short. Copy it again from Share, then Copy link.' };
  }
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'spotify.link' || host.endsWith('.app.link')) {
    return { ok: false, reason: 'Short Spotify links can’t be read here. Open it, then copy the full open.spotify.com address.' };
  }
  if (host !== 'open.spotify.com' && host !== 'play.spotify.com') return null;
  // /intl-de/playlist/ID, /embed/playlist/ID, /playlist/ID
  const parts = url.pathname.split('/').filter(Boolean).filter((p) => !/^intl-[a-z-]+$/i.test(p) && p !== 'embed');
  const kind = parts[0] as (typeof SPOTIFY_KINDS)[number];
  if (!SPOTIFY_KINDS.includes(kind)) {
    return { ok: false, reason: 'Paste a Spotify playlist, album, track, artist or podcast link.' };
  }
  const id = parts[1] ?? '';
  if (!SPOTIFY_ID.test(id)) return { ok: false, reason: 'That Spotify link looks cut short. Copy it again from Share, then Copy link.' };
  return { ok: true, ref: { service: 'spotify', kind, id } };
}

function parseYouTube(url: URL | null): ParseResult | null {
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const isShort = host === 'youtu.be';
  if (!isShort && host !== 'youtube.com' && host !== 'music.youtube.com' && host !== 'youtube-nocookie.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const list = url.searchParams.get('list') ?? undefined;
  let video: string | undefined;
  if (isShort) video = parts[0];
  else if (parts[0] === 'watch') video = url.searchParams.get('v') ?? undefined;
  else if (['embed', 'live', 'shorts', 'v'].includes(parts[0] ?? '')) video = parts[1];
  else if (parts[0] === 'playlist') video = undefined;
  else return { ok: false, reason: 'Paste a YouTube video, live stream or playlist link. Channel pages can’t be played.' };

  // Mixes ("RD…") are generated per person and can’t be embedded as a list, so keep the video only.
  const usableList = list && YT_LIST.test(list) && !list.startsWith('RD') ? list : undefined;
  if (video !== undefined) {
    if (!YT_VIDEO.test(video)) return { ok: false, reason: 'That YouTube link looks cut short. Copy it again from Share.' };
    return { ok: true, ref: usableList ? { service: 'youtube', kind: 'video', id: video, list: usableList } : { service: 'youtube', kind: 'video', id: video } };
  }
  if (usableList) return { ok: true, ref: { service: 'youtube', kind: 'playlist', list: usableList } };
  if (list?.startsWith('RD')) return { ok: false, reason: 'YouTube mixes are made just for you and can’t play here. Paste a song or playlist link instead.' };
  return { ok: false, reason: 'That YouTube playlist link has no playlist in it. Copy it again from Share.' };
}

function parseApple(url: URL | null): ParseResult | null {
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'music.apple.com' && host !== 'embed.music.apple.com' && host !== 'geo.music.apple.com') return null;
  // /au/album/some-name/1440857781?i=1440857786, /us/playlist/name/pl.xxx, /au/song/name/123
  const parts = url.pathname.split('/').filter(Boolean);
  const storefront = (parts[0] ?? '').toLowerCase();
  if (!STOREFRONT.test(storefront)) return { ok: false, reason: 'That Apple Music link is missing its country. Copy it again from Share, then Copy Link.' };
  const kind = parts[1];
  const last = parts[parts.length - 1] ?? '';
  const slug = parts.length >= 4 ? parts[2] : '';
  if (kind === 'album') {
    if (!APPLE_NUMERIC.test(last)) return { ok: false, reason: 'That Apple Music album link looks cut short.' };
    const song = url.searchParams.get('i') ?? undefined;
    if (song && APPLE_NUMERIC.test(song)) return { ok: true, ref: { service: 'apple', kind: 'song', id: song, storefront, slug, song: last } };
    return { ok: true, ref: { service: 'apple', kind: 'album', id: last, storefront, slug } };
  }
  if (kind === 'song') {
    if (!APPLE_NUMERIC.test(last)) return { ok: false, reason: 'That Apple Music song link looks cut short.' };
    return { ok: true, ref: { service: 'apple', kind: 'song', id: last, storefront, slug } };
  }
  if (kind === 'playlist') {
    if (!APPLE_PLAYLIST.test(last)) return { ok: false, reason: 'That Apple Music playlist link looks cut short.' };
    return { ok: true, ref: { service: 'apple', kind: 'playlist', id: last, storefront, slug } };
  }
  if (kind === 'station') {
    if (!APPLE_STATION.test(last)) return { ok: false, reason: 'That Apple Music station link looks cut short.' };
    return { ok: true, ref: { service: 'apple', kind: 'station', id: last, storefront, slug } };
  }
  return { ok: false, reason: 'Paste an Apple Music playlist, album, song or station link.' };
}

/** Reads a pasted link. `expect` limits it to one service, with a hint if another was pasted. */
export function parseMusicLink(input: string, expect?: MusicService): ParseResult {
  const text = input.trim();
  if (!text) return { ok: false, reason: 'Paste a link first.' };
  const url = toUrl(text);
  const result = parseSpotify(text, url) ?? parseYouTube(url) ?? parseApple(url);
  if (!result) return { ok: false, reason: 'That isn’t a Spotify, YouTube or Apple Music link.' };
  if (result.ok && expect && result.ref.service !== expect) {
    return { ok: false, reason: `That’s a ${serviceName(result.ref.service)} link. Switch to ${serviceName(result.ref.service)} above to use it.` };
  }
  return result;
}

export function serviceName(s: MusicService): string {
  return s === 'spotify' ? 'Spotify' : s === 'youtube' ? 'YouTube' : 'Apple Music';
}

/** "Spotify playlist", "YouTube video", "Apple Music album". */
export function describeRef(ref: MusicRef): string {
  const kind = ref.service === 'youtube' && ref.kind === 'video' && ref.list ? 'playlist' : ref.kind === 'track' ? 'song' : ref.kind === 'show' ? 'podcast' : ref.kind;
  return `${serviceName(ref.service)} ${kind}`;
}

/** A stable string for a ref: the link that is saved in settings. */
export function canonicalUrl(ref: MusicRef): string {
  switch (ref.service) {
    case 'spotify':
      return `https://open.spotify.com/${ref.kind}/${ref.id}`;
    case 'youtube':
      if (ref.kind === 'playlist') return `https://www.youtube.com/playlist?list=${ref.list}`;
      return `https://www.youtube.com/watch?v=${ref.id}${ref.list ? `&list=${ref.list}` : ''}`;
    case 'apple': {
      const slug = ref.slug || 'listen';
      if (ref.kind === 'song' && ref.song) return `https://music.apple.com/${ref.storefront}/album/${slug}/${ref.song}?i=${ref.id}`;
      return `https://music.apple.com/${ref.storefront}/${ref.kind}/${slug}/${ref.id}`;
    }
  }
}

/** The Apple Music embed address for a ref (the embed has no script API, it is a plain frame). */
export function appleEmbedUrl(ref: Extract<MusicRef, { service: 'apple' }>): string {
  return canonicalUrl(ref).replace('https://music.apple.com/', 'https://embed.music.apple.com/');
}

/** The Spotify URI the embed controller loads. */
export function spotifyUri(ref: Extract<MusicRef, { service: 'spotify' }>): string {
  return `spotify:${ref.kind}:${ref.id}`;
}

/** What a ref points at, ignoring spelling, country and the name in the address. */
export function refIdentity(ref: MusicRef): string {
  switch (ref.service) {
    case 'spotify': return `spotify:${ref.kind}:${ref.id}`;
    case 'youtube': return ref.kind === 'playlist' ? `youtube:list:${ref.list}` : `youtube:video:${ref.id}:${ref.list ?? ''}`;
    case 'apple': return `apple:${ref.kind}:${ref.id}`;
  }
}

/** Same thing, two spellings: used to tell whether a saved link is one of the picks. */
export function sameRef(a: MusicRef | null, b: MusicRef | null): boolean {
  if (!a || !b) return a === b;
  return refIdentity(a) === refIdentity(b);
}
