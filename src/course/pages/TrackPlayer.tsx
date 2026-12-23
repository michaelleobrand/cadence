// One track, played beat by beat. The same seven beats every time, one action per
// screen, and a press onto the record at the end.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Disc3, NotebookPen, Sparkles, Zap } from 'lucide-react';
import { RECORD_CONTENT, TRACK_CONTENT } from '../content/records';
import { isTrackId, recordOfTrack, recordPath, trackPath } from '../content/ids';
import { useCourseState } from '../state/CourseProvider';
import { trackState } from '../state/standing';
import { nextReview } from '../learning/learner';
import { sayDay } from '../learning/explain';
import { BeatBar, RecordDisc } from '../components/RecordDisc';
import { Rich } from '../components/MathView';
import { WarmupBeat, PractiseBeat } from '../beats/PractiseBeat';
import { ExploreBeat } from '../beats/ExploreBeat';
import { GradientExploreBeat } from '../beats/GradientExploreBeat';
import { LearnBeat } from '../beats/LearnBeat';
import { RivalBeat } from '../beats/RivalBeat';
import { TeachBeat } from '../beats/TeachBeat';
import { ExamBeat } from '../beats/ExamBeat';
import { aiStatusText, useAi } from '../ai/client';
import { useAppState, useDispatch } from '../../state/store';
import { Toggle } from '../../components/ui';
import { playSfx } from '../../audio/sfx';
import { NotFound } from '../../pages/NotFound';

export function AiPill() {
  const { status } = useAi();
  return (
    <span className={`ai-pill ${status.live ? 'is-live' : ''}`} title={status.live ? 'Signed in, with live Claude replies from the Coach, Rival, Classmate and Examiner.' : 'Every part still works, with feedback written in advance for each known slip.'}>
      <Sparkles aria-hidden="true" /> {aiStatusText(status)}
    </span>
  );
}

