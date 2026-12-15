import { useState } from 'react';
import { Headphones } from 'lucide-react';
import { Modal } from '../../components/ui';
import { useAppState, useDispatch } from '../../state/store';
import { AMBIENCES, type Ambience } from '../ambience';
import { serviceName } from './links';
import { useMusic } from './MusicDock';
import { MusicPicker, musicSummary } from './MusicPicker';

const SHORT: Record<Ambience, string> = { lofi: 'Lo-fi', rain: 'Rain', vinyl: 'Vinyl', brown: 'Brown', off: 'Off' };

/**
 * The Study page's sound card: quick soundscape chips, or the Spotify / YouTube / Apple
 * Music player (which floats over this card's slot, so it keeps playing on other pages).
 */
export function FocusSoundCard() {
  const { settings, timer } = useAppState();
  const dispatch = useDispatch();
  const music = useMusic();
  const [open, setOpen] = useState(false);
  const builtin = settings.musicSource === 'builtin' || !music.available;
  const focusRunning = timer.phase === 'focus' && timer.status === 'running';

  const status = builtin
    ? settings.ambience === 'off' ? 'Silence. Just the chime at the end.'
      : focusRunning ? 'Playing while you focus' : 'Plays while you focus, pauses on breaks'
    : music.error ? music.error
    : music.needsTap ? (music.controllable ? 'Press play in the player once. Your browser asks for a tap first.' : 'Press play in the player to start your music.')
    : music.state === 'playing' ? 'Playing. Pauses for breaks.'
    : music.state === 'loading' || music.state === 'off' ? `Loading ${serviceName(music.service ?? 'spotify')}…`
    : !music.controllable ? 'Press play in the player when you start'
    : timer.status === 'paused' ? 'Paused with your session'
    : timer.phase !== 'focus' && timer.status === 'running' ? 'Paused for your break'
    : 'Starts when you start focusing';

  return (
    <section className={`focus-card sound-card${builtin ? '' : ' has-player'}`} aria-labelledby="sound-card-title">
      <div className="focus-card-title">
        <Headphones aria-hidden="true" strokeWidth={1.7} />
        <h2 id="sound-card-title">Sound</h2>
        <button type="button" className="sound-change" onClick={() => setOpen(true)} aria-haspopup="dialog" title={musicSummary(settings)}>
          Change
        </button>
      </div>

      {builtin ? (
        <div className="scape-chips" role="radiogroup" aria-label="Focus soundscape">
          {[...AMBIENCES.map((a) => a.id), 'off' as const].map((id) => {
            const on = settings.ambience === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                className={`scape-chip${on ? ' is-on' : ''}`}
                data-sfx="tab"
                title={id === 'off' ? 'Silence' : AMBIENCES.find((a) => a.id === id)?.name}
                onClick={() => dispatch({ type: 'settings/update', patch: { ambience: id } })}
              >
                {on && focusRunning && id !== 'off' && <span className="mini-eq" aria-hidden="true"><i /><i /><i /></span>}
                {SHORT[id]}
              </button>
            );
          })}
        </div>
      ) : (
        <div ref={music.registerSlot} className={`music-slot kind-${music.kind ?? 'none'}${music.state === 'error' ? ' is-error' : ''}`} aria-hidden="true" />
      )}
      <p className={`sound-status${music.error && !builtin ? ' is-error' : ''}${music.needsTap && !builtin ? ' is-hint' : ''}`} role="status">
        {status}
        {!builtin && music.state === 'error' && <> <button type="button" className="sound-retry" onClick={music.retry}>Try again</button></>}
      </p>

      <Modal open={open} title="Focus sound" onClose={() => setOpen(false)} wide footer={<button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>}>
        <MusicPicker autoFocusTabs />
      </Modal>
    </section>
  );
}
