// Beats 1 and 4. Warm-up: two quick retrieval questions from earlier work. Practise: four
// to six questions, the first half done, getting harder after quick successes and easier
// after misses, with Remix for a fresh version of any question. An open slip on this track
// steers the next pick towards a question that could catch it again.
import { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { PracticeTemplate, SlipId, Template, TrackContent } from '../content/types';
import { SLIPS } from '../content/slips';
import { openSlips, pickPractice } from '../state/diagnosis';
import { QuestionCard, type QuestionResult } from '../components/QuestionCard';
import { useCourseState } from '../state/CourseProvider';
import type { Mode } from '../state/progress';

const newSeed = () => Math.floor(Math.random() * 1_000_000_000);

function useRecord() {
  const { dispatch, now } = useCourseState();
  return (r: QuestionResult, q: { track: import('../content/types').TrackId; template: string }, mode: Mode) =>
    dispatch({ type: 'attempt', attempt: { at: now(), track: q.track, template: q.template, mode, correct: r.correct, firstTry: r.firstTry, hints: r.hints, slip: r.slips[0] } });
}

export function WarmupBeat({ templates, onNext }: { templates: Template[]; onNext: () => void }) {
  const [seeds] = useState(() => templates.map(newSeed));
  const [i, setI] = useState(0);
  const record = useRecord();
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
        onDone={(r) => { record(r, q, 'warmup'); if (i + 1 < templates.length) setI(i + 1); else onNext(); }}
      />
    </section>
  );
}

const MIN_Q = 4;
const MAX_Q = 6;

export function PractiseBeat({ track, onNext }: { track: TrackContent; onNext: () => void }) {
  const { state, dispatch } = useCourseState();
  const record = useRecord();
  const startLevel = state.tracks[track.id].level;
  const [level, setLevel] = useState(startLevel);
  const [trend, setTrend] = useState<'up' | 'down' | null>(null);
  const [current, setCurrent] = useState<{ t: PracticeTemplate; seed: number; target?: SlipId | null }>(() => ({ t: track.practice[0], seed: newSeed() }));
  // Slips still open on this track, including any made earlier in this session.
  const openHere = (extra?: SlipId) => {
    const open = openSlips(state, { track: track.id }).map((o) => o.slip);
    return extra && !open.includes(extra) ? [extra, ...open] : open;
  };
  const pick = (lvl: number, avoid: string | null, extra?: SlipId) => {
    const seed = newSeed();
    const { option, target } = pickPractice(track.practice, lvl, avoid, seed, openHere(extra));
    return { t: option, seed, target };
  };
  const [results, setResults] = useState<boolean[]>([]);
  const [remixes, setRemixes] = useState<PracticeTemplate[]>([]);
  const [finished, setFinished] = useState(false);
  const q = useMemo(() => current.t.make(current.seed), [current]);

  const done = results.length;
  const lastTwo = results.slice(-2);
  const enough = (done >= MIN_Q && lastTwo.length === 2 && lastTwo.every(Boolean)) || done >= MAX_Q;

  const onDone = (r: QuestionResult) => {
    record(r, q, 'practice');
    const nextResults = [...results, r.correct];
    setResults(nextResults);
    let nextLevel = level;
    if (r.firstTry) nextLevel = Math.min(3, level + 1);
    else if (!r.correct || r.hints >= 3) nextLevel = Math.max(1, level - 1);
    setTrend(nextLevel > level ? 'up' : nextLevel < level ? 'down' : null);
    if (nextLevel !== level) { setLevel(nextLevel); dispatch({ type: 'level', track: track.id, level: nextLevel }); }
    const queue = r.usedSolution ? [...remixes, current.t] : remixes;
    const n = nextResults.length;
    const last2 = nextResults.slice(-2);
    const stop = (n >= MIN_Q && last2.length === 2 && last2.every(Boolean) && queue.length === 0) || n >= MAX_Q;
    if (stop) { setRemixes(queue); setFinished(true); return; }
    if (queue.length && n >= 2) {
      setCurrent({ t: queue[0], seed: newSeed() });
      setRemixes(queue.slice(1));
      return;
    }
    setRemixes(queue);
    setCurrent(pick(nextLevel, q.template, r.slips[0]));
  };

  if (finished) {
    const right = results.filter(Boolean).length;
    return (
      <section className="beat-panel">
        <h2 className="beat-title">Practice done</h2>
        <p className="practice-summary"><strong>{right} of {results.length}</strong> right{level > startLevel ? ', and the questions got harder as you went.' : level < startLevel ? '. The questions eased off a little; the next ones start there.' : '.'}</p>
        <div className="beat-actions">
          <button type="button" className="btn btn-outline" onClick={() => { setFinished(false); setCurrent(pick(level, q.template)); }}>Remix one more</button>
          <button type="button" className="btn btn-primary" onClick={onNext}>Next: catch the slip</button>
        </div>
      </section>
    );
  }

  return (
    <section className="beat-panel">
      <h2 className="beat-title">Practise</h2>
      <p className="beat-sub muted">
        {done === 0 ? (q.given?.length ? 'The first one is half done for you. Each line you enter is checked.' : 'Each line you enter is checked, so you can show working one line at a time.') : enough ? 'That is enough to move on, or keep going.' : `Question ${done + 1}. Four to six questions, adjusting to how you go.`}
        {trend === 'up' && <span className="trend is-up"><TrendingUp aria-hidden="true" /> Getting harder</span>}
        {trend === 'down' && <span className="trend is-down"><TrendingDown aria-hidden="true" /> Easing off</span>}
      </p>
      {current.target && <p className="fine practice-target">Chosen to check one slip from earlier: {SLIPS[current.target].name.toLowerCase()}.</p>}
      <QuestionCard
        key={q.id}
        q={q}
        mode="learn"
        coach
        label={`Practice ${done + 1}`}
        onDone={onDone}
        onRemix={() => setCurrent({ t: current.t, seed: newSeed() })}
      />
      {enough && <div className="beat-actions"><button type="button" className="btn btn-outline" onClick={onNext}>Move on: catch the slip</button></div>}
    </section>
  );
}
