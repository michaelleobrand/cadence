// Beat 7: exam-style questions with the AI off, after rating confidence. One question at a
// time until Cadence is sure either way, two to six in all. The engine awards method and
// answer marks; the Examiner explains each lost mark once it is over.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ShieldOff } from 'lucide-react';
import type { Question, TrackContent } from '../content/types';
import { markAnswer } from '../engine/check';
import { sayDay, whatIsMissing } from '../learning/explain';
import { judge, nextReview } from '../learning/learner';
import { EXAM_CHECK } from '../learning/params';
import { type Asked, nextInExam, worthTesting } from '../learning/select';
import { QuestionCard, type FirstAnswer, type QuestionResult } from '../components/QuestionCard';
import { MarkedList } from '../components/MarkedList';
import { AiNote } from '../components/Feedback';
import { useAi } from '../ai/client';
import type { TutorAsk } from '../tutor/ask';
import { useCourseState } from '../state/CourseProvider';
import { useRecordAnswer } from '../state/record';
import { playSfx } from '../../audio/sfx';

const CONFIDENCE = ['Not at all', 'A bit', 'Fairly', 'Very'];

function calibration(conf: number, got: number, of: number): string {
  const pct = got / of;
  if (conf >= 3 && pct === 1) return 'You expected full marks and got them: well judged.';
  if (conf >= 3 && pct < 0.67) return 'You felt sure, but the marks say otherwise. Worth knowing now rather than in November.';
  if (conf <= 2 && pct === 1) return 'You undersold yourself. You know this better than you think.';
  if (conf <= 2 && pct < 0.67) return 'You called it. That honesty is what makes practice work.';
  return 'Close to what you expected.';
}

interface Answered { q: Question; seed: number; r: QuestionResult }

