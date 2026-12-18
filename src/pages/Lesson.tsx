import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, X } from 'lucide-react';
import { ArtImg, Card, ProgressBar } from '../components/ui';
import { useAppState, useDispatch } from '../state/store';
import { unlockAudio } from '../timer/chime';
import { playSfx } from '../audio/sfx';

// Deterministic sample practice for Topic 3: Differentiation.
const QUESTIONS = [
  { id: 'q1', prompt: 'Let f(x) = 3x² + 2x − 5. Find f′(x).', kind: 'choice' as const, options: ['6x + 2', '3x + 2', '6x² + 2', '6x − 5'], answer: '6x + 2', why: 'Bring the power down: d/dx(3x²) = 6x, d/dx(2x) = 2, and constants vanish.' },
  { id: 'q2', prompt: 'If y = (2x + 1)³, what is dy/dx when x = 0?', kind: 'number' as const, answer: '6', why: 'Chain rule: dy/dx = 3(2x + 1)² · 2 = 6(2x + 1)². At x = 0 this is 6.' },
  { id: 'q3', prompt: 'The gradient of y = sin(2x) at x = 0 is…', kind: 'choice' as const, options: ['0', '1', '2', '−2'], answer: '2', why: 'dy/dx = 2cos(2x), and cos(0) = 1, so the gradient is 2.' },
];

const norm = (s: string) => s.replace(/\s+/g, '').replace('−', '-').toLowerCase();

export function Lesson() {
  const { courses } = useAppState();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const answers = courses.lessonAnswers;
  const correct = (q: (typeof QUESTIONS)[number]) => norm(answers[q.id] ?? '') === norm(q.answer);
  const doneCount = QUESTIONS.filter((q) => checked[q.id] && correct(q)).length;
  const allDone = doneCount === QUESTIONS.length;

  return (
    <div className="page paper lesson">
      <header className="page-header">
        <ArtImg name="botanical/header-bough" className="blossom-print" sizes="(min-width: 1100px) 26rem, 60vw" eager />
        <Link to="/courses" className="back-link"><ArrowLeft size="1.1rem" aria-hidden="true" /> Courses</Link>
        <h1 className="page-title sm">Topic 3: Differentiation</h1>
        <p className="muted-strong">VCE Mathematical Methods · Sample practice (prototype)</p>
      </header>
      <div className="lesson-grid">
        <div className="stack">
          {QUESTIONS.map((q, i) => {
            const isChecked = checked[q.id];
            const ok = isChecked && correct(q);
            return (
              <Card key={q.id} className={`question ${isChecked ? (ok ? 'is-right' : 'is-wrong') : ''}`}>
                <h2 className="q-title">Question {i + 1}</h2>
                <p className="q-prompt">{q.prompt}</p>
                {q.kind === 'choice' ? (
                  <div className="q-options" role="radiogroup" aria-label={`Question ${i + 1} options`}>
                    {q.options.map((o) => (
                      <label key={o} className={`chip ${answers[q.id] === o ? 'is-active' : ''}`}>
                        <input type="radio" name={q.id} checked={answers[q.id] === o} onChange={() => { dispatch({ type: 'course/answer', qid: q.id, answer: o }); setChecked({ ...checked, [q.id]: false }); }} />
                        {o}
                      </label>
                    ))}
                  </div>
                ) : (
                  <label className="field narrow">
                    <span>Your answer</span>
                    <input inputMode="numeric" value={answers[q.id] ?? ''} onChange={(e) => { dispatch({ type: 'course/answer', qid: q.id, answer: e.target.value }); setChecked({ ...checked, [q.id]: false }); }} />
                  </label>
                )}
                <div className="q-foot">
                  <button type="button" className="btn btn-outline btn-sm" data-sfx="none" disabled={!answers[q.id]} onClick={() => { playSfx(correct(q) ? 'correct' : 'wrong'); setChecked({ ...checked, [q.id]: true }); }}>Check</button>
                  {isChecked && (
                    <p className="q-feedback" role="status">
                      {ok ? <Check size="1rem" aria-hidden="true" /> : <X size="1rem" aria-hidden="true" />}
                      {ok ? `Correct. ${q.why}` : 'Not quite. Have another go.'}
                    </p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
        <Card className="lesson-side">
          <h2 className="card-heading">This practice</h2>
          <div className="course-progress"><ProgressBar value={(doneCount / QUESTIONS.length) * 100} label="Practice progress" /><span>{doneCount}/{QUESTIONS.length}</span></div>
          <p className="muted-strong">A short sample set. No adaptive engine or tutor in this prototype.</p>
          {allDone && !courses.lessonCompleted && (
            <button type="button" className="btn btn-primary btn-wide" onClick={() => dispatch({ type: 'course/completeLesson' })}>Mark practice complete</button>
          )}
          {courses.lessonCompleted && <p className="goal-met">Practice complete. Methods progress updated.</p>}
          <button type="button" className="btn btn-outline btn-wide" onClick={() => { unlockAudio(); navigate('/focus'); }}>Study with the timer</button>
          <Link to="/courses" className="link-quiet">Back to courses</Link>
        </Card>
      </div>
    </div>
  );
}
