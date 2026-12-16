import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, LogIn, Pause, Play, X } from 'lucide-react';
import { useAppState } from '../../state/store';
import type { Settings } from '../../state/types';
import { IS_ARTIFACT } from '../../router';
import { canonicalUrl, parseMusicLink, serviceName, type MusicRef, type MusicService } from './links';
import { picksFor } from './catalog';
import { useOwnsSessionAudio } from '../sessionAudio';
import {
  createAppleEmbed, createAppleKitPlayer, createSpotifyPlayer, createYouTubePlayer, fetchAppleDeveloperToken,
  type AppleKitPlayer, type MusicPlayer, type NowPlaying, type PlayerState,
} from './players';

/** Which concrete player a ref needs. Apple has two: the embed, or MusicKit with a token. */
type PlayerKind = 'spotify' | 'youtube' | 'apple-embed' | 'apple-kit';

export interface MusicApi {
  /** Null when the built-in soundscapes are chosen. */
  ref: MusicRef | null;
  service: MusicService | null;
  kind: PlayerKind | null;
  state: PlayerState | 'off';
  error: string | null;
  /** The browser blocked the automatic start: one press in the player fixes it. */
  needsTap: boolean;
  controllable: boolean;
  nowPlaying: NowPlaying | null;
  apple: { kit: boolean; signedIn: boolean; signIn: () => void };
  play: () => void;
  pause: () => void;
  /** Builds the player again after a load error. */
  retry: () => void;
  /** The Study page offers a spot for the player; without one it floats in a corner. */
  registerSlot: (el: HTMLElement | null) => void;
  /** Music services are off in the embedded preview build, which blocks third-party frames. */
  available: boolean;
}

interface DockControl {
  dismissed: boolean;
  dismiss: () => void;
}

const MusicContext = createContext<MusicApi | null>(null);

export function useMusic(): MusicApi {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used inside MusicProvider');
  return ctx;
}

/** Curated Apple picks are stored with the US storefront; Australians get their own. */
function storefrontFor(settings: Settings): string {
  return settings.language === 'en-AU' || settings.timeZone.startsWith('Australia/') ? 'au' : 'us';
}

export function resolveMusicRef(settings: Settings): MusicRef | null {
  const source = settings.musicSource;
  if (source === 'builtin') return null;
  if (settings.musicLink) {
    const r = parseMusicLink(settings.musicLink, source);
    if (r.ok) return r.ref;
  }
  const pick = picksFor(source)[0];
  if (!pick) return null;
  const r = parseMusicLink(pick.url);
  if (!r.ok) return null;
  return r.ref.service === 'apple' ? { ...r.ref, storefront: storefrontFor(settings) } : r.ref;
}

/** Floating player heights, in CSS pixels. YouTube must be at least 200×200 to play. */
export function playerHeight(kind: PlayerKind | null, width: number): number {
  switch (kind) {
    case 'spotify': return 80;
    case 'youtube': return Math.max(200, Math.round((width * 9) / 16));
    case 'apple-embed': return 175;
    case 'apple-kit': return 64;
    default: return 0;
  }
}

