// AI-off sets. The Soundcheck finds a starting point, one well-chosen question at a time.
// The Checkpoint is a fixed, timed paper that closes a record. Replays bring back skills
// that are about to fade (and can turn a track gold). Mixed practice draws on every track
// worked through, starting with the one that has most to gain.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ShieldOff, Timer } from 'lucide-react';
import { RECORD_CONTENT, TRACK_CONTENT } from '../content/records';
import { COURSE_PATH, TRACK_ORDER, isRecordId, isTrackId, recordPath } from '../content/ids';
import type { Question, RecordId, TrackId } from '../content/types';
import type { EventMode } from '../learning/events';
import { itemById } from '../learning/items';
import { MASTERY } from '../learning/params';
import { judge, nextReview, standing } from '../learning/learner';
import { listed, sayDay } from '../learning/explain';
import { chooseMixed, chooseReview, mix, nextInDiagnostic, replaySkills } from '../learning/select';
import { skillTitle } from '../learning/skills';
import { NotFound } from '../../pages/NotFound';
import { markAnswer } from '../engine/check';
import { MarkedList, topicOf } from '../components/MarkedList';
import { QuestionCard, type FirstAnswer, type QuestionResult } from '../components/QuestionCard';
import { useCourseState } from '../state/CourseProvider';
import { useRecordAnswer } from '../state/record';
import type { SetResult } from '../state/course';
import { dueReplay } from '../state/standing';
import { AiPill } from './TrackPlayer';
import { playSfx } from '../../audio/sfx';

export type SetKind = 'soundcheck' | 'checkpoint' | 'replay' | 'mixed';
const MODE: Record<SetKind, EventMode> = { soundcheck: 'soundcheck', checkpoint: 'checkpoint', replay: 'replay', mixed: 'replay' };
const MIXED_LENGTH = 6;

function copyFor(kind: SetKind, record: RecordId | null): { title: string; intro: string; back: string; backTo: string } {
  const rec = record ? RECORD_CONTENT[record] : null;
  const course = { back: 'Mathematical Methods', backTo: COURSE_PATH };
  switch (kind) {
    case 'soundcheck': return { title: 'Soundcheck', intro: 'Four to ten quick questions across the record, each one chosen from how you did on the last. There is no penalty and no AI: it just shows where you are, which tracks you could Prove, and which slips to watch for.', back: rec!.title, backTo: recordPath(rec!.id) };
    case 'checkpoint': return { title: 'Checkpoint', intro: `Six exam-style questions. Aim for about ${rec!.checkpointMinutes} minutes, with the AI off, like the real exam. Pass with 75% to close the record.`, back: rec!.title, backTo: recordPath(rec!.id) };
    case 'replay': return { title: 'Replay', intro: 'A short mixed set on what is about to fade, with the AI off and the topics shuffled together, the way an exam mixes them. Hold up a week or more after your last go and a track turns gold.', ...course };
    case 'mixed': return { title: 'Mixed exam practice', intro: 'Six exam-level questions from the tracks you have worked through, starting where you have the most to gain. AI off, marked at the end.', ...course };
  }
}

