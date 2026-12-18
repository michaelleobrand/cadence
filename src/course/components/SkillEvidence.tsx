// "What Cadence thinks you know": each skill in study-design words, the evidence behind
// Cadence's view of it, and a way to contest it.
import { Link } from 'react-router-dom';
import { KIND_WORDS, SLIPS } from '../content/slips';
import { SKILL_BY_ID } from '../content/curriculum';
import { isTrackId, trackPath } from '../content/ids';
import type { RecordId, TrackContent } from '../content/types';
import { useCourseState } from '../state/CourseProvider';
import { type SkillLevel, skillEvidence } from '../state/progress';
import { CLEARS_NEEDED, openSlips, recognitionCheck, refreshers } from '../state/diagnosis';

const LEVEL: Record<SkillLevel, string> = {
  'not-seen': 'No evidence yet',
  learning: 'Learning',
  secure: 'Secure',
  gold: 'Held up after a week',
};

export function SkillEvidence({ tracks, record }: { tracks: TrackContent[]; record: RecordId }) {
  const { state } = useCourseState();
  const open = openSlips(state, { record });
  const openIds = new Set(open.map((o) => o.slip));
  return (
    <>
    <WorkOn record={record} tracks={tracks} />
    <ul className="skills">
      {tracks.map((t) => {
        const ev = skillEvidence(state, t.id);
        const recog = recognitionCheck(state, t.id);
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
              <p className="fine">Slips: {ev.slips.map((s) => `${SLIPS[s.slip].name.toLowerCase()} (${!openIds.has(s.slip) ? 'fixed since' : `seen ${s.seen}×`})`).join('; ')}.</p>
            )}
            {recog.gap && <p className="fine">You pick the right answer from options ({recog.choice.right} of {recog.choice.total}) more reliably than you write it ({recog.written.right} of {recog.written.total}). Writing answers is the stronger evidence, so practice leans that way.</p>}
            {(ev.level === 'not-seen' || ev.level === 'learning') && <p className="fine">Think you know it already? <Link className="skill-prove" to={`${trackPath(t.id)}?prove=1`}>Prove it</Link></p>}
          </li>
        );
      })}
    </ul>
    </>
  );
}

/** The short list of what to do next, from open slips: rethink, tighten, or refresh. */
export function WorkOn({ record, tracks }: { record: RecordId; tracks: TrackContent[] }) {
  const { state } = useCourseState();
  const open = openSlips(state, { record });
  if (!open.length) return null;
  const refresh = refreshers(open);
  const titleOf = (id: string) => tracks.find((t) => t.id === id)?.title ?? id;
  return (
    <div className="work-on">
      <h3 className="work-on-title">What to work on</h3>
      <ul className="work-on-list">
        {open.slice(0, 4).map((o) => (
          <li key={o.slip}>
            <span className={`slip-cause-kind is-${o.kind}`}>{KIND_WORDS[o.kind]}</span>{' '}
            <strong>{SLIPS[o.slip].name}</strong> in <Link to={trackPath(o.track)}>{titleOf(o.track)}</Link>
            <span className="fine"> · seen {o.seen}×, {o.cleared} of {CLEARS_NEEDED} clean answers since</span>
          </li>
        ))}
      </ul>
      {refresh.map((r) => {
        const skill = SKILL_BY_ID[r.skill];
        if (!skill) return null;
        return (
          <p key={r.skill} className="fine">
            Refresh <strong>{skill.title}</strong>{skill.track && isTrackId(skill.track) ? <> (<Link to={trackPath(skill.track)}>play it</Link>)</> : skill.unit === '1/2' ? ', from Units 1 and 2' : ''}. It is behind {r.slips.length === 1 ? 'this slip' : 'these slips'}: {r.slips.map((id) => SLIPS[id].name.toLowerCase()).join('; ')}.
          </p>
        );
      })}
      <p className="fine">Practice picks questions that can catch these. Each one closes after {CLEARS_NEEDED} clean answers to questions that could have caught it.</p>
    </div>
  );
}
