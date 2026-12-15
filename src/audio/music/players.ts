// Thin adapters over each service's official player, so the rest of the app talks to one
// small interface: load, play, pause, destroy, plus state and error callbacks.
//
// - Spotify: the Embed iFrame API (no key). Full songs when the person is signed in to
//   Spotify in this browser, 30-second previews otherwise.
// - YouTube (and YouTube Music links): the IFrame Player API (no key), shown at 200×200 or
//   more as YouTube requires.
// - Apple Music: the official embed (no key, but no script control: the person presses play
//   in it), or MusicKit JS when the site has an Apple developer token (see docs/MUSIC.md),
//   which plays through Cadence's own controls.
import { appleEmbedUrl, spotifyUri, type MusicRef } from './links';

export type PlayerState = 'loading' | 'ready' | 'playing' | 'paused' | 'error';

export interface PlayerCallbacks {
  onState: (s: PlayerState) => void;
  onError: (message: string) => void;
  /** MusicKit only: what is playing now, for Cadence's own small player. */
  onNowPlaying?: (item: NowPlaying | null) => void;
}

export interface NowPlaying {
  title: string;
  artist: string;
  artwork?: string;
}

export interface MusicPlayer {
  /** True when Cadence can start and pause playback itself. */
  readonly controllable: boolean;
  load(ref: MusicRef): void;
  play(): void;
  pause(): void;
  destroy(): void;
}

// ---------------------------------------------------------------------------------------
// Script loading. Each API is loaded once, on demand, and only when someone picks that
// service, so nobody else downloads third-party code.

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const known = scripts.get(src);
  if (known) return known;
  const p = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false; // MusicKit fails to start intermittently when loaded async
    s.onload = () => resolve();
    s.onerror = () => {
      scripts.delete(src);
      s.remove();
      reject(new Error(`Could not load ${new URL(src).hostname}`));
    };
    document.head.appendChild(s);
  });
  scripts.set(src, p);
  return p;
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(`${what} took too long to load`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

// --- Spotify -----------------------------------------------------------------------------

interface SpotifyController {
  loadEntity?: (uriOrUrl: string) => void;
  loadUri: (uri: string) => void;
  play: () => void;
  pause: () => void;
  resume: () => void;
  destroy: () => void;
  addListener: (event: string, cb: (e: { data?: { isPaused?: boolean; isBuffering?: boolean; position?: number } }) => void) => void;
}
interface SpotifyIFrameApi {
  createController: (el: HTMLElement, opts: { uri: string; width?: string | number; height?: string | number }, cb: (c: SpotifyController) => void) => void;
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIFrameApi) => void;
    onYouTubeIframeAPIReady?: () => void;
    YT?: YTNamespace;
    MusicKit?: MusicKitGlobal;
  }
}

let spotifyApi: Promise<SpotifyIFrameApi> | null = null;
function loadSpotify(): Promise<SpotifyIFrameApi> {
  if (!spotifyApi) {
    spotifyApi = withTimeout(new Promise<SpotifyIFrameApi>((resolve, reject) => {
      window.onSpotifyIframeApiReady = (api) => resolve(api);
      loadScript('https://open.spotify.com/embed/iframe-api/v1').catch(reject);
    }), 15_000, 'Spotify');
    spotifyApi.catch(() => { spotifyApi = null; });
  }
  return spotifyApi;
}