export function ExamBeat({ track, prove, onPassed, onRetryTrack, onBackToPractice, onLeave }: { track: TrackContent; prove: boolean; onPassed: () => void; onRetryTrack: () => void; onBackToPractice: () => void; onLeave: () => void }) {
  const ai = useAi();
  const { learner, dispatch, now } = useCourseState();
  const record = useRecordAnswer();
  const [confidence, setConfidence] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [asked, setAsked] = useState<Asked[]>([]);
  const [end, setEnd] = useState<{ pass: boolean } | null>(null);
  const [examiner, setExaminer] = useState<{ live: { text: string; ask: TutorAsk } | null; pending: boolean }>({ live: null, pending: false });

  // The next question depends only on the answers so far, so it is fixed while it is on screen.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const step = useMemo(() => nextInExam(learner, track.id, asked, now()), [asked.length, learner.count, track.id]);
  const pick = step.done ? null : step.pick;
  const q = useMemo(() => (pick ? pick.item.make(pick.seed) : null), [pick]);

  const marks = answers.map(({ q: x, r }) => markAnswer(x, r.verdict, r.working));
  const got = marks.reduce((n, m) => n + m.got, 0);
  const of = marks.reduce((n, m) => n + m.of, 0);

  const finish = async (all: Answered[], pass: boolean) => {
    const m = all.map((a) => markAnswer(a.q, a.r.verdict, a.r.working));
    const g = m.reduce((n, a) => n + a.got, 0);
    const t = m.reduce((n, a) => n + a.of, 0);
    dispatch({ type: 'exam', track: track.id, got: g, of: t, confidence: confidence ?? 0, now: now(), prove, pass });
    setEnd({ pass });
    playSfx(pass ? 'allDone' : 'tap');
    if (ai.status.live && g < t) {
      setExaminer({ live: null, pending: true });
      const ask: TutorAsk = { part: 'examiner', answers: all.map((a) => ({ item: a.q.template, seed: a.seed, answer: a.r.input, working: a.r.working })) };
      const reply = await ai.call(ask);
      setExaminer({ live: reply && { text: reply.text, ask }, pending: false });
    }
  };

  const onFirst = (f: FirstAnswer) => {
    if (!q || !pick) return;
    const right = record(q, f, { seed: pick.seed, track: track.id, mode: prove ? 'prove' : 'exam', confidence: confidence ?? undefined });
    setAsked((a) => [...a, { item: pick.item.id, right }]);
  };
  const onDone = (r: QuestionResult) => { if (q && pick) setAnswers((a) => [...a, { q, seed: pick.seed, r }]); };
  // Each answer goes into the record first. Once that settles it, mark the paper.
  const marked = useRef(false);
  useEffect(() => {
    if (!step.done || marked.current || answers.length === 0 || answers.length !== asked.length) return;
    marked.current = true;
    void finish(answers, step.pass);
  });

  if (!prove && !started && !anyway && !worthTesting(learner, track.id)) {
    const due = nextReview(learner, track.id);
    return (
      <section className="beat-panel exam">
        <h2 className="beat-title">Exam check: not today</h2>
        <p className="beat-sub">You have worked through this track, but your answers so far say it needs another day. A gap before trying again helps more than an exam check now.</p>
        <p className="part-lead">It comes back {due ? sayDay(due, now()) : 'soon'} for a few questions, and you can go on with the next track in the meantime.</p>
        <div className="beat-actions">
          <button type="button" className="btn btn-outline" onClick={() => setAnyway(true)}>Sit it anyway</button>
          <button type="button" className="btn btn-primary" onClick={() => { dispatch({ type: 'leave', track: track.id, now: now() }); onLeave(); }}>Leave it for now</button>
        </div>
      </section>
    );
  }

  if (!started) {
    return (
      <section className="beat-panel exam">
        <h2 className="beat-title">{prove ? 'Prove it' : 'Exam check'}</h2>
        <p className="beat-sub">{EXAM_CHECK.min === 2 ? 'Two' : EXAM_CHECK.min} to six exam-style questions. It stops as soon as Cadence is sure. {prove ? 'If you can do them, the track is pressed straight away. If not, it opens from the start, with no penalty.' : 'If you are ready, the track is pressed onto the record. If not yet, it comes back in a day or two.'}</p>
        <p className="ai-off"><ShieldOff aria-hidden="true" /> AI and hints are off until you finish, like the real thing.</p>
        <fieldset className="confidence">
          <legend>How sure are you that you would get full marks?</legend>
          <div className="segmented-like">
            {CONFIDENCE.map((c, i) => (
              <label key={c} className={`chip ${confidence === i + 1 ? 'is-active' : ''}`}>
                <input type="radio" name="confidence" className="sr-only" checked={confidence === i + 1} onChange={() => setConfidence(i + 1)} />
                {c}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="beat-actions">
          <button type="button" className="btn btn-primary" disabled={confidence === null} onClick={() => setStarted(true)}>Start</button>
        </div>
      </section>
    );
  }

  if (!end) {
    return (
      <section className="beat-panel exam">
        <h2 className="beat-title">{prove ? 'Prove it' : 'Exam check'}</h2>
        <p className="ai-off"><ShieldOff aria-hidden="true" /> AI off</p>
        {q && <QuestionCard key={`${asked.length}-${q.id}`} q={q} mode="test" label={`Question ${asked.length + 1}`} onFirst={onFirst} onDone={onDone} />}
      </section>
    );
  }

  const missing = whatIsMissing(judge(learner, track.id));
  const back = nextReview(learner, track.id);
  return (
    <section className="beat-panel exam">
      <h2 className="beat-title">Marked: {got} out of {of}</h2>
      <p className="calibration">You rated your confidence "{CONFIDENCE[(confidence ?? 1) - 1]}". {calibration(confidence ?? 0, got, of)}</p>
      {!end.pass && <p className="part-lead">Not secure yet. What would settle it: {missing.join('; ') || 'a little more practice'}.</p>}
      <MarkedList answers={answers} />
      {examiner.pending && <p className="fine">The Examiner is writing up your marks…</p>}
      {examiner.live && <AiNote text={examiner.live.text} who="Examiner" ask={examiner.live.ask} />}
      <div className="beat-actions">
        {end.pass && <button type="button" className="btn btn-primary" onClick={onPassed}>Press the track</button>}
        {!end.pass && prove && <button type="button" className="btn btn-primary" onClick={onRetryTrack}>Play the track</button>}
        {!end.pass && !prove && (
          <>
            <button type="button" className="btn btn-outline" onClick={onBackToPractice}>Practise more now</button>
            <button type="button" className="btn btn-primary" onClick={onLeave}>Leave it for now</button>
          </>
        )}
      </div>
      {!end.pass && <p className="fine">{prove ? 'No penalty: the track just opens from the start.' : `You have worked through this track, so you can go on. It comes back ${back ? sayDay(back, now()) : 'soon'} for a few questions. A gap before trying again helps more than another go right now.`}</p>}
    </section>
  );
}
