// "What Cadence thinks you know": each skill in study-design words, the evidence behind
// Cadence's view of it, and a way to contest it.
import { Link } from 'react-router-dom';
import { SLIPS } from '../content/slips';
import { trackPath } from '../content/ids';
import type { TrackContent } from '../content/types';
import { useCourseState } from '../state/CourseProvider';
import { type SkillLevel, skillEvidence } from '../state/progress';

const LEVEL: Record<SkillLevel, string> = {
  'not-seen': 'No evidence yet',
  learning: 'Learning',
  secure: 'Secure',
  gold: 'Held up after a week',
};

export function SkillEvidence({ tracks }: { tracks: TrackContent[] }) {
  const { state } = useCourseState();
  return (
    <ul className="skills">
      {tracks.map((t) => {
        const ev = skillEvidence(state, t.id);
        const bits: string[] = [];
        if (ev.exam) bits.push(`exam check ${ev.exam.got}/${ev.exam.of} with AI off`);
        if (ev.practice.total) bits.push(`${ev.practice.right} of ${ev.practice.total} practice and replay questions right`);
        return (
          <li key={t.id} className={`skill is-${ev.level}`}>
            <div className="skill-head">
              <span className={`skill-level is-${ev.level}`}>{LEVEL[ev.level]}</span>
              <span className="skill-name">{t.skill}</span>
            </div>
            <p className="fine">{bits.length ? `Evidence: ${bits.join('; ')}.` : 'Nothing yet. Play the track, or prove it.'}</p>
            {ev.slips.length > 0 && (
              <p className="fine">Slips: {ev.slips.map((s) => `${SLIPS[s.slip].name.toLowerCase()} (${s.fixed ? 'fixed since' : `seen ${s.seen}×`})`).join('; ')}.</p>
            )}
            {(ev.level === 'not-seen' || ev.level === 'learning') && <p className="fine">Think you know it already? <Link className="skill-prove" to={`${trackPath(t.id)}?prove=1`}>Prove it</Link></p>}
          </li>
        );
      })}
    </ul>
  );
}
