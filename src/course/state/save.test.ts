import { describe, expect, it } from 'vitest';
import { TRACK_ORDER } from '../content/ids';
import type { AnswerEvent } from '../learning/events';
import { learnerFrom } from '../learning/learner';
import { type CourseState, courseReducer, initialCourse } from './course';
import { trackState } from './standing';
import { OLD_KEY, courseKey, tracksDone } from './key';
import { type Store, mergeCourse, openCourse, readEvent, readSave, saveCourse } from './save';

const NOW = Date.UTC(2027, 2, 1);
const event = (id: string, o: Partial<AnswerEvent> = {}): AnswerEvent => ({ id, at: NOW, track: 'chain-rule', item: 'c1-linear', seed: 5, mode: 'practice', score: 1, hints: 0, ...o });
const store = (start: Record<string, string> = {}): Store & { all: Map<string, string> } => {
  const all = new Map(Object.entries(start));
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => { all.set(k, v); }, removeItem: (k) => { all.delete(k); } };
};
const with_ = (...events: AnswerEvent[]): CourseState => events.reduce((s, e) => courseReducer(s, { type: 'answer', event: e }), initialCourse());

let x = 11; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
/** A course after a random run of things a student might do. */
function randomCourse(): CourseState {
  let s = initialCourse();
  for (let i = 0; i < 12; i++) {
    const track = pick(TRACK_ORDER); const now = NOW + Math.floor(rnd() * 50) * 1000;
    s = courseReducer(s, pick([
      { type: 'answer', event: event(`e${Math.floor(rnd() * 40)}`, { at: now, track, score: pick([0, 0.5, 1]) }) },
      { type: 'beat', track, beat: Math.floor(rnd() * 8), now },
      { type: 'note', track, note: `note ${Math.floor(rnd() * 9)}`, now },
      { type: 'exam', track, got: 2, of: 3, confidence: 2, now, prove: rnd() < 0.5, pass: rnd() < 0.5 },
      { type: 'checkpoint', record: 'transformations', result: { at: now, got: Math.floor(rnd() * 7), of: 6, perTrack: {} }, pass: 0.75 },
      { type: 'plan', plan: { examAt: null, minutes: [1, 2, 3, 4, 5, 6, Math.floor(rnd() * 60)] }, now },
    ] as const));
  }
  return s;
}
const same = (a: CourseState, b: CourseState) => expect(JSON.stringify(sorted(a))).toBe(JSON.stringify(sorted(b)));
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : typeof v === 'object' && v ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, w]) => [k, sorted(w)])) : v);

describe('reading a save', () => {
  it('gives back exactly what was saved', () => {
    for (let i = 0; i < 50; i++) { const s = randomCourse(); const r = readSave(JSON.stringify(s)); same(r.state, s); expect(r).toMatchObject({ dropped: 0, broken: false }); }
  });
  it('leaves out damaged answers, counts them, and keeps the rest', () => {
    const bad = [null, 3, {}, { ...event('a'), at: 'soon' }, { ...event('b'), score: 7 }, { ...event('c'), track: 'history' }, { ...event('d'), mode: 'cheat' }, { ...event('e'), seed: 1.5 }, { ...event('f'), hints: -1 }, { ...event('g'), at: 5 }];
    const r = readSave(JSON.stringify({ ...initialCourse(), events: [...bad, event('good')] }));
    expect(r.state.events.map((e) => e.id)).toEqual(['good']);
    expect(r.dropped).toBe(bad.length);
  });
  it('drops a mistake name it does not know without losing the answer', () => {
    expect(readEvent({ ...event('a'), score: 0, slip: 'toString', also: ['omit-inner', 'nope'] })).toEqual(event('a', { score: 0, also: ['omit-inner'] }));
  });
  it('says when a save cannot be read, and starts fresh', () => {
    for (const raw of ['not json', '[]', '7', '{"v":9}', 'null']) expect(readSave(raw)).toEqual({ state: initialCourse(), dropped: 0, broken: true });
    expect(readSave(null)).toEqual({ state: initialCourse(), dropped: 0, broken: false });
  });
  it('never throws, and always gives a course the engine can use, however the save is damaged', () => {
    const junk = [null, -1, 1e300, 'x', [], {}, true, [null], { at: {} }];
    const damage = (v: unknown, depth = 0): unknown => {
      if (rnd() < 0.06 && depth > 0) return pick(junk);
      if (Array.isArray(v)) return v.map((y) => damage(y, depth + 1));
      if (typeof v === 'object' && v) return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, k === 'v' ? y : damage(y, depth + 1)]));
      return v;
    };
    for (let i = 0; i < 300; i++) {
      const { state } = readSave(JSON.stringify(damage(randomCourse())));
      const l = learnerFrom(state.events);
      for (const t of TRACK_ORDER) expect(trackState(state, l, t, NOW)).toBeTypeOf('string');
      expect(state.settings.plan.minutes).toHaveLength(7);
    }
  });
});

