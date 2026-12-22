// A few questions on one skill: a track that has been worked through but is not secure
// yet, or an earlier skill that later work has shown to be shaky.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TRACK_CONTENT } from '../content/records';
import { COURSE_PATH, isTrackId, recordOfTrack, recordPath, trackPath } from '../content/ids';
import { itemsAbout } from '../learning/items';
import { judge, nextReview, standing } from '../learning/learner';
import { STANDING_WORDS, sayDay, whatIsMissing } from '../learning/explain';
import { skillTitle } from '../learning/skills';
import { NotFound } from '../../pages/NotFound';
import { PracticeRun, type RunResult } from '../components/PracticeRun';
import { useCourseState } from '../state/CourseProvider';
import { AiPill } from './TrackPlayer';

export function SkillPractice() {
  const { skillId = '' } = useParams();
  const [params] = useSearchParams();
  const { learner, now } = useCourseState();
  const [end, setEnd] = useState<RunResult | null>(null);
  const [round, setRound] = useState(0);
  const items = itemsAbout(skillId);
  if (!items.length) return <NotFound />;
  const track = isTrackId(skillId) ? skillId : null;
  const asked = params.get('for') ?? undefined;
  const lesson = track ?? (isTrackId(asked) ? asked : items[0].home);
  const title = track ? TRACK_CONTENT[track].title : skillTitle(skillId);
  const backTo = track ? recordPath(recordOfTrack(track)) : COURSE_PATH;
  const is = standing(learner, skillId);
  const missing = whatIsMissing(judge(learner, skillId));
  const back = nextReview(learner, skillId);
  return (
    <div className="page course-page set-page">
      <header className="course-head">
        <Link className="back-link" to={backTo}><ArrowLeft aria-hidden="true" /> {track ? 'Back to the record' : 'Mathematical Methods'}</Link>
        <AiPill />
      </header>
      <section className="beat-panel">
        <h1 className="page-title sm">{end ? 'Done for now' : title}</h1>
        {!end ? (
          <PracticeRun key={round} skill={skillId} lesson={lesson} again onDone={setEnd} />
        ) : (
          <>
            <p className="practice-summary"><strong>{end.right} of {end.total}</strong> right first time, without help.</p>
            <p>{title}: <strong>{STANDING_WORDS[is].toLowerCase()}</strong>.{is === 'learning' && missing.length ? ` What would settle it: ${missing.join('; ')}.` : ''}{back ? ` It comes back ${sayDay(back, now())}.` : ''}</p>
            <div className="beat-actions">
              <button type="button" className="btn btn-outline" onClick={() => { setEnd(null); setRound((r) => r + 1); }}>A few more</button>
              {!track && isTrackId(asked) ? <Link className="btn btn-primary" to={trackPath(asked)}>On to {TRACK_CONTENT[asked].title}</Link> : <Link className="btn btn-primary" to={backTo}>Back to the course</Link>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