function Elapsed({ since }: { since: number }) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setT(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  const s = Math.max(0, Math.floor((t - since) / 1000));
  return <span className="elapsed"><Timer aria-hidden="true" /> {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

interface Ask { q: Question; seed: number }
interface Answered { q: Question; r: QuestionResult }

export function SetPlayer({ kind }: { kind: SetKind }) {
  const { recordId } = useParams();
  const record: RecordId | null = isRecordId(recordId) ? recordId : null;
  if ((kind === 'soundcheck' || kind === 'checkpoint') && !record) return <NotFound />;
  return <OneSet key={`${kind}-${record}`} kind={kind} record={record} />;
}

function OneSet({ kind, record }: { kind: SetKind; record: RecordId | null }) {
  const { state, learner, dispatch, now } = useCourseState();
  const recordAnswer = useRecordAnswer();
  const navigate = useNavigate();
  const copy = copyFor(kind, record);
  const [started, setStarted] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [done, setDone] = useState(false);
  // What the set is about is settled when it is opened, not changed by the answers.
  const [plan] = useState(() => ({
    count: learner.count,
    skills: kind === 'replay' ? replaySkills(learner, dueReplay(state, learner, now()), now()) : [],
    tracks: TRACK_ORDER.filter((t) => state.lessons[t].done),
    gold: new Set(TRACK_ORDER.filter((t) => standing(learner, t) === 'gold')),
  }));

  const nextAsk = (): Ask | null => {
    const i = answers.length;
    const from = (p: { item: { make: (s: number) => Question }; seed: number }): Ask => ({ q: p.item.make(p.seed), seed: p.seed });
    switch (kind) {
      case 'checkpoint': {
        const make = RECORD_CONTENT[record!].checkpoint[i];
        const seed = mix('checkpoint', record!, plan.count, i);
        return make ? { q: make(seed), seed } : null;
      }
      case 'soundcheck': {
        const s = nextInDiagnostic(learner, record!, answers.map((a) => a.q.template), now());
        return s.done ? null : from(s.pick);
      }
      case 'replay': return plan.skills[i] ? from(chooseReview(learner, plan.skills[i], now())) : null;
      case 'mixed': return i < MIXED_LENGTH && plan.tracks.length ? from(chooseMixed(learner, plan.tracks, now())) : null;
    }
  };
  // Fixed while it is on screen: it changes only when an answer has been added.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ask = useMemo(nextAsk, [answers.length]);

  const finished = useRef(false);
  useEffect(() => {
    if (ask || finished.current || !answers.length) return;
    finished.current = true;
    const marks = answers.map((a) => markAnswer(a.q, a.r.verdict, a.r.working));
    const got = marks.reduce((n, m) => n + m.got, 0);
    const of = marks.reduce((n, m) => n + m.of, 0);
    const perTrack: SetResult['perTrack'] = {};
    answers.forEach((a, i) => { const cur = perTrack[a.q.track] ?? { got: 0, of: 0 }; perTrack[a.q.track] = { got: cur.got + marks[i].got, of: cur.of + marks[i].of }; });
    const result: SetResult = { at: now(), got, of, perTrack };
    if (kind === 'soundcheck') dispatch({ type: 'soundcheck', record: record!, result });
    if (kind === 'checkpoint') dispatch({ type: 'checkpoint', record: record!, result, pass: RECORD_CONTENT[record!].checkpointPass });
    playSfx(got / of >= 0.75 ? 'allDone' : 'tap');
    setDone(true);
  });

  const onFirst = (f: FirstAnswer) => { if (ask) recordAnswer(ask.q, f, { seed: ask.seed, track: itemById(ask.q.template)?.home ?? ask.q.track, mode: MODE[kind] }); };
  const onDone = (r: QuestionResult) => { if (ask) setAnswers((a) => [...a, { q: ask.q, r }]); };

  const total = kind === 'checkpoint' ? RECORD_CONTENT[record!].checkpoint.length : kind === 'replay' ? plan.skills.length : kind === 'mixed' ? MIXED_LENGTH : null;
  let body;
  if (!ask && !answers.length) {
    body = (
      <section className="beat-panel">
        <h1 className="page-title sm">{kind === 'mixed' ? 'Nothing to mix yet' : 'No replays due'}</h1>
        <p>{kind === 'mixed' ? 'Work through a track first, and its exam-level questions join the mix.' : 'Nothing is gathering dust yet. The first replay comes about two days after you use a skill, and the gap grows each time you hold on to it.'}</p>
        <Link className="btn btn-primary" to={copy.backTo}>Back to the course</Link>
      </section>
    );
  } else if (started === null) {
    body = (
      <section className="beat-panel">
        <h1 className="page-title sm">{copy.title}</h1>
        <p>{copy.intro}</p>
        {kind === 'replay' && <p className="fine">In this replay: {plan.skills.map((k) => (isTrackId(k) ? TRACK_CONTENT[k].title : skillTitle(k))).join(', ')}.</p>}
        <p className="ai-off"><ShieldOff aria-hidden="true" /> AI and hints are off for the whole set.</p>
        <button type="button" className="btn btn-primary" onClick={() => setStarted(Date.now())}>Start{total ? ` · ${total} question${total === 1 ? '' : 's'}` : ''}</button>
      </section>
    );
  } else if (!done) {
    const i = answers.length;
    body = ask && (
      <section className="beat-panel">
        <div className="set-progress">
          <span>{copy.title} · question {i + 1}{total ? ` of ${total}` : ''}</span>
          {kind === 'checkpoint' && <Elapsed since={started} />}
        </div>
        <QuestionCard key={`${i}-${ask.q.id}`} q={ask.q} mode="test" label={topicOf(ask.q)} onFirst={onFirst} onDone={onDone} />
      </section>
    );
  } else {
    const marks = answers.map((a) => markAnswer(a.q, a.r.verdict, a.r.working));
    const got = marks.reduce((n, m) => n + m.got, 0);
    const of = marks.reduce((n, m) => n + m.of, 0);
    const t = now();
    const provable: TrackId[] = kind === 'soundcheck' ? RECORD_CONTENT[record!].tracks.map((x) => x.id).filter((id) => !state.lessons[id].done && judge(learner, id).sure >= MASTERY.sure) : [];
    body = (
      <section className="beat-panel">
        <h1 className="page-title sm">{copy.title}: {got} out of {of}</h1>
        {kind === 'checkpoint' && <p className="part-lead">{got >= of * RECORD_CONTENT[record!].checkpointPass ? 'Passed. This record is closed, and its tracks keep coming back as replays.' : 'Not this time. The tracks with lost marks are worth another look before you try again.'}</p>}
        {kind === 'soundcheck' && <p className="part-lead">{provable.length ? `You look ready to prove ${listed(provable.map((id) => TRACK_CONTENT[id].title))}.` : 'Play the tracks in order. Practice will start at the right level for you.'}</p>}
        {kind === 'replay' && (
          <ul className="replay-results">
            {plan.skills.slice(0, answers.length).map((k, i) => {
              const title = isTrackId(k) ? TRACK_CONTENT[k].title : skillTitle(k);
              const back = nextReview(learner, k);
              const right = marks[i].got === marks[i].of;
              const gold = isTrackId(k) && standing(learner, k) === 'gold' && !plan.gold.has(k);
              return <li key={k}>{title}: {gold ? 'gold. It held up after a week or more, with the AI off.' : right ? 'still there.' : 'faded, so it comes back sooner.'}{back ? ` Next replay ${sayDay(back, t)}.` : ''}</li>;
            })}
          </ul>
        )}
        <MarkedList answers={answers} topics />
        <div className="beat-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate(copy.backTo)}>{copy.backTo === COURSE_PATH ? 'Back to the course' : 'Back to the record'}</button>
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
