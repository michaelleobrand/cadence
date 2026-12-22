// One question. In "learn" mode (warm-ups, practice) every line of working is checked as
// it is entered, the Coach responds to slips, and help climbs a four-rung ladder. In
// "test" mode (exam checks, Soundcheck, Checkpoint, replays) the AI is off and the
// answer is simply saved for marking.
import { useRef, useState } from 'react';
import { Check, Lightbulb, MessageCircleQuestion, Shuffle, X as XIcon } from 'lucide-react';
import type { Question, SlipId } from '../content/types';
import { type AnswerInput, type LineVerdict, type Verdict, checkAnswer, checkNextLine, checkRuleLine } from '../engine/check';
import { type Step, compose, standardSteps } from '../engine/transform';
import { describeSeq, imageOf, mappingText, pointText, ruleText, setTextFor } from '../content/gen';
import { SLIPS } from '../content/slips';
import { recordOfTrack } from '../content/ids';
import { useAi } from '../ai/client';
import { playSfx } from '../../audio/sfx';
import { MathInput } from './MathInput';
import { TransformBuilder } from './TransformBuilder';
import { Graph } from './Graph';
import { Rich, TexMath } from './MathView';
import { AiNote, PartNote, SlipCause, SlipFix } from './Feedback';

/** The first answer given: the only one that says what the student could do alone. */
export interface FirstAnswer {
  verdict: Verdict;
  /** Lines of working entered before it, for the method mark. */
  working: string[];
  /** Help open at the time. A question that started half done counts as one hint. */
  hints: number;
  opened: boolean;
  response: string;
  seconds: number;
}

export interface QuestionResult {
  correct: boolean;
  firstTry: boolean;
  attempts: number;
  hints: number;
  working: string[];
  usedSolution: boolean;
  slips: SlipId[];
  verdict: Verdict;
  input: AnswerInput;
  studentText: string;
}

/** The verified answer as course text. */
export function answerText(q: Question): string {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': return a.lhs ? `${a.lhs} = ${ruleText(a.target).slice(4)}` : ruleText(a.target);
    case 'point': return pointText(a.target);
    case 'range': return setTextFor(a.target);
    case 'mapping': return mappingText(a.target);
    case 'steps': return describeSeq(standardSteps(a.target));
    case 'choice': return a.options[a.correct];
    case 'number': return a.exact ?? String(a.target);
  }
}

export function inputText(q: Question, input: AnswerInput): string {
  if (q.answer.kind === 'steps') return Array.isArray(input) && input.length ? describeSeq(input as Step[]) : '(no steps)';
  if (q.answer.kind === 'choice') return q.answer.options[Number(input)] ?? '';
  if (q.answer.kind === 'mapping') { const m = input as { x: string; y: string }; return `(x, y) → (${m.x}, ${m.y})`; }
  return String(input);
}

const PRAISE: Record<Question['answer']['kind'], string> = {
  rule: 'Right rule, brackets and all.',
  steps: 'That sequence lands exactly on the graph.',
  point: 'Right point, round brackets and all.',
  range: 'Right, brackets and all.',
  mapping: 'Right mapping.',
  choice: 'Right.',
  number: 'Right.',
};

const CALCULUS_KEYS = [
  { label: 'eˣ', insert: 'e^()', back: 1, aria: 'e to the power' },
  { label: 'logₑ', insert: 'ln()', back: 1, aria: 'natural log' },
  { label: 'sin', insert: 'sin()', back: 1, aria: 'sine' },
  { label: 'cos', insert: 'cos()', back: 1, aria: 'cosine' },
  { label: 'π', insert: 'pi', aria: 'pi' },
];
const EXACT_KEYS = [
  { label: '√', insert: 'sqrt()', back: 1, aria: 'square root' },
  { label: 'logₑ', insert: 'ln()', back: 1, aria: 'natural log' },
  { label: 'π', insert: 'pi', aria: 'pi' },
];

