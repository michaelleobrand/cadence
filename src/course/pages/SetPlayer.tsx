// AI-off sets: the Soundcheck that places a student, the timed Checkpoint that closes a
// record, and short mixed replays that bring dusty tracks back (and can turn them gold).
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, ShieldOff, Timer, X as XIcon } from 'lucide-react';
import { CHECKPOINT, CHECKPOINT_MINUTES, CHECKPOINT_PASS, REPLAY_POOL, SOUNDCHECK, TRACK_BY_ID } from '../content/transformations';
import type { Question, TrackId } from '../content/types';
import { SLIPS } from '../content/slips';
import { markAnswer } from '../engine/check';
import { QuestionCard, answerText, type QuestionResult } from '../components/QuestionCard';
import { Rich } from '../components/MathView';
import { useCourseState } from '../state/CourseProvider';
import { GOLD_AFTER_DAYS, DAY, type Mode, dueTracks } from '../state/progress';
import { AiPill, RECORD_PATH } from './TrackPlayer';
import { playSfx } from '../../audio/sfx';

export type SetKind = 'soundcheck' | 'checkpoint' | 'replay';

const newSeed = () => Math.floor(Math.random() * 1_000_000_000);

const COPY: Record<SetKind, { title: string; intro: string; back: string; backTo: string }> = {
  soundcheck: { title: 'Soundcheck', intro: 'Six quick questions across the record. There is no penalty and no AI: it just shows where you are, which tracks you could Prove, and which slips the Coach should watch for.', back: 'Transformations', backTo: RECORD_PATH },
  checkpoint: { title: 'Checkpoint', intro: `Six exam-style questions. Aim for about ${CHECKPOINT_MINUTES} minutes, with the AI off, like the real exam. Pass with 75% to close the record.`, back: 'Transformations', backTo: RECORD_PATH },
  replay: { title: 'Replay', intro: 'A short mixed set from the tracks gathering dust, with the AI off. Get a track right a week or more after you pressed it and it turns gold.', back: 'Transformations', backTo: RECORD_PATH },
};

