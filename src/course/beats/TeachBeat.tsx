// Beat 6: explain the idea to the Classmate. The engine checks which key points the
// explanation covers; the Classmate asks one follow-up aimed at the first missing point,
// and the explanation becomes the student's liner note, in their own words.
import { useState } from 'react';
import { Check } from 'lucide-react';
import type { TrackContent } from '../content/types';
import { Rich } from '../components/MathView';
import { AiNote, CareNote, PartNote } from '../components/Feedback';
import { useAi } from '../ai/client';
import { CARE_MESSAGE, needsCare } from '../tutor/care';
import { useCourseState } from '../state/CourseProvider';
import { playSfx } from '../../audio/sfx';

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function TeachBeat({ track, onNext }: { track: TrackContent; onNext: () => void }) {
  const { state, dispatch, now } = useCourseState();
  const ai = useAi();
  const t = track.teach;
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'write' | 'followup' | 'note'>('write');
  const [answer, setAnswer] = useState('');
  const [follow, setFollow] = useState<{ preset: string; live: string | null; pending: boolean } | null>(null);
  const [note, setNote] = useState(state.lessons[track.id].note ?? '');
  const [tidy, setTidy] = useState<{ text: string | null; pending: boolean }>({ text: null, pending: false });
  const [nudge, setNudge] = useState<string | null>(null);
  const [care, setCare] = useState(false);

  const missing = (s: string) => t.points.filter((p) => !p.test.test(s.replace(/\$/g, '')));

  const tidyUp = async (all: string) => {
    if (!ai.status.live) return;
    setTidy({ text: null, pending: true });
    const reply = await ai.call({ part: 'tidy', track: track.id, student: all });
    setTidy({ text: reply?.text ?? null, pending: false });
  };

  const explain = async () => {
    setCare(needsCare(text));
    if (needsCare(text)) return;
    if (wordCount(text) < 8) { setNudge('Two or three sentences, in your own words. It does not need to be perfect.'); return; }
    setNudge(null);
    const gaps = missing(text);
    if (gaps.length === 0) {
      playSfx('correct');
      setNote(text.trim());
      setPhase('note');
      void tidyUp(text.trim());
      return;
    }
    setPhase('followup');
    setFollow({ preset: gaps[0].followUp, live: null, pending: ai.status.live });
    if (ai.status.live) {
      const reply = await ai.call({ part: 'followup', track: track.id, student: text.trim() });
      setFollow({ preset: gaps[0].followUp, live: reply?.text ?? null, pending: false });
    }
  };

  const afterFollowUp = () => {
    setCare(needsCare(answer));
    if (needsCare(answer)) return;
    const all = `${text.trim()} ${answer.trim()}`.trim();
    setNote(all);
    setPhase('note');
    if (missing(all).length === 0) playSfx('correct');
    void tidyUp(all);
  };

  const save = () => {
    dispatch({ type: 'note', track: track.id, note: note.trim(), now: now() });
    onNext();
  };

  return (
    <section className="beat-panel teach">
      <h2 className="beat-title">Teach it back</h2>
      <div className="classmate">
        <p className="part-who">Classmate</p>
        <Rich as="p" text={t.prompt} />
      </div>
      {care && <CareNote text={CARE_MESSAGE} />}
      {phase === 'write' && (
        <>
          <label className="field teach-field">
            <span className="sr-only">Your explanation</span>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Explain it like you would to a friend…" />
          </label>
          {nudge && <p className="qcard-note" role="status">{nudge}</p>}
          <div className="beat-actions">
            <button type="button" className="btn btn-ghost" onClick={() => { setNote(''); onNext(); }}>Skip for now</button>
            <button type="button" className="btn btn-primary" onClick={() => void explain()}>Explain</button>
          </div>
        </>
      )}
      {phase === 'followup' && follow && (
        <>
          <blockquote className="your-words">{text}</blockquote>
          <PartNote who="Classmate" live={follow.live ? { text: follow.live, ask: { part: 'followup', track: track.id, student: text.trim() } } : null} pending={follow.pending}>
            {!follow.live && <Rich as="p" text={follow.preset} />}
            {follow.live && <p className="muted fine">The Classmate's question is below.</p>}
          </PartNote>
          <label className="field teach-field">
            <span className="sr-only">Your answer to the Classmate</span>
            <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer the Classmate…" />
          </label>
          <div className="beat-actions">
            <button type="button" className="btn btn-primary" onClick={afterFollowUp}>{answer.trim() ? 'Answer' : 'Leave it there'}</button>
          </div>
        </>
      )}
      {phase === 'note' && (
        <>
          <p className="part-lead"><Check aria-hidden="true" /> {missing(note).length === 0 ? 'The Classmate gets it now.' : 'Good start. Compare it with the model answer and add what is missing.'}</p>
          <div className="note-compare">
            <div>
              <p className="hint-tag">Your liner note (edit it if you like)</p>
              <textarea className="note-edit" rows={5} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Your liner note" />
              {tidy.pending && <p className="fine">The Classmate is tidying your note…</p>}
              {tidy.text && (
                <div className="tidy">
                  <AiNote text={tidy.text} who="Classmate" ask={{ part: 'tidy', track: track.id, student: note }} />
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setNote(tidy.text!)}>Use the tidied version</button>
                </div>
              )}
            </div>
            <div>
              <p className="hint-tag">How a full-marks answer might say it</p>
              <Rich as="p" className="model-answer" text={t.model} />
            </div>
          </div>
          <div className="beat-actions">
            <button type="button" className="btn btn-primary" onClick={save}>Save note · Next: exam check</button>
          </div>
        </>
      )}
    </section>
  );
}