describe('a save from the first version', () => {
  const v1 = {
    v: 1, withFocus: false, offsetDays: 3,
    tracks: { translations: { beat: 8, level: 2, pressedAt: NOW - 9e8, startedAt: NOW - 1e9, note: 'my words' }, 'chain-rule': { beat: 4, level: 1 } },
    soundcheck: { at: NOW, got: 4, of: 6, perTrack: {} }, checkpoint: { at: NOW, got: 5, of: 6, perTrack: {}, passed: true, best: 5 },
    attempts: [
      { at: NOW - 5000, track: 'chain-rule', template: 'c1-linear', mode: 'practice', correct: true, firstTry: true, hints: 0 },
      { at: NOW - 4000, track: 'chain-rule', template: 'c2-trans', mode: 'practice', correct: true, firstTry: false, hints: 0, slip: 'omit-inner' },
      { at: NOW - 3000, track: 'chain-rule', template: 'c2-trans', mode: 'practice', correct: true, firstTry: false, hints: 4 },
      { at: NOW - 2000, track: 'tangents-normals', template: 't4-exam1', mode: 'exam', correct: false, firstTry: false, hints: 0 },
      { at: NOW - 1000, track: 'chain-rule', template: 'rival-chain-rule', mode: 'practice', correct: true, firstTry: true, hints: 0 },
    ],
  };
  const { state } = readSave(JSON.stringify(v1), NOW);
  it('keeps the place in each lesson, notes, set results and settings', () => {
    expect(state.lessons.translations).toMatchObject({ beat: 0, done: true, oldPressAt: NOW - 9e8, note: 'my words' });
    expect(state.lessons['chain-rule']).toMatchObject({ beat: 4, done: false });
    expect(state.sets.transformations?.checkpoint).toMatchObject({ passed: true, best: 5 });
    expect(state.settings).toMatchObject({ withFocus: false, offsetDays: 3 });
  });
  it('turns attempts into evidence, reading "right after some tries" as a miss first', () => {
    expect(state.events.map((e) => [e.item, e.score, e.opened ?? false])).toEqual([['c1-linear', 1, false], ['c2-trans', 0, false], ['c2-trans', 1, true], ['tn-exam1', 0, false]]);
  });
  it('brings a lesson finished under the old check back as a replay', () => {
    expect(trackState(state, learnerFrom(state.events), 'translations', NOW)).toBe('dusty');
  });
});

