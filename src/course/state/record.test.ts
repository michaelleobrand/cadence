import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../engine/check';
import { itemById } from '../learning/items';
import { follower } from './CourseProvider';
import { learnerFrom } from '../learning/learner';
import type { AnswerEvent } from '../learning/events';
import { answerEvent } from './record';
import { MAX_RESPONSE, readEvent } from './save';

const q = itemById('c1-linear')!.make(5);
const wrong = { ok: false, kind: 'slip', slip: 'omit-inner', also: ['inner-differentiated'] } as unknown as ReturnType<typeof checkAnswer>;
const o = { at: 1.8e12, seed: 5, track: 'chain-rule', mode: 'practice' } as const;

describe('recording an answer', () => {
  it('keeps what is needed to mark it again, and reads back unchanged', () => {
    const e = answerEvent(q, { verdict: wrong, response: '2x', hints: 1, seconds: 30, opened: false } as never, { ...o, confidence: 3 });
    expect(e).toMatchObject({ item: 'c1-linear', seed: 5, score: 0, hints: 1, response: '2x', seconds: 30, slip: 'omit-inner', confidence: 3 });
    expect(readEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
  });
  it('never stores an answer too long to read back', () => {
    const e = answerEvent(q, { verdict: wrong, response: 'x'.repeat(5000), hints: 0, seconds: -4, opened: false } as never, o);
    expect(e.response).toHaveLength(MAX_RESPONSE);
    expect(readEvent(e)).toEqual({ ...e, seconds: 0 });
  });
  it('gives every answer its own id, even in the same moment', () => {
    const ids = Array.from({ length: 200 }, () => answerEvent(q, { verdict: wrong, response: '', hints: 0, seconds: 1, opened: false } as never, o).id);
    expect(new Set(ids).size).toBe(200);
  });
});

describe('keeping beliefs in step with the log', () => {
  const events = Array.from({ length: 12 }, (_, i): AnswerEvent => ({ id: `e${String(i).padStart(3, '0')}`, at: 1.8e12 + i * 60_000, track: 'chain-rule', item: ['c1-linear', 'c2-trans', 'c3-root'][i % 3], seed: i, mode: 'practice', score: i % 4 ? 1 : 0, hints: 0 }));
  const plain = (l: ReturnType<typeof learnerFrom>) => JSON.stringify([l.count, [...l.skills], [...l.items], [...l.suspicions]]);
  it('gives the same result one answer at a time as all at once', () => {
    const f = follower(); let l = f([]);
    for (let i = 1; i <= events.length; i++) l = f(events.slice(0, i));
    expect(plain(l)).toBe(plain(learnerFrom(events)));
  });
  it('starts again when an earlier answer arrives from another tab, or the course is reset', () => {
    const f = follower(); f(events.filter((_, i) => i !== 3));
    expect(plain(f(events))).toBe(plain(learnerFrom(events)));
    expect(f([]).count).toBe(0);
  });
});
