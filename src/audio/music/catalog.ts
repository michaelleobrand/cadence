// A few picks per service so nobody has to go hunting for a link before their first
// session. Every entry was checked against the service's own page in December 2026
// (title and curator below). Editorial playlists can be renamed or retired; a pick that
// stops loading shows the player's own error and the person can paste another link.
import type { MusicService } from './links';

export interface MusicPick {
  service: MusicService;
  title: string;
  /** One short line: what it sounds like. */
  blurb: string;
  url: string;
}

export const MUSIC_PICKS: MusicPick[] = [
  // Spotify editorial playlists (curator: Spotify).
  { service: 'spotify', title: 'Deep Focus', blurb: 'Ambient and post-rock, no words', url: 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ' },
  { service: 'spotify', title: 'lofi beats', blurb: 'Soft hip-hop beats', url: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn' },
  { service: 'spotify', title: 'Peaceful Piano', blurb: 'Quiet solo piano', url: 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO' },
  { service: 'spotify', title: 'Intense Studying', blurb: 'Classical for hard problems', url: 'https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6' },
  { service: 'spotify', title: 'Instrumental Study', blurb: 'Gentle modern instrumentals', url: 'https://open.spotify.com/playlist/37i9dQZF1DX9sIqqvKsjG8' },
  // YouTube live radios (channels: Lofi Girl, Chillhop Music). They also play on YouTube Music.
  { service: 'youtube', title: 'lofi hip hop radio', blurb: 'Lofi Girl, live around the clock', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' },
  { service: 'youtube', title: 'Chillhop Radio', blurb: 'Jazzy lofi, live', url: 'https://www.youtube.com/watch?v=5yx6BWlEVcY' },
  { service: 'youtube', title: 'synthwave radio', blurb: 'Lofi Girl, retro synths, live', url: 'https://www.youtube.com/watch?v=4xDzrJKXOOY' },
  // Apple Music editorial playlists (curator: Apple Music).
  { service: 'apple', title: 'Essential Focus Tracks', blurb: 'Electronic, ambient, modern classical', url: 'https://music.apple.com/us/playlist/essential-focus-tracks/pl.a7c726e94de94056bc97640504221c3c' },
  { service: 'apple', title: 'Sound Therapy: Focus', blurb: 'Gamma beats and soft noise', url: 'https://music.apple.com/us/playlist/sound-therapy-focus/pl.6654fe3086ea43498ff05ed652d6367e' },
  { service: 'apple', title: 'Ambient Music: Studying', blurb: 'Nine long, calm pieces', url: 'https://music.apple.com/us/playlist/ambient-music-studying/pl.572ed2f13c9c493ea5f303108742b13c' },
];

export const picksFor = (service: MusicService) => MUSIC_PICKS.filter((p) => p.service === service);
