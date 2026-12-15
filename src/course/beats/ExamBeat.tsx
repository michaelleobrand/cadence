// Beat 7: two exam-style questions with the AI off, after rating confidence. The engine
// awards method and answer marks; the Examiner explains each lost mark once it is over.
import { useMemo, useState } from 'react';
import { Check, ShieldOff, X as XIcon } from 'lucide-react';
import type { TrackContent } from '../content/types';
import { markAnswer } from '../engine/check';
import { SLIPS } from '../content/slips';
import { QuestionCard, answerText, type QuestionResult } from '../components/QuestionCard';
import { Rich } from '../components/MathView';
import { AiNote } from '../components/Feedback';
import { useAi } from '../ai/client';
import { useCourseState } from '../state/CourseProvider';
import { examPassed } from '../state/progress';
import { playSfx } from '../../audio/sfx';

const CONFIDENCE = ['Not at all', 'A bit', 'Fairly', 'Very'];
const newSeed = () => Math.floor(Math.random() * 1_000_000_000);

function calibration(conf: number, got: number, of: number): string {
  const pct = got / of;
  if (conf >= 3 && pct === 1) return 'You expected full marks and got them: well judged.';
  if (conf >= 3 && pct < 0.67) return 'You felt sure, but the marks say otherwise. Worth knowing now rather than in November.';
  if (conf <= 2 && pct === 1) return 'You undersold yourself. You know this better than you think.';
  if (conf <= 2 && pct < 0.67) return 'You called it. That honesty is what makes practice work.';
  return 'Close to what you expected.';
}

export function ExamBeat({ track, prove, onPassed, onRetryTrack, onBackToPractice }: { track: TrackContent; prove: boolean; onPassed: () => void; onRetryTrack: () => void; onBackToPractice: () => void }) {
  const ai = useAi();
  const { dispatch, now } = useCourseState();
  const [seed, setSeed] = useState(newSeed);
  const questions = useMemo(() => track.exam.map((make, i) => make(seed + i * 7919)), [track, seed]);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [examiner, setExaminer] = useState<{ text: string | null; pending: boolean }>({ text: null, pending: false });

  const marks = results.map((r, i) => markAnswer(questions[i], r.verdict));
  const got = marks.reduce((n, m) => n + m.got, 0);
  const of = questions.reduce((n, q) => n + q.marks, 0);
  const done = results.length === questions.length;
  const passed = done && examPassed(got, of, prove);

  const onDone = async (r: QuestionResult) => {
    const next = [...results, r];
    setResults(next);
    if (next.length < questions.length) return;
    const m = next.map((x, i) => markAnswer(questions[i], x.verdict));
    const g = m.reduce((n, x) => n + x.got, 0);
    const t = now();
    next.forEach((x, i) => dispatch({ type: 'attempt', attempt: { at: t, track: track.id, template: questions[i].template, mode: prove ? 'prove' : 'exam', correct: x.correct, firstTry: x.correct, hints: 0, slip: x.slips[0] } }));
    dispatch({ type: 'exam', track: track.id, got: g, of, confidence: confidence ?? 0, now: t, prove });
    playSfx(examPassed(g, of, prove) ? 'allDone' : 'tap');
    if (ai.status.live && g < of) {
      setExaminer({ text: null, pending: true });
      const reply = await ai.call({
        role: 'examiner',
        question: questions.map((q, i) => `Q${i + 1} (${q.marks} marks): ${q.prompt}`).join('\n'),
        solution: questions.map((q, i) => `Q${i + 1} answer: ${answerText(q)}`),
        student: next.map((x, i) => `Q${i + 1}: ${x.studentText}`).join('\n'),
        verdict: m.map((x, i) => `Q${i + 1}: ${x.got}/${x.of}${next[i].slips[0] ? ` (slip: ${SLIPS[next[i].slips[0]].name})` : ''}`).join('; '),
      });
      setExaminer({ text: reply?.text ?? null, pending: false });
    }
  };

  const retry = () => { setSeed(newSeed()); setResults([]); setStarted(false); setConfidence(null); setExaminer({ text: null, pending: false }); };

  if (!started) {
    return (
      <section className="beat-panel exam">
        <h2 className="beat-title">{prove ? 'Prove it' : 'Exam check'}</h2>
        <p className="beat-sub">{prove ? 'Two exam-style questions. Full marks presses the track straight away. Anything less opens the track, with no penalty.' : 'Two exam-style questions, three marks. Two or more presses the track onto the record.'}</p>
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

  if (!done) {
    const i = results.length;
    const q = questions[i];
    return (
      <section className="beat-panel exam">
        <h2 className="beat-title">{prove ? 'Prove it' : 'Exam check'}</h2>
        <p className="ai-off"><ShieldOff aria-hidden="true" /> AI off</p>
        <QuestionCard key={q.id} q={q} mode="test" label={`Question ${i + 1} of ${questions.length}`} onDone={(r) => void onDone(r)} />
      </section>
    );
  }

  return (
    <section className="beat-panel exam">
      <h2 className="beat-title">Marked: {got} out of {of}</h2>
      <p className="calibration">You rated your confidence "{CONFIDENCE[(confidence ?? 1) - 1]}". {calibration(confidence ?? 0, got, of)}</p>
      <ol className="marked-list">
        {questions.map((q, i) => {
          const m = marks[i];
          const r = results[i];
          const slip = r.slips[0];
          return (
            <li key={q.id} className={`marked ${m.got === m.of ? 'is-full' : m.got > 0 ? 'is-part' : 'is-zero'}`}>
              <p className="marked-head">{m.got === m.of ? <Check aria-hidden="true" /> : <XIcon aria-hidden="true" />} Question {i + 1}: {m.got} of {m.of} {m.of === 1 ? 'mark' : 'marks'}</p>
              <Rich as="p" className="marked-q" text={q.prompt} />
              <p><span className="hint-tag">You wrote</span> <Rich text={q.answer.kind === 'choice' || q.answer.kind === 'steps' ? r.studentText : `$${r.studentText}$`} /></p>
              <p><span className="hint-tag">Answer</span> <Rich text={q.answer.kind === 'choice' || q.answer.kind === 'steps' ? answerText(q) : `$${answerText(q)}$`} /></p>
              {m.got < m.of && (
                <div className="examiner-note">
                  <p className="part-who">Examiner</p>
                  {slip ? <p><strong>{SLIPS[slip].name}.</strong> {SLIPS[slip].examiner}{m.got > 0 ? ' The method mark stands, because everything else was right.' : ''}</p> : <p>The answer does not match, so {m.of === 1 ? 'the mark is' : 'both marks are'} lost. The worked solution shows where it goes.</p>}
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
      {examiner.pending && <p className="fine">The Examiner is writing up your marks…</p>}
      {examiner.text && <AiNote text={examiner.text} who="Examiner" context={questions.map((q) => q.prompt).join('\n')} />}
      <div className="beat-actions">
        {passed && <button type="button" className="btn btn-primary" onClick={onPassed}>Press the track</button>}
        {!passed && prove && <button type="button" className="btn btn-primary" onClick={onRetryTrack}>Play the track</button>}
        {!passed && !prove && (
          <>
            <button type="button" className="btn btn-outline" onClick={onBackToPractice}>Back to practice</button>
            <button type="button" className="btn btn-primary" onClick={retry}>Two new exam questions</button>
          </>
        )}
      </div>
      {!passed && <p className="fine">{prove ? 'No penalty: the track just opens from the start.' : 'Not pressed yet. Nothing is lost, and a fresh pair of questions is ready whenever you are.'}</p>}
    </section>
  );
}