export function createSpotifyPlayer(host: HTMLElement, height: number, cb: PlayerCallbacks): MusicPlayer {
  let controller: SpotifyController | null = null;
  let pending: string | null = null;
  let started = false;
  let dead = false;
  let wantPlay = false;
  cb.onState('loading');
  const mount = document.createElement('div');
  host.appendChild(mount);

  loadSpotify().then((api) => {
    if (dead) return;
    api.createController(mount, { uri: pending ?? 'spotify:playlist:37i9dQZF1DWZeKCadgRdKQ', width: '100%', height }, (c) => {
      if (dead) { c.destroy(); return; }
      controller = c;
      // Let the dock size the frame: 152px beside the timer, 80px as a floating bar.
      const frame = host.querySelector('iframe');
      if (frame) { frame.removeAttribute('height'); frame.removeAttribute('width'); frame.style.cssText = 'width:100%;height:100%;border:0;border-radius:12px;display:block'; }
      c.addListener('ready', () => {
        cb.onState('ready');
        if (wantPlay) c.play();
      });
      c.addListener('playback_started', () => { started = true; });
      c.addListener('playback_update', (e) => {
        const d = e.data;
        if (!d) return;
        if (d.isPaused) cb.onState('paused');
        else if (!d.isBuffering) { started = true; cb.onState('playing'); }
      });
    });
  }, () => {
    if (!dead) cb.onError('Spotify’s player didn’t load. Check your connection, or turn off a blocker for open.spotify.com.');
  });

  let switching: number | undefined;
  return {
    controllable: true,
    load(ref) {
      if (ref.service !== 'spotify') return;
      const uri = spotifyUri(ref);
      if (uri === pending && controller) return;
      pending = uri;
      started = false;
      if (!controller) return; // created with this uri once the API is ready
      (controller.loadEntity ?? controller.loadUri).call(controller, uri);
      // A new pick mid-session carries on playing once Spotify has swapped it in.
      window.clearTimeout(switching);
      switching = window.setTimeout(() => { switching = undefined; if (wantPlay && !dead) controller?.play(); }, 900);
    },
    play() {
      wantPlay = true;
      if (!controller || switching !== undefined) return;
      if (started) controller.resume(); else controller.play();
    },
    pause() {
      wantPlay = false;
      controller?.pause();
    },
    destroy() {
      dead = true;
      window.clearTimeout(switching);
      controller?.destroy();
      host.replaceChildren();
    },
  };
}

// --- YouTube -----------------------------------------------------------------------------

interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (id: string) => void;
  cueVideoById: (id: string) => void;
  cuePlaylist: (o: { list: string; listType: 'playlist'; index?: number }) => void;
  loadPlaylist: (o: { list: string; listType: 'playlist'; index?: number }) => void;
  getPlayerState: () => number;
  destroy: () => void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}

let youtubeApi: Promise<YTNamespace> | null = null;
function loadYouTube(): Promise<YTNamespace> {
  if (!youtubeApi) {
    youtubeApi = withTimeout(new Promise<YTNamespace>((resolve, reject) => {
      if (window.YT?.Player) { resolve(window.YT); return; }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); if (window.YT) resolve(window.YT); };
      loadScript('https://www.youtube.com/iframe_api').catch(reject);
    }), 15_000, 'YouTube');
    youtubeApi.catch(() => { youtubeApi = null; });
  }
  return youtubeApi;
}

const YT_ERRORS: Record<number, string> = {
  2: 'YouTube couldn’t read that link. Copy it again from Share.',
  5: 'This video can’t play in this browser.',
  100: 'That video was removed or is private.',
  101: 'Its owner doesn’t allow it to play outside YouTube. Try another link.',
  150: 'Its owner doesn’t allow it to play outside YouTube. Try another link.',
  153: 'YouTube didn’t get this page’s address, so it won’t play. Reload and try again.',
};