describe('combining two saves', () => {
  it('gives the same result in any order, however often, and loses no answer', () => {
    for (let i = 0; i < 400; i++) {
      const [a, b, c] = [randomCourse(), randomCourse(), randomCourse()];
      same(mergeCourse(a, b), mergeCourse(b, a));
      same(mergeCourse(a, a), a);
      same(mergeCourse(mergeCourse(a, b), c), mergeCourse(a, mergeCourse(b, c)));
      const ids = new Set(mergeCourse(a, b).events.map((e) => e.id));
      for (const e of [...a.events, ...b.events]) expect(ids.has(e.id)).toBe(true);
    }
  });
  it('lets a reset win over older progress', () => {
    const before = with_(event('a'));
    const reset = courseReducer(before, { type: 'reset' });
    same(mergeCourse(before, reset), reset);
    same(mergeCourse(reset, before), reset);
  });
  it('keeps the newest change even if the clock was put back', () => {
    const first = courseReducer(initialCourse(), { type: 'plan', plan: { examAt: null, minutes: Array(7).fill(5) }, now: NOW });
    const second = courseReducer(first, { type: 'plan', plan: { examAt: null, minutes: Array(7).fill(9) }, now: NOW - 1e9 });
    expect(mergeCourse(first, second).settings.plan.minutes[0]).toBe(9);
  });
});

describe('on the device', () => {
  it('two tabs both keep their work', () => {
    const s = store();
    saveCourse(s, null, with_(event('tab-one')));
    saveCourse(s, null, with_(event('tab-two')));
    expect(openCourse(s, null).state.events.map((e) => e.id).sort()).toEqual(['tab-one', 'tab-two']);
  });
  it('keeps each account apart on a shared device', () => {
    const s = store();
    saveCourse(s, 'ana', with_(event('ana-1')));
    expect(openCourse(s, 'ben').state.events).toEqual([]);
    expect(openCourse(s, null).state.events).toEqual([]);
    expect(openCourse(s, 'ana').state.events).toHaveLength(1);
  });
  it('moves guest work into the first account to sign in, and only that one', () => {
    const s = store();
    saveCourse(s, null, with_(event('guest')));
    saveCourse(s, 'ana', with_(event('ana-1')));
    expect(openCourse(s, 'ana').state.events).toHaveLength(2);
    expect(openCourse(s, 'ben').state.events).toEqual([]);
  });
  it('brings an old save over once, and keeps a copy', () => {
    const s = store({ [OLD_KEY]: JSON.stringify({ v: 1, tracks: { translations: { beat: 4 } } }) });
    expect(openCourse(s, null).state.lessons.translations.beat).toBe(4);
    expect(s.all.has(OLD_KEY)).toBe(false);
    expect(s.all.has(`${OLD_KEY}.kept`)).toBe(true);
    expect(openCourse(s, null).state.lessons.translations.beat).toBe(4);
  });
  it('puts a damaged save aside instead of writing over it', () => {
    const s = store({ [courseKey(null)]: '{"v":2,"events":[' });
    const r = openCourse(s, null);
    expect(r.broken).toBe(true);
    saveCourse(s, null, with_(event('new')));
    expect(s.all.get(`${courseKey(null)}.damaged`)).toBe('{"v":2,"events":[');
    expect(openCourse(s, null).state.events).toHaveLength(1);
  });
  it('can count finished tracks from either kind of save without opening it', () => {
    expect(tracksDone(store({ [OLD_KEY]: JSON.stringify({ v: 1, tracks: { translations: { pressedAt: 5 }, dilations: { beat: 3 } } }) }), null)).toBe(1);
    const s = store();
    saveCourse(s, 'ana', courseReducer(initialCourse(), { type: 'exam', track: 'dilations', got: 3, of: 3, confidence: 4, now: NOW, prove: true, pass: true }));
    expect(tracksDone(s, 'ana')).toBe(1);
    expect(tracksDone(s, null)).toBe(0);
    for (const bad of ['no', '[]', 'null', '{"lessons":7}', '{"lessons":{"a":null}}']) expect(tracksDone(store({ [courseKey(null)]: bad }), null)).toBe(0);
  });
  it('reports when the device will not save', () => {
    const full: Store = { getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(saveCourse(full, null, initialCourse())).toBeNull();
  });
});
