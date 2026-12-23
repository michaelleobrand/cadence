// Liner notes: each track's key rule, the student's own explanation and their personal
// slips with the fix. Editable, and printable as an Exam 2 bound reference.
import { Link } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { RECORD_CONTENT } from '../content/records';
import { SLIPS } from '../content/slips';
import type { SlipId } from '../content/types';
import { useCourseState } from '../state/CourseProvider';
import { Rich } from '../components/MathView';

export function LinerNotes() {
  const { state, dispatch, now } = useCourseState();
  return (
    <div className="page course-page liner-notes">
      <header className="course-head no-print">
        <Link className="back-link" to="/courses/methods"><ArrowLeft aria-hidden="true" /> Mathematical Methods</Link>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}><Printer aria-hidden="true" /> Print my bound reference</button>
      </header>
      <h1 className="page-title">Liner notes</h1>
      <p className="record-sub">Your words, the key rules and your own slips, record by record, ready for the bound reference you can take into Exam 2. Edit anything.</p>
      {Object.values(RECORD_CONTENT).map((rec) => (
      <section key={rec.id} className="liner-record">
      <h2 className="liner-record-title">Record {rec.number} · {rec.title}</h2>
      {rec.tracks.map((t) => {
        const p = state.lessons[t.id];
        const mine = [...new Set(state.events.flatMap((e): SlipId[] => (e.track === t.id && e.slip ? [e.slip] : [])))];
        return (
          <section key={t.id} className="liner">
            <h3 className="liner-title">A{t.number} · {t.title}</h3>
            <div className="liner-rule"><span className="hint-tag">Key rule</span> <Rich text={t.learn.rule} /></div>
            <div className="liner-words">
              <span className="hint-tag">In my words</span>
              {p.note !== undefined || p.done ? (
                <textarea className="note-edit" rows={3} value={p.note ?? ''} placeholder="Add your own explanation…" aria-label={`My explanation for ${t.title}`} onChange={(e) => dispatch({ type: 'note', track: t.id, note: e.target.value, now: now() })} />
              ) : (
                <p className="fine">Play the track to add your own explanation.</p>
              )}
            </div>
            {mine.length > 0 && (
              <div className="liner-slips">
                <span className="hint-tag">My slips and the fix</span>
                <ul>
                  {mine.map((s) => (
                    <li key={s}>
                      <strong>{SLIPS[s].name}.</strong> <Rich text={SLIPS[s].fix.right} /> <span className="muted"><Rich text={SLIPS[s].fix.note} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      })}
      </section>
      ))}
      <p className="fine no-print">VCAA allows one bound reference in Mathematical Methods Exam 2. Check your school's rules on what it may contain.</p>
    </div>
  );
}
