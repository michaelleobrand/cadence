import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Maximize, Pause, Pencil, PictureInPicture2, Play, SkipForward, Square, Target, X } from 'lucide-react';
import { DIAL, DIAL_DEG_PER_STEP, IllustratedTurntable } from '../components/IllustratedTurntable';
import { RecordReward } from '../components/RecordReward';
import { OnlinePill } from '../components/TopBar';
import { ArtImg, CheckBox, Modal } from '../components/ui';
import { useAppState, useDispatch } from '../state/store';
import { formatClock, phaseLabel } from '../timer/timerCore';
import { COMPLETION_SETTLE_SEC, isMilestoneRecord, useFocusStageMarker, useTimerView } from '../timer/useTimer';
import { unlockAudio } from '../timer/chime';
import { playMechanical, primeMechanicalSounds, tonearmSound } from '../audio/mechanical';
import type { VinylRecord } from '../state/types';
import { isReducedMotion } from '../state/selectors';
import { RoomFocusCard } from '../cloud/ui/RoomFocusCard';
import { useStudyPresentation } from '../compact/StudyPresentation';
import { isCompact } from '../compact/presentation';
import { RotatingQuote } from '../components/RotatingQuote';
import { moodsFor } from '../content/quotePicker';
import { FocusSoundCard } from '../audio/music/FocusSoundCard';