export function MusicProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  const { settings, timer } = state;
  const { pathname } = useLocation();
  const available = !IS_ARTIFACT;
  const ref = useMemo(() => (available ? resolveMusicRef(settings) : null), [available, settings]);
  const refKey = ref ? canonicalUrl(ref) : '';

  // Apple: MusicKit when the site has a developer token, otherwise the plain embed.
  const [appleToken, setAppleToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (ref?.service !== 'apple' || appleToken !== undefined) return;
    let live = true;
    void fetchAppleDeveloperToken().then((t) => { if (live) setAppleToken(t); });
    return () => { live = false; };
  }, [ref?.service, appleToken]);
  const kind: PlayerKind | null = !ref ? null
    : ref.service === 'apple' ? (appleToken === undefined ? null : appleToken ? 'apple-kit' : 'apple-embed')
    : ref.service;

  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const registerSlot = useCallback((el: HTMLElement | null) => setSlot(el), []);

  const sessionActive = timer.status !== 'idle';
  const [everPlayed, setEverPlayed] = useState(false);
  const wanted = Boolean(kind) && (Boolean(slot) || sessionActive || everPlayed);

  const [playerState, setPlayerState] = useState<PlayerState | 'off'>('off');
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [appleSignedIn, setAppleSignedIn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<MusicPlayer | null>(null);
  const stateRef = useRef<PlayerState | 'off'>('off');

  // Follow the timer: play while focus runs; pause for breaks, pauses, stops and completion.
  // With Cadence open in several tabs, only the tab with the session's audio plays.
  const ownsAudio = useOwnsSessionAudio();
  const shouldPlay = ownsAudio && timer.phase === 'focus' && timer.status === 'running';
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;
  // "Stop and hide" on the floating player keeps music off until the Study page is opened
  // again or a new session starts.
  const [dismissed, setDismissed] = useState(false);
  const onFocusPage = pathname === '/focus';
  useEffect(() => { if (onFocusPage || !sessionActive) setDismissed(false); }, [onFocusPage, sessionActive]);
  const dismissedRef = useRef(dismissed);
  dismissedRef.current = dismissed;

  const loadedKey = useRef('');
  const tapTimer = useRef<number | undefined>(undefined);
  const startPlayback = useCallback((p: MusicPlayer) => {
    window.clearTimeout(tapTimer.current);
    p.play();
    if (!p.controllable) { setNeedsTap(true); return; }
    tapTimer.current = window.setTimeout(() => {
      if (stateRef.current !== 'playing' && stateRef.current !== 'error') setNeedsTap(true);
    }, 4500);
  }, []);
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);

  // Create the player when it is first needed, and replace it when the service changes.
  useEffect(() => {
    if (!wanted || !kind) return;
    const host = hostRef.current;
    if (!host) return;
    setError(null);
    setNeedsTap(false);
    setNowPlaying(null);
    const cb = {
      onState: (s: PlayerState) => {
        stateRef.current = s;
        setPlayerState(s);
        if (s === 'playing') { setNeedsTap(false); setError(null); setEverPlayed(true); }
      },
      onError: (m: string) => { setError(m); setPlayerState('error'); stateRef.current = 'error'; },
      onNowPlaying: setNowPlaying,
    };
    let p: MusicPlayer;
    if (kind === 'spotify') p = createSpotifyPlayer(host, 80, cb);
    else if (kind === 'youtube') p = createYouTubePlayer(host, cb);
    else if (kind === 'apple-kit' && appleToken) p = createAppleKitPlayer(appleToken, cb);
    else p = createAppleEmbed(host, cb);
    playerRef.current = p;
    if (ref) { p.load(ref); loadedKey.current = `${kind}|${refKey}`; }
    // A session that started before the player existed (say, from Home) still gets music.
    if (shouldPlayRef.current && !dismissedRef.current) startPlayback(p);
    return () => {
      p.destroy();
      loadedKey.current = '';
      if (playerRef.current === p) playerRef.current = null;
      stateRef.current = 'off';
      setPlayerState('off');
    };
    // Rebuilt only when the kind of player changes; a new link is loaded below instead.
  }, [wanted, kind, appleToken, startPlayback, attempt]);

  // A different link for the same kind of player loads into the existing one.
  useEffect(() => {
    const p = playerRef.current;
    if (!ref || !p || loadedKey.current === `${kind}|${refKey}`) return;
    loadedKey.current = `${kind}|${refKey}`;
    setError(null);
    p.load(ref);
    if (shouldPlayRef.current && !dismissedRef.current) startPlayback(p);
  }, [ref, refKey, kind, wanted, startPlayback]);

  const prevShould = useRef(shouldPlay);
  useEffect(() => {
    const was = prevShould.current;
    prevShould.current = shouldPlay;
    const p = playerRef.current;
    if (!p || shouldPlay === was) return;
    if (shouldPlay) {
      if (!dismissedRef.current) startPlayback(p);
    } else {
      window.clearTimeout(tapTimer.current);
      p.pause();
      setNeedsTap(false);
    }
  }, [shouldPlay, startPlayback]);

  const api = useMemo<MusicApi>(() => ({
    ref,
    service: ref?.service ?? null,
    kind,
    state: playerState,
    error,
    needsTap,
    controllable: kind !== 'apple-embed',
    nowPlaying,
    apple: {
      kit: kind === 'apple-kit',
      signedIn: appleSignedIn,
      signIn: () => {
        const p = playerRef.current as AppleKitPlayer | null;
        if (p && 'signIn' in p) void p.signIn().then(setAppleSignedIn);
      },
    },
    play: () => { setEverPlayed(true); playerRef.current?.play(); },
    pause: () => playerRef.current?.pause(),
    retry: () => setAttempt((n) => n + 1),
    registerSlot,
    available,
  }), [ref, kind, playerState, error, needsTap, nowPlaying, appleSignedIn, registerSlot, available]);

  const dock: DockControl = {
    dismissed,
    dismiss: () => { window.clearTimeout(tapTimer.current); playerRef.current?.pause(); setNeedsTap(false); setDismissed(true); },
  };
  return (
    <MusicContext.Provider value={api}>
      {children}
      <MusicDock api={api} dock={dock} hostRef={hostRef} slot={slot} wanted={wanted} sessionActive={sessionActive} onFocusPage={onFocusPage} />
    </MusicContext.Provider>
  );
}

