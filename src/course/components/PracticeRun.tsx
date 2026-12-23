// A run of practice questions on one skill, chosen one at a time by the learning engine.
// Used inside a lesson (Practise), when a lesson comes back, and to refresh an earlier skill.
import { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { TrackId } from '../content/types';
import type { SkillCode } from '../learning/skills';
import { whyThis } from '../learning/explain';
import { type Pick, chooseReview, choosePractice, practiceEnough, seedFor } from '../learning/select';
import { PRACTICE } from '../learning/params';
import { judge } from '../learning/learner';
import { useCourseState } from '../state/CourseProvider';
import { useRecordAnswer } from '../state/record';
import { QuestionCard, type FirstAnswer, type QuestionResult } from './QuestionCard';

export interface RunResult { right: number; total: number; from: number; to: number }

export function PracticeRun({ skill, lesson, again, firstPick, onDone, onLeave, leaveLabel }: {
  skill: SkillCode;
  /** The lesson this practice belongs to. */
  lesson: TrackId;
  /** Coming back to something already worked through: shorter. */
  again: boolean;
  /** The opening question, if the lesson has a set one. */
  firstPick?: () => Pick;
  onDone: (r: RunResult) => void;
  /** Shown once there has been enough practice to move on early. */
  onLeave?: () => void;
  leaveLabel?: string;
}) {
  const { learner, now } = useCourseState();
  const record = useRecordAnswer();
  const own = skill === lesson;
  const choose = (): Pick => (own ? choosePractice(learner, lesson, now()) : chooseReview(learner, skill, now()));
  const [pick, setPick] = useState<Pick>(() => (firstPick ?? choose)());
  const [turn, setTurn] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  const [levels, setLevels] = useState<number[]>([pick.item.level]);
  /** Questions whose worked solution was opened. A fresh version comes back after another question. */
  const [owed, setOwed] = useState<Pick[]>([]);
  const q = useMemo(() => pick.item.make(pick.seed), [pick]);

  const onFirst = (f: FirstAnswer) => {
    const right = record(q, f, { seed: pick.seed, track: lesson, mode: own ? 'practice' : 'refresher' });
    setResults((r) => [...r, right]);
  };

  // The learner already includes the answer just given: it was recorded when it was made.
  const next = (r: QuestionResult) => {
    const done = results.length;
    const queue = r.usedSolution && !owed.some((o) => o.item.id === pick.item.id) ? [...owed, pick] : owed;
    const most = again ? PRACTICE.maxAgain : PRACTICE.max;
    const enough = own ? practiceEnough(learner, lesson, done, again) : done >= most || (done >= PRACTICE.minAgain && results.slice(-2).every(Boolean) && !judge(learner, skill).missing.includes('variety'));
    if (enough && (queue.length === 0 || done >= most)) { onDone({ right: results.filter(Boolean).length, total: done, from: levels[0], to: levels.at(-1)! }); return; }
    const due = queue.find((o) => o.item.id !== pick.item.id);
    setOwed(queue.filter((o) => o !== due));
    const chosen = due ? { ...due, seed: seedFor(learner, due.item) } : choose();
    setPick(chosen);
    setLevels((l) => [...l, chosen.item.level]);
    setTurn((t) => t + 1);
  };

  const done = results.length;
  const step = levels.length > 1 ? levels.at(-1)! - levels.at(-2)! : 0;
  const why = whyThis(pick.reason);
  const ready = !!onLeave && done >= PRACTICE.min;
  return (
    <>
      <p className="beat-sub muted">
        {done === 0
          ? q.given?.length ? 'The first one is half done for you. Each line you enter is checked.' : 'Each line you enter is checked, so you can show working one line at a time.'
          : `Question ${turn + 1}. ${again ? `${PRACTICE.minAgain} to ${PRACTICE.maxAgain}` : `${PRACTICE.min} to ${PRACTICE.max}`} questions, chosen from how you go.`}
        {step > 0 && <span className="trend is-up"><TrendingUp aria-hidden="true" /> Getting harder</span>}
        {step < 0 && <span className="trend is-down"><TrendingDown aria-hidden="true" /> Easing off</span>}
      </p>
      {why && <p className="fine practice-target">{why}</p>}
      <QuestionCard
        key={`${turn}-${q.id}`}
        q={q}
        mode="learn"
        coach={{ seed: pick.seed }}
        label={`Practice ${turn + 1}`}
        onFirst={onFirst}
        onDone={next}
        onRemix={() => { setPick({ ...pick, seed: seedFor(learner, pick.item) === pick.seed ? pick.seed + 1 : seedFor(learner, pick.item) }); setTurn((t) => t + 1); }}
      />
      {ready && <div className="beat-actions"><button type="button" className="btn btn-outline" onClick={onLeave}>{leaveLabel ?? 'Move on'}</button></div>}
    </>
  );
}
