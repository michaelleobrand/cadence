// A record: its tracks and their states, the Soundcheck, the Checkpoint, replays due,
// liner notes and "What Cadence thinks you know".
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Disc3, NotebookPen, RotateCcw, Stethoscope, Trophy, Wind, Zap } from 'lucide-react';
import { RECORD_CONTENT } from '../content/records';
import { isRecordId, recordPath, trackPath } from '../content/ids';
import { NotFound } from '../../pages/NotFound';
import { useCourseState } from '../state/CourseProvider';
import { type TrackState, dueReplay, isPressed, trackState } from '../state/standing';
import { judge, nextReview } from '../learning/learner';
import { DAY, MASTERY } from '../learning/params';
import { listed, sayDay } from '../learning/explain';
import { SaveNotice } from '../components/SaveNotice';
import { RecordDisc } from '../components/RecordDisc';
import { Rich } from '../components/MathView';
import { SkillEvidence, practicePath } from '../components/SkillEvidence';
import { AiPill } from './TrackPlayer';
import { Card } from '../../components/ui';

const STATE_LABEL: Record<TrackState, string> = { new: 'Not started', playing: 'In progress', returning: 'Coming back', pressed: 'Pressed', dusty: 'Replay due', gold: 'Gold' };

export function RecordPage() {
  const { recordId } = useParams();
  const { state, learner, dispatch, now } = useCourseState();
  const navigate = useNavigate();
  const [confirmReset, setConfirmReset] = useState(false);
  if (!isRecordId(recordId)) return <NotFound />;
  const rec = RECORD_CONTENT[recordId];
  const TRACKS = rec.tracks;
  const RECORD_PATH = recordPath(rec.id);
  const total = TRACKS.length;
  const t = now();
  const states = TRACKS.map((tr) => trackState(state, learner, tr.id, t));
  const pressed = states.filter(isPressed).length;
  const gold = states.filter((s) => s === 'gold').length;
  const due = TRACKS.filter((_, i) => states[i] === 'dusty').map((tr) => tr.id);
  const allDue = dueReplay(state, learner, t);
  const sc = state.sets[rec.id]?.soundcheck;
  const cp = state.sets[rec.id]?.checkpoint;
  const notes = TRACKS.filter((tr) => state.lessons[tr.id].note).length;
  const provable = sc ? TRACKS.filter((tr) => !state.lessons[tr.id].done && judge(learner, tr.id).sure >= MASTERY.sure) : [];

  return (
    <div className="page course-page record-page">
      <header className="course-head">
        <Link className="back-link" to="/courses/methods"><ArrowLeft aria-hidden="true" /> Mathematical Methods</Link>
        <AiPill />
      </header>
      <SaveNotice />
      <div className="record-hero">
        <RecordDisc title={rec.title} tracks={TRACKS.map((tr, i) => ({ title: tr.title, state: states[i], progress: Math.max(0, state.lessons[tr.id].beat - 1) / 7 }))} />
        <div>
          <p className="eyebrow">Record {rec.number} · {rec.part}</p>
          <h1 className="page-title">{rec.title}</h1>
          <p className="record-sub">{rec.blurb} Cambridge {rec.cambridge} · Jacaranda {rec.jacaranda}.</p>
          <p className="record-stats"><strong>{pressed} of {total}</strong> tracks pressed{gold ? ` · ${gold} gold` : ''}{due.length ? ` · ${due.length} replay${due.length > 1 ? 's' : ''} due` : ''}{cp?.passed ? ' · Checkpoint passed' : ''}</p>
          {due.length > 0 && (
            <div className="replay-callout">
              <Wind aria-hidden="true" />
              <div>
                <p><strong>Dust is settling on {due.length === 1 ? 'a track' : `${due.length} tracks`}.</strong> A five-minute replay, AI off, brings {due.length === 1 ? 'it' : 'them'} back{due.some((id) => t - (learner.skills.get(id)?.at ?? t) >= MASTERY.goldDays * DAY) ? ', and can turn them gold' : ''}.{allDue.length > due.length ? ' Replays mix in what is due from your other records, and earlier skills, too.' : ''}</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/courses/methods/replay')}>Play the replay</button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="record-grid">
        <div className="record-main">
          <Card className="soundcheck-card">
            <h2 className="card-heading"><Stethoscope aria-hidden="true" /> Soundcheck</h2>
            {sc ? (
              <p>You scored {sc.got} of {sc.of}. {provable.length ? `You look ready to prove ${listed(provable.map((tr) => tr.title))}.` : 'Play the tracks in order. Practice starts at the right level for you.'}</p>
            ) : (
              <p>Four to ten quick questions, AI off, no penalty. It shows which tracks you could skip with Prove it, and which slips to watch for.</p>
            )}
            <Link className="btn btn-outline btn-sm" to={`${RECORD_PATH}/soundcheck`}>{sc ? 'Take it again' : 'Start the Soundcheck'}</Link>
          </Card>

          <ol className="track-list">
            {TRACKS.map((tr, i) => {
              const st = states[i];
              const p = state.lessons[tr.id];
              const back = st === 'returning' ? nextReview(learner, tr.id) : null;
              return (
                <li key={tr.id} className={`track-row is-${st}`}>
                  <span className={`track-badge is-${st}`} aria-hidden="true">A{tr.number}</span>
                  <div className="track-info">
                    <h3>{tr.title} <span className={`state-chip is-${st}`}>{STATE_LABEL[st]}</span></h3>
                    <Rich as="p" className="muted-strong" text={tr.idea} />
                    <p className="fine">About {tr.minutes} min · Cambridge {tr.cambridge} · Jacaranda {tr.jacaranda}{p.exam ? ` · exam check ${p.exam.got}/${p.exam.of}` : ''}</p>
                    {st === 'returning' && <p className="fine">Worked through, not secure yet. {back && back > t ? `Best left until ${sayDay(back, t).replace(/^on /, '')}, then a few questions.` : 'Ready for a few questions now.'}</p>}
                  </div>
                  <div className="track-actions">
                    {st === 'returning' && <Link className="btn btn-sm btn-primary" to={practicePath(tr.id)}>A few questions</Link>}
                    <Link className={`btn btn-sm ${st === 'new' || st === 'playing' ? 'btn-primary' : 'btn-outline'}`} to={trackPath(tr.id)}><Disc3 aria-hidden="true" /> {st === 'new' ? 'Play' : st === 'playing' ? 'Continue' : 'Play again'}</Link>
                    {(st === 'new' || st === 'playing') && <Link className="btn btn-ghost btn-sm" to={`${trackPath(tr.id)}?prove=1`}><Zap aria-hidden="true" /> Prove it</Link>}
                  </div>
                </li>
              );
            })}
          </ol>

          <Card className="checkpoint-card">
            <h2 className="card-heading"><Trophy aria-hidden="true" /> Checkpoint</h2>
            <p>Six exam-style questions in about {rec.checkpointMinutes} minutes, AI off. Pass with 75% to close the record.{cp ? ` Best so far: ${cp.best} of ${cp.of}${cp.passed ? ', passed' : ''}.` : ''}</p>
            <Link className={`btn btn-sm ${pressed === total && !cp?.passed ? 'btn-primary' : 'btn-outline'}`} to={`${RECORD_PATH}/checkpoint`}>{cp ? 'Take it again' : 'Take the Checkpoint'}</Link>
          </Card>
        </div>

        <aside className="record-side">
          <Card>
            <h2 className="card-heading"><NotebookPen aria-hidden="true" /> Liner notes</h2>
            <p>Your own explanations, the key rules and your personal slips with their fixes. Together they become your Exam 2 bound reference.</p>
            <p className="fine">{notes ? `${notes} of ${total} tracks have notes in your words.` : 'Notes appear as you play tracks.'}</p>
            <Link className="btn btn-outline btn-sm" to="/courses/methods/notes">Open liner notes</Link>
          </Card>
          <Card>
            <h2 className="card-heading">What Cadence thinks you know</h2>
            <SkillEvidence tracks={TRACKS} />
          </Card>
          <Card className="demo-tools">
            <h2 className="card-heading"><CalendarClock aria-hidden="true" /> Demo tools</h2>
            <p className="fine">For reviewing the demo: move the course clock forward to see dust, replays and gold, or start again. Progress is saved on this device only.</p>
            {state.settings.offsetDays > 0 && <p className="fine">Course clock: {state.settings.offsetDays} days ahead.</p>}
            <div className="demo-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => dispatch({ type: 'jump', days: 7, now: t })}>Jump ahead a week</button>
              {!confirmReset ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)}><RotateCcw aria-hidden="true" /> Reset progress</button>
              ) : (
                <button type="button" className="btn btn-ghost btn-sm is-danger" onClick={() => { dispatch({ type: 'reset' }); setConfirmReset(false); }}>Tap again to reset</button>
              )}
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
