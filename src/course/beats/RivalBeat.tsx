// Beat 5: the Rival shows a confident solution with exactly one slip from the examiner
// reports. Find the line, name the slip, and the Rival concedes and says what it costs.
import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { TrackContent } from '../content/types';
import { SLIPS } from '../content/slips';
import { Rich } from '../components/MathView';
import { PartNote } from '../components/Feedback';
import { useAi } from '../ai/client';
import { useCourseState } from '../state/CourseProvider';
import { playSfx } from '../../audio/sfx';

export function RivalBeat({ track, onNext }: { track: TrackContent; onNext: () => void }) {
  const ai = useAi();
  const { dispatch, now } = useCourseState();
  const r = track.rival;
  const names = useMemo(() => {
    const opts = [...r.options];
    // A fixed shuffle per track so the right name is not always first.
    return track.number % 2 ? [opts[1], opts[0], opts[2]] : [opts[2], opts[0], opts[1]];
  }, [r.options, track.number]);
  const [narrow, setNarrow] = useState(false);
  const [lineTries, setLineTries] = useState<number[]>([]);
  const [found, setFound] = useState(false);
  const [nameTries, setNameTries] = useState<string[]>([]);
  const [named, setNamed] = useState(false);
  const [live, setLive] = useState<{ text: string | null; pending: boolean }>({ text: null, pending: false });

  const pair = r.slipLine > 0 ? [r.slipLine - 1, r.slipLine] : [r.slipLine, r.slipLine + 1];

  const tapLine = (i: number) => {
    if (found) return;
    if (i === r.slipLine) { setFound(true); playSfx('correct'); return; }
    setLineTries((t) => [...t, i]);
    playSfx('wrong');
  };

  const pickName = async (slip: string) => {
    if (named) return;
    const wrong = slip !== r.slip;
    const tries = wrong ? [...nameTries, slip] : nameTries;
    if (wrong) {
      setNameTries(tries);
      playSfx('wrong');
      if (tries.length < r.options.length - 1) return; // one more go, then the Rival owns up anyway
    } else {
      playSfx('correct');
    }
    setNamed(true);
    const clean = lineTries.length === 0 && tries.length === 0 && !wrong;
    dispatch({ type: 'attempt', attempt: { at: now(), track: track.id, template: `rival-${track.id}`, mode: 'practice', correct: !wrong, firstTry: clean && !narrow, hints: narrow ? 1 : 0 } });
    if (ai.status.live) {
      setLive({ text: null, pending: true });
      const reply = await ai.call({ role: 'rival', question: r.question, solution: [...r.lines.slice(0, r.slipLine), r.fixLine], slip: { name: SLIPS[r.slip].name, preset: r.concession }, extra: { wrongLine: r.lines[r.slipLine], examiner: SLIPS[r.slip].examiner } });
      setLive({ text: reply?.text ?? null, pending: false });
    }
  };

  return (
    <section className="beat-panel rival">
      <h2 className="beat-title">Catch the slip</h2>
      <p className="beat-sub muted">The Rival had a go at this exam question and sounds very sure of itself. One line has a slip examiners see every year. Tap it.</p>
      <div className="rival-card">
        <p className="part-who">Rival</p>
        <Rich as="p" className="rival-q" text={r.question} />
        <ol className="rival-lines">
          {r.lines.map((line, i) => {
            const wrongTap = lineTries.includes(i);
            const isSlip = found && i === r.slipLine;
            const dim = narrow && !found && !pair.includes(i);
            return (
              <li key={i}>
                <button type="button" className={`rival-line ${isSlip ? 'is-slip' : ''} ${wrongTap ? 'is-cleared' : ''} ${dim ? 'is-dim' : ''}`} onClick={() => tapLine(i)} disabled={found || wrongTap} data-sfx="none" aria-label={`Line ${i + 1}`}>
                  <span className="rival-n" aria-hidden="true">{i + 1}</span>
                  <Rich text={line} />
                  {wrongTap && <span className="rival-ok">This line is fine</span>}
                </button>
              </li>
            );
          })}
        </ol>
        {!found && !narrow && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNarrow(true)}><Search aria-hidden="true" /> Narrow it down</button>}
        {!found && narrow && <p className="fine">The slip is in line {pair[0] + 1} or line {pair[1] + 1}.</p>}
      </div>

      {found && !named && (
        <div className="name-slip">
          <p className="part-lead"><Check aria-hidden="true" /> Line {r.slipLine + 1} it is. Now name the slip.</p>
          <div className="choices">
            {names.map((s) => (
              <button key={s} type="button" className={`choice choice-btn ${nameTries.includes(s) ? 'is-cleared' : ''}`} onClick={() => void pickName(s)} disabled={nameTries.includes(s)} data-sfx="none">{SLIPS[s].name}</button>
            ))}
          </div>
          {nameTries.length > 0 && <p className="fine">Not that one. Look at what the line does to x.</p>}
        </div>
      )}

      {named && (
        <PartNote who="Rival" tone="slip" live={live.text} pending={live.pending} context={`${r.question}\nRival line: ${r.lines[r.slipLine]}`}>
          <p className="part-lead">{SLIPS[r.slip].name}.</p>
          <Rich as="p" text={r.concession} />
          <p className="rival-fix"><span className="hint-tag">The fix</span> <Rich text={r.fixLine} /></p>
        </PartNote>
      )}
      {named && (
        <div className="beat-actions">
          <button type="button" className="btn btn-primary" onClick={onNext}>Next: teach it back</button>
        </div>
      )}
    </section>
  );
}
