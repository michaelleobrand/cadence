import { useEffect, useRef } from 'react';
import { useAppState } from '../state/store';
import { todaysTasks } from '../state/selectors';
import { installAudioUnlock } from './engine';
import { configureSfx, playSfx, type Sfx } from './sfx';
import { setSessionAmbience } from './ambience';

/**
 * Mounted once in the app shell. Gives every control a small, satisfying sound without
 * each component knowing about audio:
 * - taps are matched by role (buttons, links, tabs, switches, checkboxes) through one
 *   delegated listener; any element can choose its own sound with `data-sfx="name"`,
 *   or opt out with `data-sfx="none"`;
 * - outcomes (a session starting or pausing, coins, a longer streak, every task done)
 *   are noticed from state changes, so they sound the same wherever they happen;
 * - the built-in focus soundscape follows the timer: it plays while focus runs and
 *   fades out on pause, breaks, stop and completion.
 */
export function SoundEffects() {
  const state = useAppState();
  const { settings, timer } = state;

  useEffect(() => installAudioUnlock(), []);
  useEffect(() => { configureSfx(settings.uiSounds, settings.volume); }, [settings.uiSounds, settings.volume]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !(target instanceof Element)) return;
      const chosen = target.closest<HTMLElement>('[data-sfx]');
      if (chosen) {
        const name = chosen.dataset.sfx;
        if (name && name !== 'none') playSfx(name as Sfx);
        return;
      }
      // A click on a label also fires a click on its input: sound the input's click only.
      const label = target.closest('label');
      if (label && target.tagName !== 'INPUT' && label.querySelector('input')) return;
      if (target instanceof HTMLInputElement) {
        if (target.type === 'checkbox') { playSfx(target.checked ? 'check' : 'uncheck'); return; }
        if (target.type === 'radio') { playSfx('tab'); return; }
        return;
      }
      const el = target.closest<HTMLElement>('button, a[href], [role="tab"], [role="switch"], summary');
      if (!el || el.getAttribute('aria-disabled') === 'true') return;
      const role = el.getAttribute('role');
      if (role === 'switch') { playSfx(el.getAttribute('aria-checked') === 'true' ? 'toggleOff' : 'toggleOn'); return; }
      if (role === 'tab') { playSfx('tab'); return; }
      if (el.tagName === 'A') { playSfx(el.closest('nav') ? 'nav' : 'tap'); return; }
      if (el.classList.contains('btn-primary') || el.classList.contains('cadence-study-button')) { playSfx('press'); return; }
      playSfx('tap');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Session moments, wherever they come from (Study page, Home, the floating companion, Space).
  const prevTimer = useRef(timer);
  useEffect(() => {
    const was = prevTimer.current;
    prevTimer.current = timer;
    if (was.sessionId === timer.sessionId) {
      if (was.status !== 'running' && timer.status === 'running') playSfx(was.status === 'paused' ? 'resume' : timer.phase === 'focus' ? 'start' : 'resume');
      else if (was.status === 'running' && timer.status === 'paused') playSfx('pause');
    }
  }, [timer]);

  const prevCoins = useRef(state.store.coins);
  const prevStreak = useRef(state.streak);
  const prevRecords = useRef(state.records.length);
  useEffect(() => {
    const gotRecord = state.records.length > prevRecords.current;
    if (state.store.coins > prevCoins.current) playSfx('coins', { delay: gotRecord ? 2.1 : 0 });
    if (state.streak > prevStreak.current) playSfx('streak', { delay: gotRecord ? 2.7 : 0 });
    prevCoins.current = state.store.coins;
    prevStreak.current = state.streak;
    prevRecords.current = state.records.length;
  }, [state.store.coins, state.streak, state.records.length]);

  const tasks = todaysTasks(state);
  const allDone = tasks.length > 0 && tasks.every((t) => t.done);
  const prevAllDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !prevAllDone.current) playSfx('allDone');
    prevAllDone.current = allDone;
  }, [allDone]);

  // The built-in soundscape plays only while a focus interval runs.
  const wantsAmbience = settings.musicSource === 'builtin' && timer.phase === 'focus' && timer.status === 'running';
  useEffect(() => {
    setSessionAmbience(wantsAmbience ? settings.ambience : null, settings.ambienceVolume, timer.status === 'paused' ? 0.6 : 1.6);
  }, [wantsAmbience, settings.ambience, settings.ambienceVolume, timer.status]);

  return null;
}
