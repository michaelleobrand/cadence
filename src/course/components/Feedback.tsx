import { useState, type ReactNode } from 'react';
import { Flag, Sparkles } from 'lucide-react';
import { Rich } from './MathView';
import { useAi } from '../ai/client';
import { Link } from 'react-router-dom';
import { KIND_WORDS, SLIPS, slipKind } from '../content/slips';
import { SKILL_BY_ID } from '../content/curriculum';
import { isTrackId, trackPath } from '../content/ids';
import type { SlipId } from '../content/types';
import type { TutorAsk } from '../tutor/ask';

/** For a student who may be in trouble. Cadence's own words, so it carries no AI label. */
export const CareNote = ({ text }: { text: string }) => <div className="care-note" role="status"><p>{text}</p></div>;

/** A message written by the AI: always labelled, always reportable. */
export function AiNote({ text, who, ask }: { text: string; who: string; ask: TutorAsk }) {
  const { report } = useAi();
  const [reported, setReported] = useState<'idle' | 'sent' | 'failed'>('idle');
  return (
    <div className="ai-note">
      <div className="ai-note-head">
        <span className="ai-mark"><Sparkles aria-hidden="true" /> AI · {who}</span>
        {reported === 'idle' ? (
          <button type="button" className="link-quiet ai-report" onClick={async () => setReported((await report(text, ask)) ? 'sent' : 'failed')}>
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
export function PartNote({ who, children, tone = 'neutral', live, pending }: { who: string; children: ReactNode; tone?: 'neutral' | 'good' | 'slip'; live?: { text: string; ask: TutorAsk } | null; pending?: boolean }) {
  return (
    <div className={`part-note is-${tone}`}>
      <p className="part-who">{who}</p>
      <div className="part-body">{children}</div>
      {pending && <p className="fine part-pending" aria-live="polite">{who} is reading your working…</p>}
      {live && <AiNote text={live.text} who={who} ask={live.ask} />}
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

/** Says what sort of slip it was and, when an earlier skill is the cause, names it. */
export function SlipCause({ slip }: { slip: SlipId }) {
  const kind = slipKind(slip);
  const cause = SLIPS[slip].cause;
  const skill = cause ? SKILL_BY_ID[cause] : undefined;
  const track = skill?.track;
  return (
    <p className={`slip-cause is-${kind}`}>
      <span className="slip-cause-kind">{KIND_WORDS[kind]}</span>
      {skill && (
        <span className="slip-cause-skill">
          {' '}This comes from {track && isTrackId(track) ? <Link to={trackPath(track)}>{skill.title}</Link> : <strong>{skill.title}</strong>}
          {skill.unit === '1/2' || !track ? ', usually met in Units 1 and 2.' : '.'}
        </span>
      )}
    </p>
  );
}
