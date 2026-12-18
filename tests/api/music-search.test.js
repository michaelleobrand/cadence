import { describe, expect, it } from 'vitest';
import {
  appleResults, configured, decodeEntities, formatDuration, handleSearch, normalizeQuery, rateLimited,
  spotifyResults, youtubeResults,
} from '../../api/music-search.js';

const SPOTIFY_ID = 'a'.repeat(21) + 'Z';
const env = { SPOTIFY_CLIENT_ID: 'id', SPOTIFY_CLIENT_SECRET: 'secret', YOUTUBE_API_KEY: 'yt-key' };
let ipCounter = 0;
const req = (query, headers = {}) => new Request(`https://cadence.example/api/music-search${query}`, {
  headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': `10.0.0.${++ipCounter}`, ...headers },
});
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('music search helpers', () => {
  it('folds spaces so the same search shares a cache entry', () => {
    expect(normalizeQuery('  lofi \n  beats ')).toBe('lofi beats');
    expect(normalizeQuery('x'.repeat(300))).toHaveLength(100);
    expect(normalizeQuery(null)).toBe('');
  });

  it('decodes the HTML entities YouTube puts in titles', () => {
    expect(decodeEntities('Tom &amp; Jerry&#39;s &quot;theme&quot; &#x266B;')).toBe('Tom & Jerry\'s "theme" ♫');
    expect(decodeEntities('&notanentity;')).toBe('&notanentity;');
  });

  it('formats YouTube lengths', () => {
    expect(formatDuration('PT1H2M3S')).toBe('1:02:03');
    expect(formatDuration('PT4M5S')).toBe('4:05');
    expect(formatDuration('PT45S')).toBe('0:45');
    expect(formatDuration('P0D')).toBe('');
    expect(formatDuration(undefined)).toBe('');
  });

  it('knows which services have their keys', () => {
    expect(configured(env)).toEqual({ spotify: true, youtube: true, apple: false });
    expect(configured({ SPOTIFY_CLIENT_ID: 'id', SPOTIFY_CLIENT_SECRET: '  ' })).toEqual({ spotify: false, youtube: false, apple: false });
  });

  it('turns Spotify results into share links, skipping the empty entries Spotify sometimes sends', () => {
    const results = spotifyResults({
      playlists: { items: [null, { id: SPOTIFY_ID, name: 'Deep Focus', owner: { display_name: 'Spotify' }, images: [{ url: 'big', width: 640 }, { url: 'small', width: 60 }, { url: 'mid', width: 300 }] }] },
      albums: { items: [{ id: SPOTIFY_ID, name: 'Blue', artists: [{ name: 'Joni' }], images: [] }] },
      tracks: { items: [{ id: 'not-an-id', name: 'Bad' }, { id: SPOTIFY_ID, name: 'River', artists: [{ name: 'Joni' }, { name: 'X' }], album: { images: [{ url: 'only' }] } }] },
    });
    expect(results).toEqual([
      { id: SPOTIFY_ID, kind: 'playlist', title: 'Deep Focus', subtitle: 'Playlist · Spotify', image: 'mid', url: `https://open.spotify.com/playlist/${SPOTIFY_ID}` },
      { id: SPOTIFY_ID, kind: 'album', title: 'Blue', subtitle: 'Album · Joni', image: null, url: `https://open.spotify.com/album/${SPOTIFY_ID}` },
      { id: SPOTIFY_ID, kind: 'song', title: 'River', subtitle: 'Song · Joni, X', image: 'only', url: `https://open.spotify.com/track/${SPOTIFY_ID}` },
    ]);
  });

  it('keeps only YouTube videos that may play inside Cadence, with their lengths', () => {
    const snippet = (title, extra = {}) => ({ title, channelTitle: 'Lofi &amp; Co', thumbnails: { medium: { url: 'thumb' } }, ...extra });
    const data = { items: [
      { id: { kind: 'youtube#video', videoId: 'aaaaaaaaaaa' }, snippet: snippet('Rain &amp; piano') },
      { id: { kind: 'youtube#video', videoId: 'bbbbbbbbbbb' }, snippet: snippet('Not embeddable') },
      { id: { kind: 'youtube#video', videoId: 'ccccccccccc' }, snippet: snippet('Premieres soon', { liveBroadcastContent: 'upcoming' }) },
      { id: { kind: 'youtube#video', videoId: 'ddddddddddd' }, snippet: snippet('Radio', { liveBroadcastContent: 'live' }) },
      { id: { kind: 'youtube#playlist', playlistId: 'PL1234567890' }, snippet: snippet('Study mix') },
      { id: { kind: 'youtube#channel', channelId: 'UC123' }, snippet: snippet('A channel') },
    ] };
    const playable = new Map([['aaaaaaaaaaa', 'PT1H0M0S'], ['ccccccccccc', 'P0D'], ['ddddddddddd', 'P0D']]);
    expect(youtubeResults(data, playable)).toEqual([
      { id: 'aaaaaaaaaaa', kind: 'video', title: 'Rain & piano', subtitle: '1:00:00 · Lofi & Co', image: 'thumb', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
      { id: 'ddddddddddd', kind: 'video', title: 'Radio', subtitle: 'Live · Lofi & Co', image: 'thumb', url: 'https://www.youtube.com/watch?v=ddddddddddd' },
      { id: 'PL1234567890', kind: 'playlist', title: 'Study mix', subtitle: 'Playlist · Lofi & Co', image: 'thumb', url: 'https://www.youtube.com/playlist?list=PL1234567890' },
    ]);
  });

  it('turns Apple Music results into music.apple.com links with small artwork', () => {
    const results = appleResults({ results: {
      playlists: { data: [{ id: 'pl.1', attributes: { name: 'Pure Focus', curatorName: 'Apple Music Chill', url: 'https://music.apple.com/us/playlist/pure-focus/pl.1', artwork: { url: 'https://is1.mzstatic.com/{w}x{h}bb.{f}' } } }] },
      songs: { data: [{ id: '9', attributes: { name: 'Elsewhere', url: 'https://evil.example/song' } }] },
    } });
    expect(results).toEqual([
      { id: 'pl.1', kind: 'playlist', title: 'Pure Focus', subtitle: 'Playlist · Apple Music Chill', image: 'https://is1.mzstatic.com/120x120bb.jpg', url: 'https://music.apple.com/us/playlist/pure-focus/pl.1' },
    ]);
  });

  it('slows down one visitor after 20 searches a minute', () => {
    const now = 1_000_000;
    for (let i = 0; i < 20; i++) expect(rateLimited('1.2.3.4', now)).toBe(false);
    expect(rateLimited('1.2.3.4', now)).toBe(true);
    expect(rateLimited('1.2.3.4', now + 61_000)).toBe(false);
  });
});

describe('GET /api/music-search', () => {
  it('says which services can search', async () => {
    const res = await handleSearch(req(''), env, () => { throw new Error('no upstream call expected'); });
    expect(await res.json()).toEqual({ services: { spotify: true, youtube: true, apple: false } });
  });

  it('refuses services without keys, other sites and empty searches', async () => {
    const never = () => { throw new Error('no upstream call expected'); };
    expect((await handleSearch(req('?service=apple&q=lofi'), env, never)).status).toBe(501);
    expect((await handleSearch(req('?service=tidal&q=lofi'), env, never)).status).toBe(400);
    expect((await handleSearch(req('?service=spotify&q=lofi', { 'sec-fetch-site': 'cross-site' }), env, never)).status).toBe(403);
    expect((await handleSearch(req('?service=spotify&q=%20a%20'), env, never)).status).toBe(400);
  });

  it('searches Spotify with an app token and lets the CDN keep the answer for an hour', async () => {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url: String(url), auth: init.headers?.authorization });
      if (String(url).startsWith('https://accounts.spotify.com/api/token')) return json({ access_token: 'tok', expires_in: 3600 });
      return json({ playlists: { items: [{ id: SPOTIFY_ID, name: 'Deep Focus', owner: { display_name: 'Spotify' }, images: [] }] } });
    };
    const res = await handleSearch(req('?service=spotify&q=deep%20%20focus&region=au'), env, fetchImpl);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600');
    expect((await res.json()).results).toHaveLength(1);
    expect(calls[0].auth).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`);
    const search = new URL(calls[1].url);
    expect(search.searchParams.get('q')).toBe('deep focus');
    expect(search.searchParams.get('market')).toBe('AU');
    expect(search.searchParams.get('limit')).toBe('5');
    expect(calls[1].auth).toBe('Bearer tok');
  });

  it('reports a used-up YouTube allowance without passing on what Google said', async () => {
    const fetchImpl = async () => json({ error: { errors: [{ reason: 'quotaExceeded' }], message: 'key yt-key is over quota' } }, 403);
    const res = await handleSearch(req('?service=youtube&q=rain'), env, fetchImpl);
    expect(res.status).toBe(429);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('{"error":"quota"}');
  });

  it('asks YouTube which videos may be embedded before answering', async () => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(new URL(String(url)));
      if (String(url).includes('/search?')) return json({ items: [{ id: { kind: 'youtube#video', videoId: 'aaaaaaaaaaa' }, snippet: { title: 'Rain', channelTitle: 'C' } }] });
      return json({ items: [{ id: 'aaaaaaaaaaa', status: { embeddable: true }, contentDetails: { duration: 'PT3M' } }] });
    };
    const res = await handleSearch(req('?service=youtube&q=rain'), env, fetchImpl);
    expect((await res.json()).results[0].subtitle).toBe('3:00 · C');
    expect(urls[0].searchParams.get('safeSearch')).toBe('strict');
    expect(urls[1].pathname).toBe('/youtube/v3/videos');
    expect(urls[1].searchParams.get('id')).toBe('aaaaaaaaaaa');
  });
});