export function createYouTubePlayer(host: HTMLElement, cb: PlayerCallbacks): MusicPlayer {
  let player: YTPlayer | null = null;
  let ready = false;
  let dead = false;
  let wantPlay = false;
  let current: MusicRef | null = null;
  cb.onState('loading');
  const mount = document.createElement('div');
  host.appendChild(mount);

  // Cue a new pick; if music is meant to be playing, load it (which also starts it).
  const cue = (ref: MusicRef) => {
    if (!player || ref.service !== 'youtube') return;
    const list = ref.list;
    if (list) (wantPlay ? player.loadPlaylist : player.cuePlaylist).call(player, { list, listType: 'playlist' });
    else if (ref.kind === 'video') (wantPlay ? player.loadVideoById : player.cueVideoById).call(player, ref.id);
  };

  loadYouTube().then((YT) => {
    if (dead) return;
    const ref = current;
    const vars: Record<string, unknown> = { playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin };
    if (ref?.service === 'youtube' && (ref.kind === 'playlist' || ref.list)) {
      vars.listType = 'playlist';
      vars.list = ref.list;
    }
    player = new YT.Player(mount, {
      host: 'https://www.youtube-nocookie.com',
      width: '100%',
      height: '100%',
      videoId: ref?.service === 'youtube' && ref.kind === 'video' && !ref.list ? ref.id : undefined,
      playerVars: vars,
      events: {
        onReady: () => {
          ready = true;
          cb.onState('ready');
          if (wantPlay) player?.playVideo();
        },
        onStateChange: (e: { data: number }) => {
          if (e.data === 1) cb.onState('playing');
          else if (e.data === 2 || e.data === 0) cb.onState('paused');
          else if (e.data === 5) cb.onState('ready');
        },
        onError: (e: { data: number }) => cb.onError(YT_ERRORS[e.data] ?? 'YouTube couldn’t play this one. Try another link.'),
      },
    });
  }, () => {
    if (!dead) cb.onError('YouTube’s player didn’t load. Check your connection, or turn off a blocker for youtube.com.');
  });

  return {
    controllable: true,
    load(ref) {
      if (ref.service !== 'youtube') return;
      const same = current && current.service === 'youtube' && JSON.stringify(current) === JSON.stringify(ref);
      current = ref;
      if (player && ready && !same) cue(ref);
    },
    play() {
      wantPlay = true;
      if (player && ready) player.playVideo();
    },
    pause() {
      wantPlay = false;
      if (player && ready) player.pauseVideo();
    },
    destroy() {
      dead = true;
      try { player?.destroy(); } catch { /* already gone */ }
      host.replaceChildren();
    },
  };
}

// --- Apple Music: the embed --------------------------------------------------------------

export function createAppleEmbed(host: HTMLElement, cb: PlayerCallbacks): MusicPlayer {
  const frame = document.createElement('iframe');
  // Attributes as in Apple's own embed code.
  frame.setAttribute('allow', 'autoplay *; encrypted-media *; fullscreen *; clipboard-write');
  frame.setAttribute('sandbox', 'allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation');
  frame.setAttribute('title', 'Apple Music player');
  frame.style.cssText = 'width:100%;height:100%;border:0;overflow:hidden;background:transparent;border-radius:10px';
  frame.addEventListener('load', () => cb.onState('ready'));
  host.appendChild(frame);
  cb.onState('loading');
  return {
    controllable: false,
    load(ref) {
      if (ref.service !== 'apple') return;
      const src = appleEmbedUrl(ref);
      if (frame.src !== src) { cb.onState('loading'); frame.src = src; }
    },
    play() { /* the embed has no script control: the person presses play in it */ },
    pause() { /* same */ },
    destroy() { host.replaceChildren(); },
  };
}

// --- Apple Music: MusicKit JS ------------------------------------------------------------

interface MusicKitInstance {
  isAuthorized: boolean;
  authorize: () => Promise<string>;
  setQueue: (o: Record<string, unknown>) => Promise<unknown>;
  play: () => Promise<void>;
  pause: () => void;
  stop: () => void;
  nowPlayingItem?: { title?: string; artistName?: string; artwork?: { url: string }; attributes?: { name?: string; artistName?: string; artwork?: { url: string } } };
  addEventListener: (name: string, cb: (e: { state?: number }) => void) => void;
}
interface MusicKitGlobal {
  configure: (o: Record<string, unknown>) => Promise<MusicKitInstance> | MusicKitInstance;
  getInstance: () => MusicKitInstance;
  PlaybackStates?: Record<string, number>;
}

let musicKit: Promise<MusicKitInstance> | null = null;

/** Asks Cadence's server for a developer token. Null when the site has none (the usual case). */
export async function fetchAppleDeveloperToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/apple-music-token', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json()) as { token?: unknown };
    return typeof body.token === 'string' && body.token.length > 20 ? body.token : null;
  } catch {
    return null;
  }
}

