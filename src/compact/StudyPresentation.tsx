import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppState, useDispatch } from '../state/store';
import { isReducedMotion } from '../state/selectors';
import { elapsedMs, formatClock, phaseLabel, remainingMs } from '../timer/timerCore';
import { nudgeTimers } from '../timer/useTimer';
import { unlockAudio } from '../timer/chime';
import { CompactTimer } from './CompactTimer';
import { DEG_PER_MS } from './MiniRecord';
import { exitAppFullscreen, fullscreenAvailable, isFullscreen, requestAppFullscreen } from './fullscreen';
import {
  INTERRUPTION_GRACE_MS, interruptionPauseAt, isCompact, nextPresentation, pauseOnClose, pipSupported, sessionGone,
  type Presentation, type PresentationEvent,
} from './presentation';
import './compact-timer.css';
import compactCss from './compact-timer.css?inline';

type DocumentPiP = { requestWindow: (o?: { width?: number; height?: number }) => Promise<Window> };
const pipApi = () => (window as Window & { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;

interface StudyPresentationApi {
  presentation: Presentation;
  /** Call from the click itself: opens the floating companion (or the in-app card). */
  openCompact: () => void;
  /** Call from a Study/Start/Resume click: asks for full screen where the browser allows. */
  enterImmersive: () => void;
  /** Full screen was wanted but isn't active (left with Escape, or after returning from compact). */
  offerFullscreen: boolean;
  requestFullscreenAgain: () => void;
  dismissFullscreenOffer: () => void;
  /** Hide the app chrome (sidebar) while the Focus screen is truly full screen. */
  immersiveChrome: boolean;
  /** Set when focus was paused because the student left the Focus screen. */
  pausedWhileAway: boolean;
}

const Ctx = createContext<StudyPresentationApi | null>(null);

export function useStudyPresentation(): StudyPresentationApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStudyPresentation outside provider');
  return c;
}

/** Rewrites url(...) in copied CSS to absolute URLs, since the floating window's document is about:blank. */
function absolutiseUrls(css: string, base: string): string {
  return css.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q: string, u: string) => {
    if (/^(data:|blob:|https?:|#)/i.test(u)) return m;
    try { return `url(${q}${new URL(u, base).href}${q})`; } catch { return m; }
  });
}

/** Copies the app's font declarations (Source Serif 4) into the floating window. */
function fontFaceCss(): string {
  const out: string[] = [];
  const walk = (sheet: CSSStyleSheet, depth: number) => {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { return; } // cross-origin sheet: skip, Georgia fallback still applies
    const base = sheet.href ?? document.baseURI;
    for (const r of Array.from(rules)) {
      if (r instanceof CSSFontFaceRule) out.push(absolutiseUrls(r.cssText, base));
      else if (r instanceof CSSImportRule && r.styleSheet && depth < 4) walk(r.styleSheet, depth + 1);
    }
  };
  for (const s of Array.from(document.styleSheets)) walk(s, 0);
  return out.join('\n');
}

function preparePipDocument(win: Window): HTMLElement {
  const d = win.document;
  d.title = 'Cadence';
  const style = d.createElement('style');
  style.textContent = `${fontFaceCss()}\n${compactCss}\nhtml,body{margin:0;padding:0;background:#f7e4c8;}body{overflow-x:hidden;overflow-y:auto;}`;
  d.head.appendChild(style);
  const root = d.createElement('div');
  root.id = 'cadence-compact';
  d.body.appendChild(root);
  return root;
}

/** Re-renders from a given window's own clock (the floating window is never throttled like a hidden tab). */
function useWindowNow(win: Window, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = win.setInterval(() => setNow(Date.now()), 250);
    return () => win.clearInterval(id);
  }, [win, active]);
  return now;
}

