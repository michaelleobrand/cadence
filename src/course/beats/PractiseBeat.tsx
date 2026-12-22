// Beats 1 and 4. Warm-up: two quick retrieval questions from earlier work. Practise: the
// first question half done where the lesson has one, then questions chosen by the learning
// engine until the exam check is likely to go well.
import { useMemo, useState } from 'react';
import type { Template, TrackContent, TrackId } from '../content/types';
import { itemById } from '../learning/items';
import { predict } from '../learning/learner';
import { mix, seedFor } from '../learning/select';
import { stateOf } from '../learning/learner';
import { PRACTICE } from '../learning/params';
import { QuestionCard } from '../components/QuestionCard';
import { PracticeRun, type RunResult } from '../components/PracticeRun';
import { useCourseState } from '../state/CourseProvider';
import { useRecordAnswer } from '../state/record';

export function WarmupBeat({ track, templates, onNext }: { track: TrackId; templates: Template[]; onNext: () => void }) {
  const { learner } = useCourseState();
  const record = useRecordAnswer();
  const [seeds] = useState(() => templates.map((_, i) => mix(track, learner.count, i)));
  const [i, setI] = useState(0);
  const q = useMemo(() => templates[i](seeds[i]), [templates, seeds, i]);
  return (
    <section className="beat-panel">
      <h2 className="beat-title">Warm-up</h2>
      <p className="beat-sub muted">Two quick ones from earlier. Remembering is what makes it stick.</p>
      <QuestionCard
        key={q.id}
        q={q}
        mode="learn"
        label={`Warm-up ${i + 1} of ${templates.length}`}
        doneLabel={i + 1 < templates.length ? 'Next' : 'Next: explore'}
        onFirst={(f) => record(q, f, { seed: seeds[i], track, mode: 'warmup' })}
        onDone={() => { if (i + 1 < templates.length) setI(i + 1); else onNext(); }}
      />
    </section>
  );
}

export function PractiseBeat({ track, onNext }: { track: TrackContent; onNext: () => void }) {
  const { learner, now } = useCourseState();
  const [end, setEnd] = useState<RunResult | null>(null);
  const [round, setRound] = useState(0);
  // A lesson opens with its own first question, half done, unless this student has met it.
  const opening = () => {
    const item = itemById(track.practice[0].make(1).template)!;
    return { item, seed: seedFor(learner, item), chance: predict(learner, item, now()), reason: { code: 'level' as const, chance: 0.75 } };
  };
  if (end) {
    const change = end.to - end.from;
    return (
      <section className="beat-panel">
        <h2 className="beat-title">Practice done</h2>
        <p className="practice-summary"><strong>{end.right} of {end.total}</strong> right first time, without help{change > 0 ? ', and the questions got harder as you went.' : change < 0 ? '. The questions eased off a little to fit.' : '.'}</p>
        {end.total >= PRACTICE.max && end.right < end.total / 2 && <p className="fine">That was hard going. The exam check will not cost you anything, and this lesson comes back in a day or two either way.</p>}
        <div className="beat-actions">
          <button type="button" className="btn btn-outline" onClick={() => { setEnd(null); setRound((r) => r + 1); }}>Keep practising</button>
          <button type="button" className="btn btn-primary" onClick={onNext}>Next: catch the slip</button>
        </div>
      </section>
    );
  }
  return (
    <section className="beat-panel">
      <h2 className="beat-title">Practise</h2>
      <PracticeRun
        key={round}
        skill={track.id}
        lesson={track.id}
        again={round > 0}
        firstPick={round === 0 && stateOf(learner, track.id).asked === 0 ? opening : undefined}
        onDone={setEnd}
        onLeave={onNext}
        leaveLabel="Move on: catch the slip"
      />
    </section>
  );
}
