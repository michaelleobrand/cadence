import { useState, type ReactNode } from 'react';
import { Flag, Sparkles } from 'lucide-react';
import { Rich } from './MathView';
import { useAi } from '../ai/client';
import { SLIPS } from '../content/slips';
import type { SlipId } from '../content/types';

/** A message written by the AI: always labelled, always reportable. */
export function AiNote({ text, who, context }: { text: string; who: string; context: string }) {
  const { report } = useAi();
  const [reported, setReported] = useState<'idle' | 'sent' | 'failed'>('idle');
  return (
    <div className="ai-note">
      <div className="ai-note-head">
        <span className="ai-mark"><Sparkles aria-hidden="true" /> AI · {who}</span>
        {reported === 'idle' ? (
          <button type="button" className="link-quiet ai-report" onClick={async () => setReported((await report(text, context)) ? 'sent' : 'failed')}>
            <Flag aria-hidden="true" /> Report
          </button>
        ) : (
          <span className="fine">{reported === 'sent' ? 'Thanks. Reported for review.' : 'Could not send the report. Try again later.'}</span>
        )}
      </div>
      <Rich as="p" text={text} />
      <p className="fine ai-caveat">AI can make mistakes. Your teacher's method comes first.</p>
    </div>
  );
}

/** A spoken part (Coach, Rival, Classmate, Examiner) with preset text and an optional live reply. */
export function PartNote({ who, children, tone = 'neutral', live, pending, context }: { who: string; children: ReactNode; tone?: 'neutral' | 'good' | 'slip'; live?: string | null; pending?: boolean; context: string }) {
  return (
    <div className={`part-note is-${tone}`}>
      <p className="part-who">{who}</p>
      <div className="part-body">{children}</div>
      {pending && <p className="fine part-pending" aria-live="polite">{who} is reading your working…</p>}
      {live && <AiNote text={live} who={who} context={context} />}
    </div>
  );
}

/** When the same slip happens twice, the Coach stops hinting and shows it side by side. */
export function SlipFix({ slip }: { slip: SlipId }) {
  const s = SLIPS[slip];
  return (
    <div className="slip-fix">
      <p className="slip-fix-title">Same slip twice, so here it is side by side</p>
      <div className="slip-fix-grid">
        <div className="slip-fix-wrong"><span className="slip-fix-tag">Slip</span><Rich text={s.fix.wrong} /></div>
        <div className="slip-fix-right"><span className="slip-fix-tag">Right</span><Rich text={s.fix.right} /></div>
      </div>
      <Rich as="p" className="slip-fix-note" text={s.fix.note} />
    </div>
  );
}