export function StudyPresentationProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { timer } = state;

  const [presentation, setPresentation] = useState<Presentation>('immersive');
  // Mirrors `presentation` synchronously, so the intentional-transition guard is in place
  // before any fullscreen/visibility event that a request might trigger.
  const presRef = useRef<Presentation>('immersive');
  const send = useCallback((e: PresentationEvent) => {
    const next = nextPresentation(presRef.current, e);
    if (next !== presRef.current) { presRef.current = next; setPresentation(next); }
    return next;
  }, []);

  const timerRef = useRef(timer);
  timerRef.current = timer;
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const pipRef = useRef<Window | null>(null);
  const [pipRoot, setPipRoot] = useState<HTMLElement | null>(null);
  const closeIntent = useRef<'expand' | 'session' | null>(null);
  const [fallback, setFallback] = useState<'unsupported' | 'blocked' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [wantFs, setWantFs] = useState(false);
  const [fs, setFs] = useState(isFullscreen);
  const [pausedWhileAway, setPausedWhileAway] = useState(false);

  // ---- closing / ending -------------------------------------------------------------
  /** The student dismissed compact (its X or the window's own close). Never stops or awards. */
  const dismissCompact = useCallback(() => {
    setConfirming(false);
    const paused = pauseOnClose(timerRef.current);
    if (paused) dispatch({ type: 'timer/pause', now: Date.now() });
    send({ type: 'closed' });
    // Show Resume / End on the Focus screen when they come back.
    if (paused) navigate('/focus');
  }, [dispatch, navigate, send]);

  // The opener itself is unloading (reload/close): the browser closes the floating window
  // too. Persistence and recovery handle the session; don't treat that as a close.
  const openerUnloading = useRef(false);
  useEffect(() => {
    const on = () => { openerUnloading.current = true; };
    window.addEventListener('pagehide', on);
    return () => window.removeEventListener('pagehide', on);
  }, []);

  const onPipHide = useCallback(() => {
    if (openerUnloading.current) return;
    const intent = closeIntent.current;
    closeIntent.current = null;
    pipRef.current = null;
    setPipRoot(null);
    if (intent === 'expand' || intent === 'session') return; // intentional: already handled
    if (isCompact(presRef.current)) dismissCompact(); // native close button
  }, [dismissCompact]);

  const closePip = useCallback((intent: 'expand' | 'session' | null) => {
    const w = pipRef.current;
    if (!w) return;
    closeIntent.current = intent;
    try { w.close(); } catch { /* already gone */ }
  }, []);

  // ---- opening ----------------------------------------------------------------------
  const openCompact = useCallback(() => {
    const t = timerRef.current;
    if (t.status !== 'running' && t.status !== 'paused') return;
    if (send({ type: 'requestCompact' }) !== 'openingCompact') return; // guard repeated clicks
    setConfirming(false);
    setWantFs(false);
    setPausedWhileAway(false);
    // Request first, straight from the click, before anything can use up the user activation.
    let req: Promise<Window> | null = null;
    if (pipSupported()) {
      try { req = pipApi()!.requestWindow({ width: 300, height: 160 }); } catch (e) { req = Promise.reject(e); }
    }
    exitAppFullscreen(); // they asked to study with other resources
    if (!req) { setFallback('unsupported'); send({ type: 'pipFailed' }); return; }
    req.then((win) => {
      if (presRef.current !== 'openingCompact') { try { win.close(); } catch { /* ignore */ } return; }
      const root = preparePipDocument(win);
      pipRef.current = win;
      win.addEventListener('pagehide', onPipHide, { once: true });
      setPipRoot(root);
      setFallback(null);
      send({ type: 'pipOpened' });
    }, (err: unknown) => {
      setFallback((err as { name?: string })?.name === 'NotAllowedError' ? 'blocked' : 'unsupported');
      send({ type: 'pipFailed' });
    });
  }, [onPipHide, send]);

  // ---- returning ----------------------------------------------------------------------
  const expand = useCallback((fromWindow: boolean) => {
    if (send({ type: 'expand' }) !== 'returning') return;
    setConfirming(false);
    if (fromWindow) closePip('expand');
    navigate('/focus');
    try { window.focus(); } catch { /* the browser decides */ }
    if (fullscreenAvailable()) {
      setWantFs(true);
      // The in-app card is in this document, so its click can ask directly. A click in the
      // floating window can't grant full screen here: the Focus screen offers a button instead.
      if (!fromWindow) void requestAppFullscreen();
    }
  }, [closePip, navigate, send]);

  // Finish the return once this tab is actually visible again (no false interruption pause).
  useEffect(() => {
    if (presentation !== 'returning') return;
    let to = 0;
    const settle = () => {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(to);
      to = window.setTimeout(() => send({ type: 'returned' }), 400);
    };
    settle();
    document.addEventListener('visibilitychange', settle);
    return () => { document.removeEventListener('visibilitychange', settle); window.clearTimeout(to); };
  }, [presentation, send]);

  // The session was stopped, reset or signed out: nothing left to present.
  useEffect(() => {
    if (presRef.current === 'immersive' || !sessionGone(timer)) return;
    setConfirming(false);
    closePip('session');
    send({ type: 'sessionEnded' });
    if (timer.lastOutcome === 'stopped') navigate('/focus'); // shows "Session stopped. Nothing awarded."
  }, [timer, closePip, send, navigate]);
  useEffect(() => {
    if (sessionGone(timer)) setWantFs(false);
    if (timer.status === 'running') setPausedWhileAway(false);
  }, [timer]);

  // Close the floating window if the app shell goes away.
  useEffect(() => () => closePip('session'), [closePip]);

  // ---- immersive: full screen and interruptions ------------------------------------
  useEffect(() => {
    const on = () => setFs(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const enterImmersive = useCallback(() => {
    if (presRef.current !== 'immersive' || !fullscreenAvailable()) return;
    setWantFs(true);
    void requestAppFullscreen();
  }, []);

  const hiddenSince = useRef<number | null>(document.visibilityState === 'hidden' ? Date.now() : null);
  useEffect(() => {
    let to = 0;
    const check = () => {
      const at = interruptionPauseAt({
        presentation: presRef.current, onFocusScreen: pathRef.current === '/focus',
        timer: timerRef.current, hiddenSince: hiddenSince.current, now: Date.now(),
      });
      if (at == null) return;
      // Backdated: time away is not counted as focus. Dispatched from the event itself, so it
      // lands before the engine could treat a long absence as a completed session.
      dispatch({ type: 'timer/pause', now: at });
      hiddenSince.current = null;
      setPausedWhileAway(true);
    };
    const onVis = () => {
      window.clearTimeout(to);
      if (document.visibilityState === 'hidden') {
        hiddenSince.current = Date.now();
        to = window.setTimeout(check, INTERRUPTION_GRACE_MS + 50);
      } else {
        check(); // reconcile from timestamps, in case background timers were throttled
        hiddenSince.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); window.clearTimeout(to); };
  }, [dispatch]);

  const active = timer.status === 'running' || timer.status === 'paused';
  const api = useMemo<StudyPresentationApi>(() => ({
    presentation,
    openCompact,
    enterImmersive,
    offerFullscreen: wantFs && !fs && presentation !== 'openingCompact' && !isCompact(presentation) && active && fullscreenAvailable(),
    requestFullscreenAgain: () => { void requestAppFullscreen(); },
    dismissFullscreenOffer: () => setWantFs(false),
    immersiveChrome: fs && pathname === '/focus' && active && !isCompact(presentation),
    pausedWhileAway,
  }), [presentation, openCompact, enterImmersive, wantFs, fs, active, pathname, pausedWhileAway]);

  // ---- compact view -----------------------------------------------------------------
  const reduce = isReducedMotion(state);
  const view = (variant: 'window' | 'inapp', win: Window) => (
    <CompactView
      win={win}
      variant={variant}
      reduceMotion={reduce}
      confirming={confirming}
      setConfirming={setConfirming}
      onExpand={() => expand(variant === 'window')}
      onClose={() => { if (variant === 'window' && pipRef.current) closePip(null); else dismissCompact(); }}
      footer={variant === 'inapp' ? (
        <p className="cd-mini__footer">
          <span>{fallback === 'blocked' ? 'The floating window was blocked.' : 'This browser can’t float the timer over other tabs.'} It keeps running while you study elsewhere.</span>
          {fallback === 'blocked' && pipSupported() && <button type="button" onClick={openCompact}>Open floating timer</button>}
        </p>
      ) : null}
    />
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {presentation === 'compactPip' && pipRoot && pipRef.current && createPortal(view('window', pipRef.current), pipRoot)}
      {presentation === 'compactInApp' && <div className="cd-dock">{view('inapp', window)}</div>}
    </Ctx.Provider>
  );
}

function CompactView(p: {
  win: Window; variant: 'window' | 'inapp'; reduceMotion: boolean; confirming: boolean;
  setConfirming: (v: boolean) => void; onExpand: () => void; onClose: () => void; footer: ReactNode;
}) {
  const { timer } = useAppState();
  const dispatch = useDispatch();
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const now = useWindowNow(p.win, timer.status === 'running');
  const remaining = remainingMs(timer, now);

  // Let the one root TimerEngine notice the finish promptly (the opener tab may be throttled).
  useEffect(() => { if (timer.status === 'running' && remaining <= 0) nudgeTimers(); }, [timer.status, remaining]);

  const angle = useCallback(() => elapsedMs(timerRef.current, Date.now()) * DEG_PER_MS, []);
  const isFocus = timer.phase === 'focus';

  return (
    <CompactTimer
      variant={p.variant}
      remainingMs={remaining}
      phaseLabel={phaseLabel[timer.phase]}
      status={timer.status}
      angle={angle}
      reduceMotion={p.reduceMotion}
      confirm={p.confirming ? {
        message: `${formatClock(remaining)} left. Ending now won’t earn a record or count toward your weekly goal.`,
        onCancel: () => p.setConfirming(false),
        onConfirm: () => { p.setConfirming(false); dispatch({ type: 'timer/stop' }); },
      } : null}
      onToggle={() => {
        unlockAudio();
        const t = timerRef.current;
        if (t.status === 'running') dispatch({ type: 'timer/pause', now: Date.now() });
        else if (t.status === 'paused') dispatch({ type: 'timer/resume', now: Date.now() });
        else dispatch({ type: 'timer/start', now: Date.now() });
      }}
      onStop={() => {
        const t = timerRef.current;
        if (t.status !== 'running' && t.status !== 'paused') return;
        // Same rules as the Focus screen: focus asks first, a break simply ends.
        if (isFocus) p.setConfirming(true); else dispatch({ type: 'timer/stop' });
      }}
      onExpand={p.onExpand}
      onClose={p.onClose}
      footer={p.footer}
    />
  );
}
