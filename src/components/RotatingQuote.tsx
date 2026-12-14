import { useEffect, useRef, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { pickQuote } from '../content/quotePicker';
import type { QuoteMood } from '../content/quotes';

/**
 * A quote from someone worth listening to. A new one arrives when the moment changes
 * (start, pause, break, finished), every few minutes while you work, or on request.
 * It is never announced to screen readers on its own, so it can't interrupt.
 */
export function RotatingQuote({ moods, moodKey, rotateMs }: { moods: QuoteMood[]; moodKey: string; rotateMs: number | null }) {
  const moodsRef = useRef(moods);
  moodsRef.current = moods;
  const [quote, setQuote] = useState(() => pickQuote(moods));
  const shownKey = useRef(moodKey);
  const next = () => setQuote((q) => pickQuote(moodsRef.current, q.id));

  useEffect(() => {
    if (shownKey.current === moodKey) return;
    shownKey.current = moodKey;
    next();
  }, [moodKey]);
  useEffect(() => {
    if (!rotateMs) return;
    const id = window.setInterval(next, rotateMs);
    return () => window.clearInterval(id);
  }, [rotateMs, moodKey]);

  const len = quote.text.length;
  const size = len <= 64 ? 's' : len <= 112 ? 'm' : 'l';
  return (
    <figure className="focus-quote" data-size={size}>
      <span className="quote-rule" aria-hidden="true" />
      <div className="quote-body" key={quote.id}>
        <blockquote>“{quote.text}”</blockquote>
        <figcaption title={quote.source}>
          <span className="quote-author">{quote.author}</span>
          <span className="quote-role">{quote.role}</span>
        </figcaption>
      </div>
      <span className="quote-rule" aria-hidden="true" />
      <button type="button" className="quote-next" onClick={next} aria-label="Show another quote" title="Another quote">
        <Shuffle aria-hidden="true" strokeWidth={1.7} />
      </button>
    </figure>
  );
}
