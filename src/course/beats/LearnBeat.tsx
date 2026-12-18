// Beat 3: one key idea and one worked example, laid out as Step and Why. "Why this
// step?" is a tap, not a requirement: forcing explanations of every step reduced the
// benefit of worked examples in maths.
import { useState } from 'react';
import { HelpCircle, NotebookPen } from 'lucide-react';
import type { TrackContent } from '../content/types';
import { Rich } from '../components/MathView';
import { PartNote } from '../components/Feedback';
import { useAi } from '../ai/client';

export function LearnBeat({ track, onNext }: { track: TrackContent; onNext: () => void }) {
  const ai = useAi();
  const [open, setOpen] = useState<Record<number, { text: string | null; pending: boolean }>>({});
  const ex = track.learn.example;

  const why = async (i: number) => {
    if (open[i]) { setOpen((o) => { const n = { ...o }; delete n[i]; return n; }); return; }
    setOpen((o) => ({ ...o, [i]: { text: null, pending: ai.status.live } }));
    if (!ai.status.live) return;
    const step = ex.steps[i];
    const reply = await ai.call({ role: 'why', question: ex.question, solution: ex.steps.map((s) => s.step), extra: { step: step.step, reason: step.why, more: step.deeper ?? '' } });
    setOpen((o) => ({ ...o, [i]: { text: reply?.text ?? null, pending: false } }));
  };

  return (
    <section className="beat-panel learn">
      <h2 className="beat-title">The key idea</h2>
      <Rich as="p" className="key-idea" text={track.learn.keyIdea} />
      <p className="liner-chip"><NotebookPen aria-hidden="true" /> Goes in your liner notes: <Rich text={track.learn.rule} /></p>

      <h3 className="card-title-sm">Worked example</h3>
      <Rich as="p" className="example-q" text={ex.question} />
      <table className="step-table">
        <thead><tr><th scope="col">Step</th><th scope="col">Why</th></tr></thead>
        <tbody>
          {ex.steps.map((s, i) => (
            <tr key={i}>
              <td><Rich text={s.step} /></td>
              <td>
                <Rich text={s.why} />
                {(s.deeper || ai.status.live) && (
                  <button type="button" className="link-quiet why-btn" aria-expanded={!!open[i]} onClick={() => void why(i)}>
                    <HelpCircle aria-hidden="true" /> {open[i] ? 'Hide' : 'Why this step?'}
                  </button>
                )}
                {open[i] && (
                  <PartNote who="Coach" live={open[i].text} pending={open[i].pending} context={`${ex.question}\nStep: ${s.step}`}>
                    {s.deeper ? <Rich as="p" text={s.deeper} /> : <p className="muted">{open[i].pending ? '' : 'The short reason above is the key point.'}</p>}
                  </PartNote>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="beat-actions">
        <button type="button" className="btn btn-primary" onClick={onNext}>Next: practise</button>
      </div>
    </section>
  );
}