/**
 * The one place the third-party player lives. It never moves in the page (moving a frame
 * reloads it and stops the music); it is positioned over the Study page's music card when
 * that page is open, and floats in a corner elsewhere so a session's music carries on.
 */
function MusicDock({ api, dock, hostRef, slot, wanted, sessionActive, onFocusPage }: {
  api: MusicApi;
  dock: DockControl;
  hostRef: React.MutableRefObject<HTMLDivElement | null>;
  slot: HTMLElement | null;
  wanted: boolean;
  sessionActive: boolean;
  onFocusPage: boolean;
}) {
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number; clip: string } | null>(null);
  const playing = api.state === 'playing';

  // Track the slot's position: on resize, on any scroll, and on a slow tick for layout shifts.
  useEffect(() => {
    if (!slot) { setBox(null); return; }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = slot.getBoundingClientRect();
      const scroller = slot.closest<HTMLElement>('[data-music-clip]');
      let clip = 'none';
      if (scroller) {
        const c = scroller.getBoundingClientRect();
        const top = Math.max(0, c.top - r.top);
        const bottom = Math.max(0, r.bottom - c.bottom);
        if (top > 0 || bottom > 0) clip = `inset(${top}px 0 ${bottom}px 0 round 12px)`;
      }
      setBox((b) => (b && b.top === r.top && b.left === r.left && b.width === r.width && b.height === r.height && b.clip === clip
        ? b : { top: r.top, left: r.left, width: r.width, height: r.height, clip }));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(slot);
    if (slot.parentElement) ro.observe(slot.parentElement);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    const tick = window.setInterval(schedule, 500);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.clearInterval(tick);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [slot]);

  const inSlot = Boolean(slot && box);
  const corner = !inSlot && wanted && !dock.dismissed && (sessionActive || playing);
  const visible = wanted && (inSlot || corner);
  const where: 'slot' | 'corner' = inSlot ? 'slot' : 'corner';
  const cornerWidth = api.kind === 'youtube' ? 356 : 320;
  const height = inSlot && box ? box.height : playerHeight(api.kind, cornerWidth);
  const style: React.CSSProperties = inSlot && box
    ? { top: box.top, left: box.left, width: box.width, height, clipPath: box.clip === 'none' ? undefined : box.clip }
    : { width: cornerWidth };
  const label = api.service ? serviceName(api.service) : 'Music';

  return (
    <div
      className={`music-dock is-${where}${visible ? '' : ' is-hidden'} kind-${api.kind ?? 'none'}`}
      style={style}
      aria-hidden={visible ? undefined : true}
      role={visible ? 'region' : undefined}
      aria-label={visible ? `${label} player` : undefined}
    >
      {corner && (
        <div className="music-dock-bar">
          <span className={`music-dot${playing ? ' is-on' : ''}`} aria-hidden="true" />
          <span className="music-dock-name">{label}</span>
          {!onFocusPage && <Link to="/focus" className="music-dock-link">Study room <ArrowUpRight aria-hidden="true" size="0.9rem" /></Link>}
          <button
            type="button"
            className="music-dock-x"
            aria-label={`Stop ${label} and hide the player`}
            title="Stop and hide"
            onClick={dock.dismiss}
          >
            <X aria-hidden="true" size="1rem" />
          </button>
        </div>
      )}
      {api.kind === 'apple-kit' && <AppleKitBar api={api} />}
      <div ref={hostRef} className="music-dock-player" style={{ height: api.kind === 'apple-kit' ? 0 : height }} />
    </div>
  );
}

/** Cadence's own controls when Apple Music plays through MusicKit (no Apple frame). */
function AppleKitBar({ api }: { api: MusicApi }) {
  const playing = api.state === 'playing';
  const np = api.nowPlaying;
  return (
    <div className="kit-bar">
      {np?.artwork ? <img className="kit-art" src={np.artwork} alt="" width={44} height={44} /> : <span className="kit-art kit-art-empty" aria-hidden="true" />}
      <span className="kit-text">
        <span className="kit-title">{np?.title ?? 'Apple Music'}</span>
        <span className="kit-artist">{np?.artist || (api.apple.signedIn ? 'Ready' : '30-second previews')}</span>
      </span>
      {!api.apple.signedIn && (
        <button type="button" className="kit-signin" onClick={api.apple.signIn} title="Sign in with your Apple Music subscription for full songs">
          <LogIn aria-hidden="true" size="0.95rem" />Sign in
        </button>
      )}
      <button type="button" className="kit-play" data-sfx="tap" aria-label={playing ? 'Pause music' : 'Play music'} onClick={playing ? api.pause : api.play}>
        {playing ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
      </button>
    </div>
  );
}