export function TrackPlayer() {
  const { trackId, recordId } = useParams();
  const track = isTrackId(trackId) && recordOfTrack(trackId) === recordId ? TRACK_CONTENT[trackId] : null;
  const record = track ? RECORD_CONTENT[track.record] : null;
  const RECORD_PATH = track ? recordPath(track.record) : '/courses/methods';
  const [params, setParams] = useSearchParams();
  const prove = params.get('prove') === '1';
  const navigate = useNavigate();
  const { state, learner, dispatch, now } = useCourseState();
  const app = useAppState();
  const appDispatch = useDispatch();
  const prog = track ? state.lessons[track.id] : null;
  // 0 = intro, 1–7 = beats, 8 = pressed.
  const [beat, setBeat] = useState<number>(() => (prove ? 7 : prog && prog.beat >= 1 && prog.beat <= 7 ? prog.beat : 0));
  // Each new beat starts at the top of the page. (Opening the page is handled by the app shell.)
  const shown = useRef(beat);
  useEffect(() => {
    if (shown.current === beat) return;
    shown.current = beat;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [beat]);

  if (!track || !prog || !record) return <NotFound />;
  const TRACKS = record.tracks;

  // Moving between beats saves the place, except while proving it (a Prove it attempt
  // should not move a student's place in the track).
  const go = (n: number, save = !prove) => {
    setBeat(n);
    if (save && n >= 1 && n <= 7) dispatch({ type: 'beat', track: track.id, beat: n, now: now() });
  };

  const start = () => {
    if (state.settings.withFocus && (app.timer.status === 'idle' || app.timer.status === 'finished') && app.timer.phase === 'focus') {
      appDispatch({ type: 'timer/start', now: Date.now() });
    }
    playSfx('start');
    go(1);
  };

  const next = TRACKS.find((t) => t.number === track.number + 1) ?? null;
  const discTracks = TRACKS.map((t) => ({ title: t.title, state: trackState(state, learner, t.id, now()), progress: Math.max(0, state.lessons[t.id].beat - 1) / 7 }));

  let body;
  if (beat === 0) {
    const st = trackState(state, learner, track.id, now());
    body = (
      <section className="beat-panel track-intro">
        <div className="intro-grid">
          <div>
            <p className="eyebrow">Track A{track.number} · about {track.minutes} minutes</p>
            <h1 className="page-title sm">{track.title}</h1>
            <Rich as="p" className="intro-idea" text={`The idea: ${track.idea}.`} />
            <dl className="intro-facts">
              <div><dt>You will be able to</dt><dd>{track.canDo}</dd></div>
              <div><dt>Exam traps it targets</dt><dd>{track.traps}</dd></div>
              <div><dt>In your textbook</dt><dd>Cambridge {track.cambridge} · Jacaranda {track.jacaranda}</dd></div>
            </dl>
            <div className="intro-actions">
              <button type="button" className="btn btn-primary btn-wide" data-sfx="none" onClick={start}><Disc3 aria-hidden="true" /> {st === 'playing' ? 'Pick up where you left off' : st === 'new' ? 'Drop the needle' : 'Play it again'}</button>
              {st !== 'pressed' && st !== 'gold' && <button type="button" className="btn btn-outline" onClick={() => { setParams({ prove: '1' }); setBeat(7); }}><Zap aria-hidden="true" /> Prove it</button>}
            </div>
            <p className="fine">Prove it skips straight to a few exam questions. Show that you can do them and the track is pressed; if not, it opens from the start, with no penalty.</p>
            <div className="intro-focus">
              <Toggle checked={state.settings.withFocus} onChange={(on) => dispatch({ type: 'withFocus', on, now: now() })} label="Start the record player too" />
              <p><strong>Start the record player too</strong><span className="fine">A focus session starts with the track. One track fits one session.</span></p>
            </div>
          </div>
          <RecordDisc title={record.title} tracks={discTracks} />
        </div>
      </section>
    );
  } else if (beat === 8) {
    const fresh = state.lessons[track.id];
    const back = nextReview(learner, track.id);
    body = (
      <section className="beat-panel pressed">
        <div className="intro-grid">
          <div>
            <p className="eyebrow">{fresh.provedIt ? 'Proved it' : 'Pressed'}</p>
            <h1 className="page-title sm">{track.title} is on the record</h1>
            <dl className="intro-facts">
              <div><dt>What you can now do</dt><dd>{track.canDo}</dd></div>
              {fresh.exam && <div><dt>{fresh.provedIt ? 'Proved with' : 'Exam check'}</dt><dd>{fresh.exam.got} out of {fresh.exam.of}, with the AI off</dd></div>}
              {back && <div><dt>It comes back</dt><dd>for a short replay {sayDay(back, now())}. Each time you hold on to it, the gap grows. Hold up after a week or more and the track turns gold.</dd></div>}
            </dl>
            {fresh.note && (
              <div className="liner-preview">
                <p className="hint-tag"><NotebookPen aria-hidden="true" /> Saved to your liner notes</p>
                <blockquote>{fresh.note}</blockquote>
              </div>
            )}
            <div className="intro-actions">
              {next ? <button type="button" className="btn btn-primary" onClick={() => { navigate(trackPath(next.id)); setBeat(0); }}>Next: {next.title}</button> : <button type="button" className="btn btn-primary" onClick={() => navigate(`${RECORD_PATH}/checkpoint`)}>Take the Checkpoint</button>}
              <Link className="btn btn-outline" to={RECORD_PATH}>Back to the record</Link>
            </div>
          </div>
          <RecordDisc title={record.title} tracks={discTracks} />
        </div>
      </section>
    );
  } else if (beat === 1) body = <WarmupBeat track={track.id} templates={track.warmups} onNext={() => go(2)} />;
  else if (beat === 2) body = 'kind' in track.explore ? <GradientExploreBeat key={track.id} spec={track.explore} onNext={() => go(3)} /> : <ExploreBeat key={track.id} spec={track.explore} onNext={() => go(3)} />;
  else if (beat === 3) body = <LearnBeat track={track} onNext={() => go(4)} />;
  else if (beat === 4) body = <PractiseBeat key={track.id} track={track} onNext={() => go(5)} />;
  else if (beat === 5) body = <RivalBeat key={track.id} track={track} onNext={() => go(6)} />;
  else if (beat === 6) body = <TeachBeat key={track.id} track={track} onNext={() => go(7)} />;
  else {
    body = (
      <ExamBeat
        key={`${track.id}-${prove}`}
        track={track}
        prove={prove}
        onPassed={() => { playSfx('allDone'); if (prove) setParams({}); setBeat(8); }}
        onRetryTrack={() => { setParams({}); go(prog.beat >= 1 && prog.beat <= 7 ? prog.beat : 1, true); }}
        onBackToPractice={() => go(4)}
        onLeave={() => navigate(RECORD_PATH)}
      />
    );
  }

  return (
    <div className="page course-page track-player">
      <header className="course-head">
        <Link className="back-link" to={RECORD_PATH}><ArrowLeft aria-hidden="true" /> {record.title}</Link>
        {beat >= 1 && beat <= 7 && <p className="course-head-title">A{track.number} · {track.title}</p>}
        <AiPill />
      </header>
      {beat >= 1 && beat <= 7 && <BeatBar beat={beat} proving={prove} />}
      {body}
    </div>
  );
}
