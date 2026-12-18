import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const figRef = useRef<HTMLElement>(null);
  const [quote, setQuote] = useState(() => pickQuote(moods));
  const shownKey = useRef(moodKey);

  // Fitting: on the Study page the quote gets whatever height the cards leave (its parent
  // is a flexible "room"). If the quote doesn't fit, it first sets smaller, then swaps for
  // a shorter quote, and finally steps aside; when the room grows again it starts over.
  const [room, setRoom] = useState<number | null>(null);
  const [fit, setFit] = useState<'normal' | 'compact' | 'hidden'>('normal');
  const fitAt = useRef(0);
  const maxLen = useRef(Infinity);
  useLayoutEffect(() => {
    const parent = figRef.current?.parentElement;
    if (!parent) return;
    const measure = () => setRoom(getComputedStyle(parent).flexGrow === '0' ? null : parent.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const fig = figRef.current;
    if (!fig) return;
    if (room === null) { if (fit !== 'normal') setFit('normal'); maxLen.current = Infinity; return; }
    if (fit !== 'normal' && room > fitAt.current + 32) { fitAt.current = 0; maxLen.current = Infinity; setFit('normal'); return; }
    if (fit === 'hidden' || fig.offsetHeight <= room) return;
    fitAt.current = room;
    if (fit === 'normal') { setFit('compact'); return; }
    if (quote.text.length > 70) { maxLen.current = 70; setQuote((q) => pickQuote(moodsRef.current, q.id, { maxLength: 70 })); return; }
    setFit('hidden');
  }, [room, fit, quote]);

  const next = () => setQuote((q) => pickQuote(moodsRef.current, q.id, { maxLength: maxLen.current }));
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
    <figure className="focus-quote" data-size={size} data-fit={fit} ref={figRef} hidden={fit === 'hidden'}>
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