export function Focus() {
  const state = useAppState();
  const dispatch = useDispatch();
  const { timer, remaining, progress } = useTimerView();
  const [confirmStop, setConfirmStop] = useState(false);
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(state.focusGoal);
  const [announce, setAnnounce] = useState('');
  const reduce = isReducedMotion(state);
  const isFocus = timer.phase === 'focus';
  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const lastRecord = state.records[state.records.length - 1];
  const study = useStudyPresentation();
  const compactShowing = isCompact(study.presentation) || study.presentation === 'openingCompact';

  // Announce state changes once, never every second.
  const prev = useRef(`${timer.phase}:${timer.status}`);
  useEffect(() => {
    const key = `${timer.phase}:${timer.status}`;
    if (key === prev.current) return;
    prev.current = key;
    const label = phaseLabel[timer.phase];
    if (timer.status === 'running') setAnnounce(`${label} running. ${formatClock(remaining)} remaining.`);
    else if (timer.status === 'paused') setAnnounce(`${label} paused.`);
    else if (timer.status === 'idle') setAnnounce(`${label} ready.`);
  }, [timer.phase, timer.status, remaining]);

  useFocusStageMarker();

  // Completion: watch for this focus interval finishing while the page is open. The
  // record was already awarded by the reducer; this only stages the presentation.
  const [ceremony, setCeremony] = useState<{ record: VinylRecord | null; milestone: boolean; showReward: boolean } | null>(null);
  const prevTimer = useRef(timer);
  useEffect(() => {
    const prevT = prevTimer.current;
    prevTimer.current = timer;
    if (prevT.phase !== 'focus' || prevT.status !== 'running' || timer.sessionId === prevT.sessionId || timer.lastOutcome !== 'completed') return;
    const record = state.records.find((r) => r.sessionId === prevT.sessionId) ?? null;
    const idx = record ? state.records.indexOf(record) + 1 : 0;
    setCeremony({ record, milestone: !!record && isMilestoneRecord(idx), showReward: !!record && reduce });
  }, [timer, state.records, reduce]);
  useEffect(() => {
    if (!ceremony || ceremony.showReward) return;
    // Let the arm lift, return and the platter coast before the record is presented.
    const id = window.setTimeout(() => {
      if (ceremony.record) setCeremony({ ...ceremony, showReward: true });
      else setCeremony(null);
    }, (COMPLETION_SETTLE_SEC + 0.35) * 1000);
    return () => clearTimeout(id);
  }, [ceremony]);
  const endCeremony = () => setCeremony(null);

  // The brass dial sets the focus length while nothing is playing.
  const dialEnabled = timer.status === 'idle' && isFocus && !state.settings.demoDuration && !ceremony;
  const minutes = state.settings.focusMinutes;
  const [dialDrag, setDialDrag] = useState(0);
  const setMinutes = (m: number) => {
    const next = Math.max(5, Math.min(180, Math.round(m / 5) * 5));
    if (next === minutes) return false;
    dispatch({ type: 'settings/update', patch: { focusMinutes: next } });
    playMechanical('detent');
    return true;
  };
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ last: number; acc: number; minutes: number } | null>(null);
  const pointerAngle = (e: React.PointerEvent) => {
    const r = dialRef.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
  };
  const onDialDown = (e: React.PointerEvent) => {
    if (!dialEnabled) return;
    e.preventDefault();
    primeMechanicalSounds();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { last: pointerAngle(e), acc: 0, minutes };
  };
  const onDialMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const a = pointerAngle(e);
    let delta = a - d.last;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    d.last = a;
    d.acc += delta;
    // Detents: the mark follows the finger, and the value clicks over every 12°.
    const steps = Math.trunc(d.acc / DIAL_DEG_PER_STEP);
    if (steps !== 0) {
      const target = d.minutes + steps * 5;
      const clamped = Math.max(5, Math.min(180, target));
      setMinutes(clamped);
      if (clamped === target) { d.acc -= steps * DIAL_DEG_PER_STEP; d.minutes = clamped; }
      else d.acc = 0; // resting against an end stop
    }
    setDialDrag(d.acc);
  };
  const onDialUp = () => { drag.current = null; setDialDrag(0); };
  const onDialKey = (e: React.KeyboardEvent) => {
    if (!dialEnabled) return;
    const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 15, PageDown: -15 }[e.key];
    if (step) { e.preventDefault(); primeMechanicalSounds(); setMinutes(minutes + step); }
    else if (e.key === 'Home') { e.preventDefault(); setMinutes(5); }
    else if (e.key === 'End') { e.preventDefault(); setMinutes(180); }
  };
  const onDialWheel = (e: React.WheelEvent) => {
    if (!dialEnabled || Math.abs(e.deltaY) < 4) return;
    setMinutes(minutes + (e.deltaY < 0 ? 5 : -5));
  };
  const dialDeg = (minutes / 5) * DIAL_DEG_PER_STEP + dialDrag;

  const onPrimary = () => {
    unlockAudio();
    primeMechanicalSounds();
    if (running) { dispatch({ type: 'timer/pause', now: Date.now() }); return; }
    study.enterImmersive(); // full screen where the browser allows, from this same click
    if (paused) dispatch({ type: 'timer/resume', now: Date.now() });
    else dispatch({ type: 'timer/start', now: Date.now() });
  };
  const onSkip = () => dispatch({ type: 'timer/skip', now: Date.now() });
  const onStop = () => {
    if (timer.status === 'idle') return;
    if (!isFocus) { dispatch({ type: 'timer/stop' }); return; }
    setConfirmStop(true);
  };

  // Keyboard: Space toggles, unless typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(tag) || (e.target as HTMLElement).getAttribute?.('role') === 'slider' || confirmStop) return;
      e.preventDefault();
      onPrimary();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const outcome = timer.lastOutcome;
  const banner =
    outcome === 'completed' && !isFocus ? `Session complete. ${lastRecord ? `“${lastRecord.title}” joined your shelf.` : ''}${lastRecord?.demo ? ' (Demo length: no coins or streak.)' : ''}`
    : outcome === 'completed' && isFocus ? 'Break over. Ready for the next side?'
    : outcome === 'skipped' && !isFocus ? 'Focus skipped. No record for skipped time. Take a breath.'
    : outcome === 'skipped' ? 'Break skipped.'
    : outcome === 'stopped' ? 'Session stopped. Nothing awarded.'
    : null;

  return (
    <div className="focus">
      <ArtImg name="textures/focus-desk" className="focus-wood" sizes="100vw" eager />
      <div className="focus-decor" aria-hidden="true">
        <ArtImg name="botanical/corner-bough" className="focus-bough" sizes="16rem" eager />
        <ArtImg name="botanical/petal-02" className="focus-petal focus-petal-a" sizes="2rem" />
        <ArtImg name="botanical/petal-03" className="focus-petal focus-petal-b" sizes="2rem" />
        <ArtImg name="environment/focus-notebooks" className="focus-notebooks" sizes="13rem" eager />
      </div>
      <div className="focus-stage">
        <IllustratedTurntable spinning={running && !ceremony} reduceMotion={reduce} onArmState={tonearmSound} onRecord={timer.status !== 'idle' && !ceremony} progress={progress} dialDeg={dialDeg}>
          <div className="focus-readout">
            <div className="focus-label"><span>{phaseLabel[timer.phase]}{paused ? ' · Paused' : ''}</span></div>
            <div className="focus-clock" role="timer" aria-live="off" aria-label={`${formatClock(remaining)} remaining`}>{formatClock(remaining)}</div>
          </div>
          <div
            ref={dialRef}
            className={`itt-dial${dialEnabled ? '' : ' is-locked'}`}
            style={{ left: `${(DIAL.x / 1254) * 100}%`, top: `${(DIAL.y / 1254) * 100}%` }}
            role="slider"
            tabIndex={0}
            aria-label="Focus length"
            aria-valuemin={5}
            aria-valuemax={180}
            aria-valuenow={minutes}
            aria-valuetext={`${minutes} minutes`}
            aria-disabled={!dialEnabled}
            title={dialEnabled ? 'Turn to set the focus length' : state.settings.demoDuration ? 'Demo length is on (Settings)' : 'Set the length before you start'}
            onPointerDown={onDialDown}
            onPointerMove={onDialMove}
            onPointerUp={onDialUp}
            onPointerCancel={onDialUp}
            onKeyDown={onDialKey}
            onWheel={onDialWheel}
          />
          <div className="focus-controls">
            <button type="button" className="ctl" onClick={onSkip} disabled={timer.status === 'idle' && isFocus} aria-label={isFocus ? 'Skip to break' : 'Skip break'} title={isFocus ? 'Skip to break (no record)' : 'Skip break'}>
              <SkipForward aria-hidden="true" fill="currentColor" strokeWidth={1.5} />
            </button>
            <button type="button" className="ctl ctl-main" data-sfx="none" onClick={onPrimary} aria-label={running ? 'Pause' : paused ? 'Resume' : 'Start'} title={running ? 'Pause (Space)' : 'Start (Space)'}>
              {running ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} className="play-nudge" />}
            </button>
            <button type="button" className="ctl" onClick={onStop} disabled={timer.status === 'idle'} aria-label="Stop session" title="Stop session">
              <Square aria-hidden="true" fill="currentColor" strokeWidth={0} />
            </button>
          </div>
        </IllustratedTurntable>
        {(running || paused) && (
          <div className="focus-tools">
            <button type="button" className="focus-tool" onClick={study.openCompact} disabled={compactShowing} aria-label="Use study resources" title="Use study resources">
              <PictureInPicture2 aria-hidden="true" strokeWidth={1.7} />
            </button>
            {study.offerFullscreen && (
              <span className="focus-tool-pill">
                <button type="button" className="focus-tool-text" onClick={study.requestFullscreenAgain}>
                  <Maximize aria-hidden="true" strokeWidth={1.8} />Enter full screen
                </button>
                <button type="button" className="focus-tool-x" onClick={study.dismissFullscreenOffer} aria-label="Stay in the window">
                  <X aria-hidden="true" strokeWidth={1.8} />
                </button>
              </span>
            )}
            {study.pausedWhileAway && paused && (
              <span className="focus-tool-pill focus-tool-note" role="status">Paused while you were away</span>
            )}
          </div>
        )}
      </div>

      {ceremony?.showReward && ceremony.record && (
        <RecordReward record={ceremony.record} milestone={ceremony.milestone} reduceMotion={reduce} onDone={endCeremony} />
      )}
      <aside className="focus-side" aria-label="Session details" data-music-clip>
        <OnlinePill />
        <RoomFocusCard />
        <section className="focus-card">
          <div className="focus-card-title">
            <Target aria-hidden="true" strokeWidth={1.7} />
            <h2>Goal</h2>
            {!editingGoal && (
              <button type="button" className="icon-btn tiny" aria-label="Edit goal" onClick={() => { setGoalDraft(state.focusGoal); setEditingGoal(true); }}>
                <Pencil size="0.85rem" />
              </button>
            )}
          </div>
          {editingGoal ? (
            <form className="goal-form" onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'plan/goal', goal: goalDraft.trim() || state.focusGoal }); setEditingGoal(false); }}>
              <label className="sr-only" htmlFor="goal-input">Session goal</label>
              <input id="goal-input" autoFocus value={goalDraft} onChange={(e) => setGoalDraft(e.target.value)} onBlur={(e) => { dispatch({ type: 'plan/goal', goal: e.target.value.trim() || state.focusGoal }); setEditingGoal(false); }} />
            </form>
          ) : <p className="focus-goal">{state.focusGoal}</p>}
        </section>
        <section className="focus-card">
          <div className="focus-card-title">
            <ClipboardList aria-hidden="true" strokeWidth={1.7} />
            <h2>Session Plan</h2>
          </div>
          <ul className="session-plan">
            {state.sessionPlan.map((p) => (
              <li key={p.id}><CheckBox checked={p.done} onChange={() => dispatch({ type: 'plan/toggle', id: p.id })} label={p.label} /></li>
            ))}
          </ul>
        </section>
        <FocusSoundCard />
        {banner && (
          <div className="focus-banner" role="status">
            <span>{banner}</span>
            <button type="button" className="link-quiet" onClick={() => dispatch({ type: 'timer/dismiss' })}>Dismiss</button>
          </div>
        )}
        {/* The quote takes whatever room the cards leave, shrinking or stepping aside when there is little. */}
        <div className="focus-quote-room">
          <RotatingQuote
            moods={moodsFor(timer.phase, timer.status, outcome === 'completed')}
            moodKey={`${timer.phase}:${timer.status}:${outcome ?? ''}`}
            rotateMs={running ? 180_000 : 75_000}
          />
        </div>
        <p className="focus-meta">
          {state.records.length} records collected · <Link to="/settings" className="link-quiet">{state.settings.demoDuration ? 'Demo: 10 s' : `${state.settings.focusMinutes} min focus`}</Link>
        </p>
      </aside>

      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      <Modal
        open={confirmStop}
        title="Stop this session?"
        onClose={() => setConfirmStop(false)}
        footer={<>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmStop(false)}>Keep studying</button>
          <button type="button" className="btn btn-primary" onClick={() => { dispatch({ type: 'timer/stop' }); setConfirmStop(false); }}>Stop session</button>
        </>}
      >
        <p>You have {formatClock(remaining)} left. Stopping now won’t earn a record or count toward your weekly goal.</p>
      </Modal>
    </div>
  );
}