function Elapsed({ since }: { since: number }) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setT(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  const s = Math.max(0, Math.floor((t - since) / 1000));
  return <span className="elapsed"><Timer aria-hidden="true" /> {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

export function SetPlayer({ kind }: { kind: SetKind }) {
  const { state, dispatch, now } = useCourseState();
  const navigate = useNavigate();
  const [seed] = useState(newSeed);
  const [dueAtStart] = useState(() => dueTracks(state, now()));
  const questions: Question[] = useMemo(() => {
    if (kind === 'soundcheck') return SOUNDCHECK.map((m, i) => m(seed + i * 7919));
    if (kind === 'checkpoint') return CHECKPOINT.map((m, i) => m(seed + i * 7919));
    const per = dueAtStart.length >= 3 ? 1 : 2;
    return dueAtStart.flatMap((id, j) => {
      const pool = REPLAY_POOL[id];
      return Array.from({ length: per }, (_, k) => pool[(seed + j * 3 + k * 5) % pool.length](seed + j * 101 + k * 7919));
    }).slice(0, 5);
  }, [kind, seed, dueAtStart]);
  const [started, setStarted] = useState<number | null>(null);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const copy = COPY[kind];
  const done = started !== null && results.length === questions.length;

  const finish = (all: QuestionResult[]) => {
    const t = now();
    const mode: Mode = kind;
    const marks = all.map((r, i) => markAnswer(questions[i], r.verdict));
    all.forEach((r, i) => dispatch({ type: 'attempt', attempt: { at: t, track: questions[i].track, template: questions[i].template, mode, correct: r.correct, firstTry: r.correct, hints: 0, slip: r.slips[0] } }));
    const perTrack: Partial<Record<TrackId, { got: number; of: number }>> = {};
    questions.forEach((q, i) => {
      const cur = perTrack[q.track] ?? { got: 0, of: 0 };
      perTrack[q.track] = { got: cur.got + marks[i].got, of: cur.of + marks[i].of };
    });
    const got = marks.reduce((n, m) => n + m.got, 0);
    const of = marks.reduce((n, m) => n + m.of, 0);
    if (kind === 'soundcheck') dispatch({ type: 'soundcheck', result: { at: t, got, of, perTrack } });
    if (kind === 'checkpoint') dispatch({ type: 'checkpoint', result: { at: t, got, of, perTrack }, pass: CHECKPOINT_PASS });
    if (kind === 'replay') dispatch({ type: 'replay', now: t, results: dueAtStart.map((id) => ({ track: id, passed: !!perTrack[id] && perTrack[id]!.got === perTrack[id]!.of })) });
    playSfx(got / Math.max(1, of) >= 0.75 ? 'allDone' : 'tap');
  };

  const onDone = (r: QuestionResult) => {
    const next = [...results, r];
    setResults(next);
    if (next.length === questions.length) finish(next);
  };

  if (kind === 'replay' && questions.length === 0) {
    return (
      <div className="page course-page set-page">
        <header className="course-head"><Link className="back-link" to={copy.backTo}><ArrowLeft aria-hidden="true" /> {copy.back}</Link></header>
        <section className="beat-panel">
          <h1 className="page-title sm">No replays due</h1>
          <p>Nothing is gathering dust yet. Replays appear about two days after you press a track, then after a week and three weeks.</p>
          <Link className="btn btn-primary" to={copy.backTo}>Back to the record</Link>
        </section>
      </div>
    );
  }

  let body;
  if (started === null) {
    body = (
      <section className="beat-panel">
        <h1 className="page-title sm">{copy.title}</h1>
        <p>{copy.intro}</p>
        {kind === 'replay' && <p className="fine">Tracks in this replay: {dueAtStart.map((id) => TRACK_BY_ID[id].title).join(', ')}.</p>}
        <p className="ai-off"><ShieldOff aria-hidden="true" /> AI and hints are off for the whole set.</p>
        <button type="button" className="btn btn-primary" onClick={() => setStarted(Date.now())}>Start · {questions.length} questions</button>
      </section>
    );
  } else if (!done) {
    const i = results.length;
    const q = questions[i];
    body = (
      <section className="beat-panel">
        <div className="set-progress">
          <span>{copy.title} · question {i + 1} of {questions.length}</span>
          {kind === 'checkpoint' && <Elapsed since={started} />}
        </div>
        <QuestionCard key={q.id} q={q} mode="test" label={`${TRACK_BY_ID[q.track].title}`} onDone={onDone} />
      </section>
    );
  } else {
    const marks = results.map((r, i) => markAnswer(questions[i], r.verdict));
    const got = marks.reduce((n, m) => n + m.got, 0);
    const of = marks.reduce((n, m) => n + m.of, 0);
    const passed = got >= of * CHECKPOINT_PASS;
    const t = now();
    body = (
      <section className="beat-panel">
        <h1 className="page-title sm">{copy.title}: {got} out of {of}</h1>
        {kind === 'checkpoint' && <p className="part-lead">{passed ? 'Passed. This record is closed, and its tracks keep coming back as replays.' : 'Not this time. The tracks with lost marks are worth a replay before you try again.'}</p>}
        {kind === 'replay' && (
          <ul className="replay-results">
            {dueAtStart.map((id) => {
              const tr = state.tracks[id];
              const turnedGold = !!tr.goldAt && t - tr.goldAt < 60_000;
              return <li key={id}>{TRACK_BY_ID[id].title}: {tr.review && tr.review.dueAt > t ? (turnedGold ? 'gold. It held up a week later with the AI off.' : `back on the shelf until around ${new Date(tr.review.dueAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`) : 'not yet. It comes back in two days.'}{!tr.goldAt && tr.pressedAt && t - tr.pressedAt < GOLD_AFTER_DAYS * DAY ? ' Gold needs a pass at least a week after pressing.' : ''}</li>;
            })}
          </ul>
        )}
        <ol className="marked-list">
          {questions.map((q, i) => (
            <li key={q.id} className={`marked ${marks[i].got === marks[i].of ? 'is-full' : marks[i].got > 0 ? 'is-part' : 'is-zero'}`}>
              <p className="marked-head">{marks[i].got === marks[i].of ? <Check aria-hidden="true" /> : <XIcon aria-hidden="true" />} {TRACK_BY_ID[q.track].title}: {marks[i].got} of {marks[i].of}</p>
              <Rich as="p" className="marked-q" text={q.prompt} />
              {marks[i].got < marks[i].of && (
                <>
                  <p><span className="hint-tag">Answer</span> <Rich text={q.answer.kind === 'choice' || q.answer.kind === 'steps' ? answerText(q) : `$${answerText(q)}$`} /></p>
                  {results[i].slips[0] && <p className="fine"><strong>{SLIPS[results[i].slips[0]].name}.</strong> {SLIPS[results[i].slips[0]].coach}</p>}
                </>
              )}
            </li>
          ))}
        </ol>
        <div className="beat-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate(RECORD_PATH)}>Back to the record</button>
        </div>
      </section>
    );
  }

  return (
    <div className="page course-page set-page">
      <header className="course-head">
        <Link className="back-link" to={copy.backTo}><ArrowLeft aria-hidden="true" /> {copy.back}</Link>
        <AiPill />
      </header>
      {body}
    </div>
  );
}