/** What a written rule is, going by its left-hand side. */
function ruleKind(lhs: string | undefined): 'graph' | 'equation' | 'derivative' | 'expression' {
  if (!lhs) return 'graph';
  if (lhs === 'y') return 'equation';
  return /[′']|^d/.test(lhs) ? 'derivative' : 'expression';
}
const RULE_PRAISE = { graph: PRAISE.rule, equation: 'Right equation.', derivative: 'Right derivative.', expression: 'Right.' };
const RULE_WRONG = {
  graph: 'That line does not match the answer, or a correct step towards it. Try tracking one point through the steps.',
  equation: 'That is not the line. Check the point (from f) and the gradient (from f′ at the point).',
  derivative: 'That is not the derivative, or a correct step towards it. Check each term against the rules, or take a hint.',
  expression: 'That does not match the answer, or a correct step towards it. Put in a simple number for x and compare.',
};

const STATUS_LABEL: Record<LineVerdict['status'], string> = {
  final: 'Correct',
  stage: 'Correct step',
  slip: 'Slip',
  carried: 'Follows, but the slip is still there',
  wrong: 'Does not follow',
  unreadable: 'Unreadable',
};

export function QuestionCard({
  q, mode, onDone, onFirst, onRemix, label, coach = false, doneLabel = 'Next',
}: {
  q: Question;
  mode: 'learn' | 'test';
  onDone: (r: QuestionResult) => void;
  /** Called once, when the first answer is given. */
  onFirst?: (f: FirstAnswer) => void;
  onRemix?: () => void;
  label?: string;
  /** Live Coach replies (practice only). Warm-ups use preset feedback. */
  coach?: boolean;
  doneLabel?: string;
}) {
  const ai = useAi();
  const openedAt = useRef(Date.now());
  const answered = useRef(false);
  const a = q.answer;
  const lhs = a.kind === 'rule' ? a.lhs ?? 'y' : 'y';
  const calculus = recordOfTrack(q.track) === 'differentiation';
  // Practice can start half done. A test never does.
  const given = mode === 'learn' ? q.given ?? [] : [];
  const [lines, setLines] = useState<{ text: string; v: LineVerdict }[]>(() => given.map((g) => ({ text: g, v: a.kind === 'rule' ? checkRuleLine(a, g) : { status: 'stage' as const } })));
  const [draft, setDraft] = useState('');
  const [mapX, setMapX] = useState('');
  const [mapY, setMapY] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [rung, setRung] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [slips, setSlips] = useState<SlipId[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [coachReply, setCoachReply] = useState<{ text: string | null; pending: boolean }>({ text: null, pending: false });
  const [aiCalls, setAiCalls] = useState(0);
  const [stepsPreview, setStepsPreview] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [ask, setAsk] = useState('');
  const [askReply, setAskReply] = useState<{ text: string | null; pending: boolean }>({ text: null, pending: false });

  const learn = mode === 'learn';
  const usedSolution = rung >= 4;
  const stagesDone = lines.filter((l) => l.v.status === 'stage').reduce((m, l) => Math.max(m, (l.v.stage ?? -1) + 1), 0);

  const currentInput = (): AnswerInput => {
    switch (a.kind) {
      case 'mapping': return { x: mapX, y: mapY };
      case 'steps': return steps;
      case 'choice': return choice ?? -1;
      default: return draft;
    }
  };

  const studentWork = (): string => {
    if (a.kind === 'rule' && learn) return [...lines.map((l) => l.text), draft].filter(Boolean).join('\n');
    return inputText(q, currentInput());
  };

  // A marked line of working counts towards the method mark; one started for the student does not.
  const working = lines.slice(given.length).map((l) => l.text);
  const first = (v: Verdict, input: AnswerInput) => {
    if (answered.current) return;
    answered.current = true;
    onFirst?.({ verdict: v, working, hints: Math.max(rung, given.length ? 1 : 0), opened: usedSolution, response: inputText(q, input), seconds: Math.round((Date.now() - openedAt.current) / 1000) });
  };

  const result = (v: Verdict, input: AnswerInput, tries: number, slipList: SlipId[]): QuestionResult => ({
    working, correct: v.ok, firstTry: v.ok && tries === 1 && rung === 0, attempts: tries, hints: rung, usedSolution, slips: slipList, verdict: v, input, studentText: inputText(q, input),
  });

  const askCoach = async (v: Verdict, work: string) => {
    if (!coach || !ai.status.live || aiCalls >= 2 || v.ok) return;
    setAiCalls((n) => n + 1);
    setCoachReply({ text: null, pending: true });
    const slip = !v.ok && v.kind === 'slip' ? SLIPS[v.slip] : null;
    const reply = await ai.call({
      role: 'coach',
      question: q.prompt,
      solution: q.solution.map((s) => s.step),
      answer: answerText(q),
      slip: slip ? { name: slip.name, preset: slip.coach } : undefined,
      student: work,
      verdict: slip ? `Matches the known slip: ${slip.name}` : 'Not equivalent to the answer or to any correct step',
    });
    setCoachReply({ text: reply?.text ?? null, pending: false });
  };

  const submit = () => {
    setNote(null);
    if (mode === 'test') {
      const input = currentInput();
      const v = checkAnswer(q, input);
      if (!v.ok && v.kind === 'unreadable') { setNote(v.note); return; }
      setSubmitted(true);
      playSfx('press');
      first(v, input);
      onDone(result(v, input, 1, !v.ok && v.kind === 'slip' ? [v.slip] : []));
      return;
    }
    let v: Verdict;
    let input: AnswerInput = currentInput();
    if (a.kind === 'rule') {
      const lv = checkNextLine(a, lines, draft);
      if (lv.status === 'unreadable') { setNote(lv.note ?? 'I could not read that line.'); return; }
      setLines((ls) => [...ls, { text: draft, v: lv }]);
      input = draft;
      setDraft('');
      if (lv.status === 'stage') { playSfx('check'); setVerdict(null); return; }
      // The same mistake written another way is one mistake, not two.
      if (lv.status === 'carried') { setNote('That line follows from the one before, so the slip is further up. Change the line where it started.'); return; }
      v = lv.status === 'final' ? { ok: true } : lv.status === 'slip' ? { ok: false, kind: 'slip', slip: lv.slip!, also: lv.also } : { ok: false, kind: 'wrong' };
    } else {
      v = checkAnswer(q, input);
      if (!v.ok && v.kind === 'unreadable') { setNote(v.note); return; }
    }
    first(v, input);
    const tries = attempts + 1;
    setAttempts(tries);
    setVerdict(v);
    if (a.kind === 'steps') {
      const m = compose(input as Step[]);
      setStepsPreview(a.family === 'generic' ? mappingText(m) : ruleText(imageOf(a.family, m)));
    }
    const nextSlips = !v.ok && v.kind === 'slip' ? [...slips, v.slip] : slips;
    setSlips(nextSlips);
    if (v.ok) {
      setSolved(true);
      playSfx('correct');
    } else {
      playSfx('wrong');
      void askCoach(v, a.kind === 'rule' ? [...lines.map((l) => l.text), String(input)].join('\n') : inputText(q, input));
    }
  };

  const finish = () => {
    const input = currentInput();
    const v = verdict ?? checkAnswer(q, input);
    onDone(result(solved ? { ok: true } : v, input, Math.max(1, attempts), slips));
  };

  const sendAsk = async () => {
    if (!ask.trim()) return;
    setAskReply({ text: null, pending: true });
    const reply = await ai.call({ role: 'ask', question: q.prompt, solution: q.solution.map((s) => s.step), answer: answerText(q), student: ask.trim(), extra: { work: studentWork() } });
    setAskReply({ text: reply?.text ?? 'The Coach could not answer just now. The hints below still work.', pending: false });
  };

  /** Tests: keep a line of working. It is not marked until the end, and can only help. */
  const keepLine = () => {
    if (a.kind !== 'rule' || !draft.trim()) return;
    const v = checkRuleLine(a, draft);
    if (v.status === 'unreadable') { setNote(v.note ?? 'I could not read that line.'); return; }
    setNote(null);
    setLines((ls) => [...ls, { text: draft, v }]);
    setDraft('');
  };
  const takesWorking = mode === 'test' && a.kind === 'rule' && q.marks >= 2;

  const repeatSlip = slips.find((s, i) => slips.indexOf(s) !== i);
  const locked = solved || submitted;

  // ------------------------------------------------------------ answer area
  let answerArea;
  if (a.kind === 'rule') {
    answerArea = (
      <div className="working">
        {learn && lines.length > 0 && (
          <ol className="working-lines">
            {lines.map((l, i) => (
              <li key={i} className={`working-line is-${l.v.status} ${i < given.length ? 'is-given' : ''}`}>
                <span className="working-math"><TexMath src={l.text.includes('=') ? l.text : `${(l.v.status === 'stage' && a.stages[l.v.stage ?? -1]?.lhs) || lhs} = ${l.text}`} /></span>
                <span className="working-verdict">
                  {i < given.length ? 'Started for you' : <>{l.v.status === 'final' || l.v.status === 'stage' ? <Check aria-hidden="true" /> : <XIcon aria-hidden="true" />} {STATUS_LABEL[l.v.status]}{l.v.status === 'stage' && l.v.note ? ` ${l.v.note}` : ''}{l.v.status === 'slip' && l.v.slip ? `: ${SLIPS[l.v.slip].name.toLowerCase()}` : ''}</>}
                </span>
              </li>
            ))}
          </ol>
        )}
        {!locked && (
          <MathInput
            kind="rule"
            label={learn ? 'Next line of working' : 'Your answer'}
            prefix={<><TexMath src={lhs} /> =</>}
            previewLhs={lhs}
            placeholder={calculus ? (lhs === 'y' ? 'e.g. 3x - 2' : 'e.g. 6x(x^2 + 1)^2') : undefined}
            value={draft}
            onChange={setDraft}
            onEnter={submit}
            autoFocus={false}
            extraKeys={calculus ? CALCULUS_KEYS : q.prompt.includes('f(x)') ? [{ label: 'f( )', insert: 'f()', back: 1, aria: 'f of' }] : []}
          />
        )}
        {takesWorking && lines.length > 0 && (
          <ol className="working-lines">
            {lines.map((l, i) => <li key={i} className="working-line is-kept"><span className="working-math"><TexMath src={l.text.includes('=') ? l.text : `${lhs} = ${l.text}`} /></span><span className="working-verdict">Working</span></li>)}
          </ol>
        )}
        {takesWorking && !locked && <p className="fine working-help">Two marks: one is for method. A correct line of working can keep it even if the final answer slips.</p>}
        {learn && !locked && <p className="fine working-help">Press Enter to check each line. Every correct step gets a tick; the first wrong one gets named.</p>}
      </div>
    );
  } else if (a.kind === 'point' || a.kind === 'range' || a.kind === 'number') {
    answerArea = !locked ? <MathInput kind={a.kind} label="Your answer" value={draft} onChange={setDraft} onEnter={submit} extraKeys={calculus && a.kind === 'number' ? EXACT_KEYS : []} /> : <p className="answer-locked"><TexMath src={draft} /></p>;
  } else if (a.kind === 'mapping') {
    answerArea = (
      <div className="mapping-input">
        <span className="mapping-lead"><TexMath src="(x, y) →" /> (</span>
        <MathInput kind="expr" label="Image x-coordinate" value={mapX} onChange={setMapX} onEnter={submit} disabled={locked} showKeys={false} />
        <span>,</span>
        <MathInput kind="expr" label="Image y-coordinate" value={mapY} onChange={setMapY} onEnter={submit} disabled={locked} showKeys={false} />
        <span>)</span>
      </div>
    );
  } else if (a.kind === 'steps') {
    answerArea = <TransformBuilder steps={steps} onChange={(s) => { setSteps(s); setStepsPreview(null); }} disabled={locked} />;
  } else {
    answerArea = (
      <div className="choices" role="radiogroup" aria-label="Options">
        {a.options.map((opt, i) => (
          <label key={i} className={`choice ${choice === i ? 'is-picked' : ''} ${solved && i === a.correct ? 'is-right' : ''}`}>
            <input type="radio" name={`choice-${q.id}`} checked={choice === i} disabled={locked} onChange={() => setChoice(i)} />
            <span className="choice-letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
            <Rich text={opt} />
          </label>
        ))}
      </div>
    );
  }

  // ------------------------------------------------------------ hint ladder
  const nextStepRow = q.solution[Math.min(q.solution.length - 1, a.kind === 'rule' ? stagesDone + 1 : 1)] ?? q.solution[0];
  const hintPanel = learn && rung > 0 && (
    <div className="hint-panel">
      {rung >= 1 && <p><span className="hint-tag">Hint 1</span> <Rich text={q.hints[0]} /></p>}
      {rung >= 2 && <p><span className="hint-tag">Hint 2</span> <Rich text={q.hints[1]} /></p>}
      {rung >= 3 && rung < 4 && nextStepRow && <p><span className="hint-tag">Next step</span> <Rich text={nextStepRow.step} /> <span className="muted">· <Rich text={nextStepRow.why} /></span></p>}
      {rung >= 4 && (
        <div className="solution">
          <p className="hint-tag">Worked solution</p>
          <table className="step-table">
            <thead><tr><th scope="col">Step</th><th scope="col">Why</th></tr></thead>
            <tbody>{q.solution.map((s, i) => <tr key={i}><td><Rich text={s.step} /></td><td><Rich text={s.why} /></td></tr>)}</tbody>
          </table>
          {!solved && <p className="fine">This one will come back later as a Remix, so you get a fresh go.</p>}
        </div>
      )}
    </div>
  );
  const rungLabel = ['Hint', 'Another hint', 'Show the next step', 'Show the worked solution'][rung] ?? null;
  const solutionLocked = rung === 3 && attempts === 0;

  const graph = q.graph && learn ? (
    <Graph
      family={q.graph.family}
      map={solved || usedSolution ? q.graph.map : undefined}
      showParent={solved || usedSolution}
      points={(q.graph.points ?? []).map((p) => ({ at: p, label: pointText(p) }))}
      label={solved ? `The parent graph and its image` : `The graph of ${q.graph.family}`}
      className="qcard-graph"
    />
  ) : null;

  const slip = verdict && !verdict.ok && verdict.kind === 'slip' ? verdict.slip : null;
  const praise = a.kind === 'rule' ? RULE_PRAISE[ruleKind(a.lhs)] : PRAISE[a.kind];
  const notFollow = a.kind === 'rule' ? RULE_WRONG[ruleKind(a.lhs)] : '';

  return (
    <article className={`qcard ${solved ? 'is-solved' : ''}`} aria-label={label ?? 'Question'}>
      <header className="qcard-head">
        {label && <span className="qcard-label">{label}</span>}
        <span className="qcard-style">{q.exam === 1 ? 'Exam 1 style · no CAS' : 'Exam 2 style'}</span>
        {mode === 'test' && <span className="qcard-marks">{q.marks} {q.marks === 1 ? 'mark' : 'marks'}</span>}
      </header>
      <Rich as="p" className="qcard-prompt" text={q.prompt} />
      <div className={`qcard-body ${graph ? 'has-graph' : ''}`}>
        <div className="qcard-answer">{answerArea}</div>
        {graph}
      </div>
      {note && <p className="qcard-note" role="status">{note}</p>}

      {learn && verdict && !verdict.ok && !solved && (
        <PartNote who="Coach" tone="slip" live={coachReply.text} pending={coachReply.pending} context={`${q.prompt}\nStudent: ${studentWork()}`}>
          {slip ? (
            <>
              <p className="part-lead">{SLIPS[slip].name}.{!verdict.ok && verdict.note ? ` ${verdict.note}` : ''}</p>
              <Rich as="p" text={SLIPS[slip].coach} />
              <SlipCause slip={slip} />
            </>
          ) : (
            <p>{!verdict.ok && verdict.note ? verdict.note : a.kind === 'rule' ? notFollow : 'Not quite. Check each part against the question, or take a hint.'}</p>
          )}
          {stepsPreview && <p className="steps-preview">Your steps give <TexMath src={stepsPreview} />.</p>}
        </PartNote>
      )}
      {learn && repeatSlip && !solved && <SlipFix slip={repeatSlip} />}
      {hintPanel}

      {learn && solved && (
        <PartNote who="Coach" tone="good" context={q.prompt}>
          <p className="part-lead"><Check aria-hidden="true" /> {praise}{slips.length > 0 ? ` And you fixed the slip: ${SLIPS[slips[slips.length - 1]].name.toLowerCase()}.` : attempts === 1 && rung === 0 ? ' First try.' : ''}</p>
          {stepsPreview && <p className="steps-preview">Your steps give <TexMath src={stepsPreview} />.</p>}
        </PartNote>
      )}

      {learn && askOpen && ai.status.live && (
        <div className="ask-box">
          <MathInput kind="expr" label="Ask the Coach about this question" value={ask} onChange={setAsk} onEnter={() => void sendAsk()} showKeys={false} />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void sendAsk()} disabled={askReply.pending}>Ask</button>
          {askReply.pending && <p className="fine">The Coach is thinking…</p>}
          {askReply.text && <AiNote text={askReply.text} who="Coach" context={`${q.prompt}\nAsked: ${ask}`} />}
        </div>
      )}

      <footer className="qcard-actions">
        {mode === 'test' && !submitted && <button type="button" className="btn btn-primary" data-sfx="none" onClick={submit}>Save answer</button>}
        {takesWorking && !submitted && <button type="button" className="btn btn-ghost btn-sm" disabled={!draft.trim()} onClick={keepLine}>Keep as working</button>}
        {mode === 'test' && submitted && <p className="muted qcard-saved"><Check aria-hidden="true" /> Answer saved</p>}
        {learn && !locked && <button type="button" className="btn btn-primary" data-sfx="none" onClick={submit}>{a.kind === 'rule' ? 'Check line' : 'Check'}</button>}
        {learn && (solved || usedSolution) && <button type="button" className="btn btn-primary" onClick={finish}>{doneLabel}</button>}
        {learn && !solved && rungLabel && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={solutionLocked} onClick={() => setRung((r) => Math.min(4, r + 1))} title={solutionLocked ? 'Have a go first: the worked solution opens after one attempt.' : undefined}>
            <Lightbulb aria-hidden="true" /> {rungLabel}{rung < 4 ? ` (${rung + 1} of 4)` : ''}
          </button>
        )}
        {learn && solutionLocked && <span className="fine">Have a go first. The worked solution opens after one attempt.</span>}
        {learn && onRemix && <button type="button" className="btn btn-ghost btn-sm" onClick={onRemix}><Shuffle aria-hidden="true" /> Remix</button>}
        {learn && coach && ai.status.live && !askOpen && !solved && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAskOpen(true)}><MessageCircleQuestion aria-hidden="true" /> Ask about this question</button>}
      </footer>
    </article>
  );
}