function loadMusicKit(token: string): Promise<MusicKitInstance> {
  if (!musicKit) {
    musicKit = withTimeout(new Promise<MusicKitInstance>((resolve, reject) => {
      const configure = async () => {
        try {
          const MK = window.MusicKit;
          if (!MK) throw new Error('MusicKit missing');
          const inst = await MK.configure({ developerToken: token, app: { name: 'Cadence', build: '1.0.0' } });
          resolve(inst ?? MK.getInstance());
        } catch (e) {
          reject(e);
        }
      };
      if (window.MusicKit) { void configure(); return; }
      document.addEventListener('musickitloaded', () => { void configure(); }, { once: true });
      loadScript('https://js-cdn.music.apple.com/musickit/v3/musickit.js').catch(reject);
    }), 20_000, 'Apple Music');
    musicKit.catch(() => { musicKit = null; });
  }
  return musicKit;
}

const artworkUrl = (a?: { url: string }) => a?.url.replace('{w}', '120').replace('{h}', '120');

export interface AppleKitPlayer extends MusicPlayer {
  signIn(): Promise<boolean>;
  readonly signedIn: boolean;
}

export function createAppleKitPlayer(token: string, cb: PlayerCallbacks): AppleKitPlayer {
  let inst: MusicKitInstance | null = null;
  let queued: MusicRef | null = null;
  let loadedKey = '';
  let wantPlay = false;
  let dead = false;
  cb.onState('loading');

  const queue = async () => {
    if (!inst || !queued || queued.service !== 'apple') return;
    const key = `${queued.kind}:${queued.id}`;
    if (key === loadedKey) return;
    loadedKey = key;
    const opt = queued.kind === 'song' ? { song: queued.id } : queued.kind === 'album' ? { album: queued.id } : queued.kind === 'station' ? { station: queued.id } : { playlist: queued.id };
    await inst.setQueue({ ...opt, startPlaying: false });
  };

  loadMusicKit(token).then((i) => {
    if (dead) return;
    inst = i;
    const states = window.MusicKit?.PlaybackStates ?? { playing: 2, paused: 3, stopped: 4, ended: 5 };
    i.addEventListener('playbackStateDidChange', (e) => {
      if (e.state === states.playing) cb.onState('playing');
      else if (e.state === states.paused || e.state === states.stopped || e.state === states.ended) cb.onState('paused');
    });
    i.addEventListener('nowPlayingItemDidChange', () => {
      const it = i.nowPlayingItem;
      if (!it) { cb.onNowPlaying?.(null); return; }
      cb.onNowPlaying?.({
        title: it.title ?? it.attributes?.name ?? 'Apple Music',
        artist: it.artistName ?? it.attributes?.artistName ?? '',
        artwork: artworkUrl(it.artwork ?? it.attributes?.artwork),
      });
    });
    cb.onState('ready');
    void queue().then(() => { if (wantPlay) void i.play().catch(() => undefined); }, () => cb.onError('Apple Music couldn’t open that link.'));
  }, () => {
    if (!dead) cb.onError('Apple Music didn’t load. Check your connection, or try the Apple Music player instead.');
  });

  return {
    controllable: true,
    get signedIn() { return Boolean(inst?.isAuthorized); },
    load(ref) {
      if (ref.service !== 'apple') return;
      queued = ref;
      void queue().catch(() => cb.onError('Apple Music couldn’t open that link.'));
    },
    play() {
      wantPlay = true;
      if (!inst) return;
      void queue().then(() => inst?.play()).catch(() => cb.onError('Apple Music couldn’t start playing. Press play to try again.'));
    },
    pause() {
      wantPlay = false;
      inst?.pause();
    },
    async signIn() {
      if (!inst) return false;
      try { await inst.authorize(); return inst.isAuthorized; } catch { return false; }
    },
    destroy() {
      dead = true;
      try { inst?.stop(); } catch { /* nothing playing */ }
    },
  };
}
