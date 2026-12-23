// The whole course on three shelves: 13 records mapped to both textbooks, so a student
// can say "we're on Chapter 3" and land in the right place.
import { Link } from 'react-router-dom';
import { ArrowLeft, Disc3, Lock } from 'lucide-react';
import { COURSE_TITLE, PARTS, RECORDS, TEXTBOOKS, TOTAL_TRACKS } from '../content/courseMap';
import { ALL_TRACKS, RECORD_CONTENT } from '../content/records';
import { isRecordId, recordOfTrack, recordPath, trackPath } from '../content/ids';
import { useCourseState } from '../state/CourseProvider';
import { dueReplay, isPressed, trackState } from '../state/standing';
import { RecordDisc } from '../components/RecordDisc';
import { StudyPlan } from '../components/StudyPlan';
import { SaveNotice } from '../components/SaveNotice';
import { AiPill } from './TrackPlayer';

export function CourseMap() {
  const { state, learner, now } = useCourseState();
  const t = now();
  const pressed = ALL_TRACKS.filter((tr) => isPressed(trackState(state, learner, tr.id, t))).length;
  const due = dueReplay(state, learner, t).length;
  // The record in play: the one with the most recent work, or the first playable one.
  const playingAll = ALL_TRACKS.filter((tr) => trackState(state, learner, tr.id, t) === 'playing').sort((a, b) => state.lessons[b.id].at - state.lessons[a.id].at);
  const last = state.events.at(-1);
  const current = RECORD_CONTENT[playingAll[0]?.record ?? (last ? recordOfTrack(last.track) : 'transformations')];
  const playing = playingAll.find((tr) => tr.record === current.id);
  const nextUp = playing ?? current.tracks.find((tr) => !state.lessons[tr.id].done);
  const recordDone = !nextUp;
  const discTracks = current.tracks.map((tr) => ({ title: tr.title, state: trackState(state, learner, tr.id, t), progress: Math.max(0, state.lessons[tr.id].beat - 1) / 7 }));

  return (
    <div className="page course-page course-map">
      <header className="course-head">
        <Link className="back-link" to="/courses"><ArrowLeft aria-hidden="true" /> Courses</Link>
        <AiPill />
      </header>
      <div className="map-hero">
        <div>
          <p className="eyebrow">VCE</p>
          <h1 className="page-title">{COURSE_TITLE}</h1>
          <p className="record-sub">3 parts · 13 records · {TOTAL_TRACKS} tracks. Every record maps to {TEXTBOOKS.cambridge} and {TEXTBOOKS.jacaranda}, so you can follow your class.</p>
          <p className="record-stats"><strong>{pressed} of {TOTAL_TRACKS}</strong> tracks pressed{due ? ` · ${due} replay${due > 1 ? 's' : ''} due` : ''}</p>
        </div>
        <div className="now-playing">
          <RecordDisc title={current.title} tracks={discTracks} size="sm" spinning={!!playing} />
          <div>
            <p className="eyebrow">{playing ? 'Now playing' : recordDone ? 'Record complete' : 'Up next'} · {current.title}</p>
            <p className="now-title">{nextUp ? `A${nextUp.number} · ${nextUp.title}` : current.title}</p>
            <Link className="btn btn-primary btn-sm" to={nextUp ? trackPath(nextUp.id) : recordPath(current.id)}><Disc3 aria-hidden="true" /> {playing ? 'Continue' : nextUp ? 'Play' : 'Open the record'}</Link>
          </div>
        </div>
      </div>

      <SaveNotice />
      <StudyPlan />

      {([1, 2, 3] as const).map((part) => (
        <section key={part} className="shelf" aria-labelledby={`part-${part}`}>
          <h2 className="shelf-title" id={`part-${part}`}><span>Part {part}</span> {PARTS[part]}</h2>
          <ul className="sleeves">
            {RECORDS.filter((r) => r.part === part).map((r) => (
              <li key={r.id} className={`sleeve ${r.playable ? 'is-playable' : 'is-planned'}`}>
                <div className="sleeve-top">
                  <span className="sleeve-number">{r.number}</span>
                  <h3 className="sleeve-title">{r.title}</h3>
                </div>
                <p className="fine">{r.tracks.length} tracks · Cambridge {r.cambridge} · Jacaranda {r.jacaranda}</p>
                {r.playable ? (
                  <Link className="btn btn-primary btn-sm" aria-label={`Open the record: ${r.title}`} to={isRecordId(r.id) ? recordPath(r.id) : '/courses/methods'}>Open the record</Link>
                ) : (
                  <details className="sleeve-details">
                    <summary><Lock aria-hidden="true" /> Planned tracks</summary>
                    <ol>{r.tracks.map((tr) => <li key={tr}>{tr}</li>)}</ol>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="fine map-foot">Transformations and Differentiation are playable in this demo. The other eleven records show their planned tracks. All questions are original; textbooks are referenced by chapter only.</p>
    </div>
  );
}
