import { useEffect, useRef } from 'react';
import { changeOrigin, useAppState } from '../state/store';
import { todaysTasks } from '../state/selectors';
import { installAudioUnlock } from './engine';
import { configureSfx, playSfx, type Sfx } from './sfx';
import { setSessionAmbience } from './ambience';
import { preloadMechanicalSounds, setMechanicalSoundsEnabled } from './mechanical';
import { focusStageActive } from '../timer/useTimer';
import { isReducedMotion } from '../state/selectors';
import { claimSessionAudio, joinSessionAudio, useOwnsSessionAudio } from './sessionAudio';

/**
 * Mounted once in the app shell. Gives every control a small, satisfying sound without
 * each component knowing about audio:
 * - taps are matched by role (buttons, links, tabs, switches, checkboxes) through one
 *   delegated listener; any element can choose its own sound with `data-sfx="name"`,
 *   or opt out with `data-sfx="none"`;
 * - outcomes (a session starting or pausing, coins, a longer streak, every task done)
 *   are noticed from state changes, so they sound the same wherever they happen. Only
 *   changes made here count: another tab's changes, the account syncing and a reset
 *   stay quiet;
 * - the built-in focus soundscape follows the timer: it plays while focus runs and
 *   fades out on pause, breaks, stop and completion.
 * With Cadence open in several tabs, only the tab that has the session's audio plays the
 * soundscape and the rewards for finishing (see sessionAudio.ts).
 */
export function SoundEffects() {
  const state = useAppState();
  const { settings, timer } = state;
  const origin = changeOrigin(state);
  const ownsAudio = useOwnsSessionAudio();
  const reduce = isReducedMotion(state);

  useEffect(() => {
    joinSessionAudio();
    preloadMechanicalSounds();
    return installAudioUnlock();
  }, []);
  useEffect(() => {
    configureSfx(settings.uiSounds, settings.volume);
    setMechanicalSoundsEnabled(settings.uiSounds);
  }, [settings.uiSounds, settings.volume]);

  useEffect(() => {
    // The sound is chosen as the click begins, before any handler changes the control, so
    // a switch that is on sounds like switching off. It plays straight after, once a
    // change to the sound settings themselves has taken effect.
    const onClick = (e: MouseEvent) => {
      const name = clickSound(e.target);
      if (name) window.setTimeout(() => playSfx(name), 0);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // Session moments, wherever they come from in this tab (Study page, Home, the floating
  // companion, Space). Starting or resuming here also brings the session's audio here.
  const prevTimer = useRef(timer);
  useEffect(() => {
    const was = prevTimer.current;
    prevTimer.current = timer;
    if (origin !== 'here' || was.sessionId !== timer.sessionId) return;
    // On the Study page the tonearm's own sounds (lift, swing, touchdown) mark these moments.
    const tonearm = focusStageActive() && !reduce;
    if (was.status !== 'running' && timer.status === 'running') {
      claimSessionAudio();
      if (!tonearm) playSfx(was.status === 'paused' ? 'resume' : timer.phase === 'focus' ? 'start' : 'resume');
    } else if (was.status === 'running' && timer.status === 'paused' && !tonearm) playSfx('pause');
  }, [timer, origin, reduce]);

  // A finished session's rewards sound once, in the tab with the session's audio, whichever
  // tab noticed the session end.
  const prevCoins = useRef(state.store.coins);
  const prevStreak = useRef(state.streak);
  const prevRecords = useRef(state.records.length);
  useEffect(() => {
    const gotRecord = state.records.length > prevRecords.current;
    if (ownsAudio && origin !== 'outside') {
      if (state.store.coins > prevCoins.current) playSfx('coins', { delay: gotRecord ? 2.1 : 0 });
      if (state.streak > prevStreak.current) playSfx('streak', { delay: gotRecord ? 2.7 : 0 });
    }
    prevCoins.current = state.store.coins;
    prevStreak.current = state.streak;
    prevRecords.current = state.records.length;
  }, [state.store.coins, state.streak, state.records.length, ownsAudio, origin]);

  const tasks = todaysTasks(state);
  const allDone = tasks.length > 0 && tasks.every((t) => t.done);
  const prevAllDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !prevAllDone.current && origin === 'here') playSfx('allDone');
    prevAllDone.current = allDone;
  }, [allDone, origin]);

  // The built-in soundscape plays only while a focus interval runs.
  const wantsAmbience = ownsAudio && settings.musicSource === 'builtin' && timer.phase === 'focus' && timer.status === 'running';
  useEffect(() => {
    setSessionAmbience(wantsAmbience ? settings.ambience : null, settings.ambienceVolume, timer.status === 'paused' ? 0.6 : 1.6);
  }, [wantsAmbience, settings.ambience, settings.ambienceVolume, timer.status]);

  return null;
}

/** The sound a click on this element makes, if any. */
function clickSound(target: EventTarget | null): Sfx | null {
  if (!(target instanceof Element)) return null;
  const chosen = target.closest<HTMLElement>('[data-sfx]');
  if (chosen) {
    const name = chosen.dataset.sfx;
    return name && name !== 'none' ? (name as Sfx) : null;
  }
  // A click on a label also fires a click on its input: sound the input's click only.
  const label = target.closest('label');
  if (label && target.tagName !== 'INPUT' && label.querySelector('input')) return null;
  if (target instanceof HTMLInputElement) {
    // A checkbox has already flipped when its click arrives, so this is its new state.
    if (target.type === 'checkbox') return target.checked ? 'check' : 'uncheck';
    if (target.type === 'radio') return 'tab';
    return null;
  }
  const el = target.closest<HTMLElement>('button, a[href], [role="tab"], [role="switch"], summary');
  if (!el || el.getAttribute('aria-disabled') === 'true') return null;
  const role = el.getAttribute('role');
  if (role === 'switch') return el.getAttribute('aria-checked') === 'true' ? 'toggleOff' : 'toggleOn';
  if (role === 'tab') return 'tab';
  if (el.tagName === 'A') return el.closest('nav') ? 'nav' : 'tap';
  if (el.classList.contains('btn-primary') || el.classList.contains('cadence-study-button')) return 'press';
  return 'tap';
}
