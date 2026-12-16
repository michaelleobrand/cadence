import { describe, expect, it } from 'vitest';
import { appleEmbedUrl, canonicalUrl, describeRef, parseMusicLink, sameRef, spotifyUri } from './links';

const ok = (input: string, expect?: Parameters<typeof parseMusicLink>[1]) => {
  const r = parseMusicLink(input, expect);
  if (!r.ok) throw new Error(`expected ok for ${input}: ${r.reason}`);
  return r.ref;
};
const bad = (input: string, expect?: Parameters<typeof parseMusicLink>[1]) => {
  const r = parseMusicLink(input, expect);
  if (r.ok) throw new Error(`expected a rejection for ${input}`);
  return r.reason;
};

describe('Spotify links', () => {
  it('reads share links, regional links, embeds and URIs', () => {
    expect(ok('https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ?si=abc123')).toEqual({ service: 'spotify', kind: 'playlist', id: '37i9dQZF1DWZeKCadgRdKQ' });
    expect(ok('open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy')).toMatchObject({ kind: 'album', id: '4aawyAB9vmqN3uQ7FjRGTy' });
    expect(ok('https://open.spotify.com/embed/track/11dFghVXANMlKmJXsNCbNl')).toMatchObject({ kind: 'track' });
    expect(ok('spotify:playlist:37i9dQZF1DX4sWSpwq3LiO')).toMatchObject({ kind: 'playlist', id: '37i9dQZF1DX4sWSpwq3LiO' });
  });
  it('explains what is wrong with links it cannot use', () => {
    expect(bad('https://spotify.link/AbCdEf')).toMatch(/Short Spotify links/);
    expect(bad('https://open.spotify.com/playlist/37i9dQZF1DW')).toMatch(/cut short/);
    expect(bad('https://open.spotify.com/user/spotify')).toMatch(/playlist, album/);
  });
  it('makes the URI the embed controller wants', () => {
    const ref = ok('https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ');
    if (ref.service !== 'spotify') throw new Error('wrong service');
    expect(spotifyUri(ref)).toBe('spotify:playlist:37i9dQZF1DWZeKCadgRdKQ');
  });
});

describe('YouTube and YouTube Music links', () => {
  it('reads every common video address', () => {
    for (const link of [
      'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      'https://youtu.be/jfKfPfyJRdk?si=xyz',
      'https://m.youtube.com/watch?v=jfKfPfyJRdk&t=30',
      'https://www.youtube.com/live/jfKfPfyJRdk?feature=share',
      'https://www.youtube.com/embed/jfKfPfyJRdk',
      'https://music.youtube.com/watch?v=jfKfPfyJRdk',
      'youtube.com/shorts/jfKfPfyJRdk',
    ]) expect(ok(link)).toEqual({ service: 'youtube', kind: 'video', id: 'jfKfPfyJRdk' });
  });
  it('keeps playlists, including YouTube Music albums', () => {
    expect(ok('https://www.youtube.com/playlist?list=PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo')).toEqual({ service: 'youtube', kind: 'playlist', list: 'PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo' });
    expect(ok('https://music.youtube.com/playlist?list=OLAK5uy_kRCHvnMmrJYk4CmwVOmoFpkWYBF0VoLsM')).toMatchObject({ kind: 'playlist' });
    expect(ok('https://www.youtube.com/watch?v=jfKfPfyJRdk&list=PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo')).toMatchObject({ kind: 'video', list: 'PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo' });
  });
  it('drops personal mixes, which cannot be embedded', () => {
    expect(ok('https://music.youtube.com/watch?v=jfKfPfyJRdk&list=RDAMVMjfKfPfyJRdk')).toEqual({ service: 'youtube', kind: 'video', id: 'jfKfPfyJRdk' });
    expect(bad('https://www.youtube.com/playlist?list=RDCLAK5uy_abc')).toMatch(/mixes/);
  });
  it('rejects channels and broken ids', () => {
    expect(bad('https://www.youtube.com/@LofiGirl')).toMatch(/Channel pages/);
    expect(bad('https://youtu.be/short')).toMatch(/cut short/);
  });
});

describe('Apple Music links', () => {
  it('reads playlists, albums, songs and album tracks', () => {
    expect(ok('https://music.apple.com/ca/playlist/essential-focus-tracks/pl.a7c726e94de94056bc97640504221c3c')).toEqual({
      service: 'apple', kind: 'playlist', id: 'pl.a7c726e94de94056bc97640504221c3c', storefront: 'ca', slug: 'essential-focus-tracks',
    });
    expect(ok('https://music.apple.com/au/album/folklore/1524801260')).toMatchObject({ kind: 'album', id: '1524801260', storefront: 'au' });
    expect(ok('https://music.apple.com/au/album/folklore/1524801260?i=1524801265')).toMatchObject({ kind: 'song', id: '1524801265', song: '1524801260' });
    expect(ok('https://music.apple.com/us/song/the-1/1524801265')).toMatchObject({ kind: 'song', id: '1524801265' });
    expect(ok('https://music.apple.com/us/station/focus/ra.1460380154')).toMatchObject({ kind: 'station' });
  });
  it('builds the embed address from the same parts', () => {
    const ref = ok('https://music.apple.com/au/album/folklore/1524801260?i=1524801265');
    if (ref.service !== 'apple') throw new Error('wrong service');
    expect(appleEmbedUrl(ref)).toBe('https://embed.music.apple.com/au/album/folklore/1524801260?i=1524801265');
  });
  it('rejects artist pages and links with no country', () => {
    expect(bad('https://music.apple.com/us/artist/taylor-swift/159260351')).toMatch(/playlist, album, song or station/);
    expect(bad('https://music.apple.com/playlist/x/pl.a7c726e94de94056bc97640504221c3c')).toMatch(/country/);
  });
});

describe('general behaviour', () => {
  it('says which service a link belongs to when the wrong tab is open', () => {
    expect(bad('https://youtu.be/jfKfPfyJRdk', 'spotify')).toMatch(/That’s a YouTube link/);
  });
  it('rejects text that is not a music link', () => {
    expect(bad('')).toMatch(/Paste a link/);
    expect(bad('lofi beats')).toMatch(/isn’t a Spotify, YouTube or Apple Music link/);
    expect(bad('https://example.com/playlist/37i9dQZF1DWZeKCadgRdKQ')).toMatch(/isn’t a Spotify/);
  });
  it('round-trips through the saved form', () => {
    for (const link of [
      'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ?si=1',
      'https://youtu.be/jfKfPfyJRdk',
      'https://music.youtube.com/watch?v=jfKfPfyJRdk&list=PLOzDu-MXXLliO9fBNZOQTBDddoA3FzZUo',
      'https://music.apple.com/au/album/folklore/1524801260?i=1524801265',
    ]) {
      const ref = ok(link);
      expect(sameRef(ok(canonicalUrl(ref)), ref)).toBe(true);
    }
  });
  it('describes refs in plain words', () => {
    expect(describeRef(ok('https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl'))).toBe('Spotify song');
    expect(describeRef(ok('https://youtu.be/jfKfPfyJRdk'))).toBe('YouTube video');
  });
});
