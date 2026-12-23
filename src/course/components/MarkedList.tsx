// Marked answers after a test: the mark, what was written, the answer, and why any mark
// was lost, all decided by the marking engine.
import { Check, X as XIcon } from 'lucide-react';
import type { Question } from '../content/types';
import { SLIPS } from '../content/slips';
import { TRACK_CONTENT } from '../content/records';
import { isTrackId } from '../content/ids';
import { skillTitle } from '../learning/skills';
import { markAnswer } from '../engine/check';
import { Rich } from './MathView';
import { answerText } from '../content/text';
import type { QuestionResult } from './QuestionCard';

const words = (q: Question) => q.answer.kind === 'choice' || q.answer.kind === 'steps';
export const topicOf = (q: Question) => { const s = q.meta?.skill ?? q.track; return isTrackId(s) ? TRACK_CONTENT[s].title : skillTitle(s); };

export function MarkedList({ answers, topics }: { answers: { q: Question; r: QuestionResult }[]; /** Head each answer with its topic, for mixed sets. */ topics?: boolean }) {
  return (
    <ol className="marked-list">
      {answers.map(({ q, r }, i) => {
        const m = markAnswer(q, r.verdict, r.working);
        const slip = !r.verdict.ok && r.verdict.kind === 'slip' ? r.verdict.slip : null;
        const kept = m.got > 0 && m.got < m.of;
        return (
          <li key={`${i}-${q.id}`} className={`marked ${m.got === m.of ? 'is-full' : m.got > 0 ? 'is-part' : 'is-zero'}`}>
            <p className="marked-head">{m.got === m.of ? <Check aria-hidden="true" /> : <XIcon aria-hidden="true" />} {topics ? topicOf(q) : `Question ${i + 1}`}: {m.got} of {m.of} {m.of === 1 ? 'mark' : 'marks'}</p>
            <Rich as="p" className="marked-q" text={q.prompt} />
            <p><span className="hint-tag">You wrote</span> <Rich text={words(q) ? r.studentText : `$${r.studentText}$`} /></p>
            <p><span className="hint-tag">Answer</span> <Rich text={words(q) ? answerText(q) : `$${answerText(q)}$`} /></p>
            {m.got < m.of && (
              <div className="examiner-note">
                <p className="part-who">Examiner</p>
                <p>
                  {slip ? <><strong>{SLIPS[slip].name}.</strong> {SLIPS[slip].examiner}</> : 'The answer does not match.'}
                  {kept ? (slip ? ' The method mark stands, because everything else was right.' : ' The method mark stands, because your working shows a correct step.') : m.of > 1 ? ' Both marks go. A correct line of working would have kept one.' : ''}
                </p>
                <details className="examiner-solution">
                  <summary>Worked solution</summary>
                  <table className="step-table"><tbody>{q.solution.map((s, j) => <tr key={j}><td><Rich text={s.step} /></td><td><Rich text={s.why} /></td></tr>)}</tbody></table>
                </details>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
