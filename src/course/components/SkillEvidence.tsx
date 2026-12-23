// "What Cadence thinks you know": each skill in study-design words, the evidence behind
// Cadence's view of it, what is missing, and a way to contest it.
import { Link } from 'react-router-dom';
import { KIND_WORDS, slipKind } from '../content/slips';
import { COURSE_PATH, isTrackId, trackPath } from '../content/ids';
import type { TrackContent } from '../content/types';
import { type Finding, focusList } from '../learning/diagnose';
import { STANDING_WORDS, howSure, sayDay, sayFinding, whatIsMissing } from '../learning/explain';
import { itemById } from '../learning/items';
import { isRight, isUnaided } from '../learning/events';
import { judge, nextReview, standing } from '../learning/learner';
import { skillTitle } from '../learning/skills';
import { useCourseState } from '../state/CourseProvider';

export const practicePath = (skill: string, forTrack?: string) => `${COURSE_PATH}/practise/${skill}${forTrack ? `?for=${forTrack}` : ''}`;

export function SkillEvidence({ tracks }: { tracks: TrackContent[] }) {
  const { state, learner, now } = useCourseState();
  return (
    <>
      <WorkOn tracks={tracks} />
      <ul className="skills">
        {tracks.map((t) => {
          const is = standing(learner, t.id);
          const mine = state.events.filter((e) => itemById(e.item)?.target === t.id);
          const alone = mine.filter((e) => isRight(e) && isUnaided(e)).length;
          const exam = state.lessons[t.id].exam;
          const j = judge(learner, t.id);
          const missing = whatIsMissing(j);
          const back = nextReview(learner, t.id);
          return (
            <li key={t.id} className={`skill is-${is}`}>
              <div className="skill-head">
                <span className={`skill-level is-${is}`}>{STANDING_WORDS[is]}</span>
                <span className="skill-name">{t.skill}</span>
              </div>
              <p className="fine">
                {mine.length ? `Evidence: ${alone} of ${mine.length} ${mine.length === 1 ? 'question' : 'questions'} right first time without help${exam ? `; last exam check ${exam.got}/${exam.of}` : ''}. ${howSure(j.sure)}.` : 'Nothing yet. Play the track, or prove it.'}
              </p>
              {is === 'learning' && missing.length > 0 && <p className="fine">Still needed: {missing.join('; ')}.</p>}
              {(is === 'secure' || is === 'gold') && back && <p className="fine">Next replay {sayDay(back, now())}.</p>}
              {(is === 'not-seen' || is === 'learning') && <p className="fine">Think you know it already? <Link className="skill-prove" to={`${trackPath(t.id)}?prove=1`}>Prove it</Link></p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const label = (f: Finding): { kind: string; text: string } => {
  switch (f.kind) {
    case 'habit': case 'watch': { const kind = slipKind(f.slip); return { kind, text: KIND_WORDS[kind] }; }
    case 'prerequisite': return { kind: 'prerequisite', text: KIND_WORDS.prerequisite };
    case 'recognition': return { kind: 'procedural', text: 'Write it, not just spot it' };
    case 'careless': return { kind: 'notation', text: 'Check your answers' };
  }
};

/** The short list of what to do next, most useful first, each with its evidence and what helps. */
export function WorkOn({ tracks }: { tracks: TrackContent[] }) {
  const { learner, now } = useCourseState();
  const findings = focusList(learner, tracks.map((t) => t.id), now()).slice(0, 4);
  if (!findings.length) return null;
  return (
    <div className="work-on">
      <h3 className="work-on-title">What to work on</h3>
      <ul className="work-on-list">
        {findings.map((f) => {
          const l = label(f);
          const s = sayFinding(f);
          const behind = f.kind === 'prerequisite' ? f.behind : undefined;
          return (
            <li key={`${f.kind}-${'slip' in f ? f.slip : f.skill}`}>
              <span className={`slip-cause-kind is-${l.kind}`}>{l.text}</span>{' '}
              <strong>{s.title}</strong>
              <p className="fine">{s.evidence} {s.help}</p>
              {f.kind !== 'careless' && <Link to={practicePath(f.skill, behind)}>{isTrackId(f.skill) ? 'Practise' : 'Refresh'} {skillTitle(f.skill).toLowerCase()}</Link>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
