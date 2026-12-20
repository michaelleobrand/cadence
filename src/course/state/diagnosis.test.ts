import { describe, expect, it } from 'vitest';
import { TRACK_BY_ID } from '../content/differentiation';
import type { SlipId, TrackId } from '../content/types';
import { type Attempt, type CourseState, courseReducer, initialCourse } from './progress';
import { CLEARS_NEEDED, detectableSlips, openSlips, pickPractice, recognitionCheck, refreshers, templateInfo } from './diagnosis';

let clock = 1_000;
function attempt(s: CourseState, track: TrackId, template: string, correct: boolean, slip?: SlipId, extra: Partial<Attempt> = {}): CourseState {
  clock += 1_000;
  return courseReducer(s, { type: 'attempt', attempt: { at: clock, track, template, mode: 'practice', correct, firstTry: correct, hints: 0, slip, ...extra } });
}

describe('templates know which slips they can catch', () => {
  it('a chain rule template catches omitting the inner derivative', () => {
    expect(templateInfo('c1-linear')?.catches.has('omit-inner')).toBe(true);
  });
  it('a power-rule template cannot catch quotient slips', () => {
    expect(templateInfo('d1-power')?.catches.has('quotient-order')).toBe(false);
  });
  it('every practice template on every differentiation track catches at least one slip', () => {
    for (const t of Object.values(TRACK_BY_ID)) for (const p of t.practice) expect(detectableSlips(p.make).size, p.make(1).template).toBeGreaterThan(0);
  });
});

describe('open slips', () => {
  it('a slip stays open until two right answers that could have caught it', () => {
    let s = attempt(initialCourse(), 'chain-rule', 'c1-linear', false, 'omit-inner');
    expect(openSlips(s).map((o) => o.slip)).toEqual(['omit-inner']);
    s = attempt(s, 'chain-rule', 'c1-linear', true);
    expect(openSlips(s)[0].cleared).toBe(1);
    s = attempt(s, 'chain-rule', 'c2-trans', true);
    expect(openSlips(s)).toEqual([]);
    expect(CLEARS_NEEDED).toBe(2);
  });

  it('right answers that could not have caught the slip do not close it', () => {
    let s = attempt(initialCourse(), 'product-quotient', 'p3-quot', false, 'quotient-order');
    s = attempt(s, 'product-quotient', 'p1-exp', true);
    s = attempt(s, 'product-quotient', 'p2-trig', true);
    expect(openSlips(s).map((o) => o.slip)).toEqual(['quotient-order']);
    s = attempt(s, 'product-quotient', 'p4-quot', true);
    s = attempt(s, 'product-quotient', 'p3-quot', true);
    expect(openSlips(s)).toEqual([]);
  });

  it('making the slip again resets the count', () => {
    let s = attempt(initialCourse(), 'chain-rule', 'c1-linear', false, 'omit-inner');
    s = attempt(s, 'chain-rule', 'c1-linear', true);
    s = attempt(s, 'chain-rule', 'c3-root', false, 'omit-inner');
    s = attempt(s, 'chain-rule', 'c3-root', true);
    const [o] = openSlips(s);
    expect(o.seen).toBe(2);
    expect(o.cleared).toBe(1);
  });

  it('scopes by record and track, and carries kind and cause', () => {
    let s = attempt(initialCourse(), 'tangents-normals', 't2-normal', false, 'normal-perpendicular');
    s = attempt(s, 'translations', 't1-rule', false, 'dilation-axis' as SlipId);
    expect(openSlips(s, { record: 'differentiation' }).map((o) => o.slip)).toEqual(['normal-perpendicular']);
    expect(openSlips(s, { track: 'translations' as TrackId }).length).toBeLessThanOrEqual(1);
    const [o] = openSlips(s, { record: 'differentiation' });
    expect(o.kind).toBe('prerequisite');
    expect(o.cause).toBe('coordinate-geometry');
    expect(refreshers(openSlips(s, { record: 'differentiation' }))).toEqual([{ skill: 'coordinate-geometry', slips: ['normal-perpendicular'] }]);
  });

  it('unknown templates from older saves still count, so a slip never sticks', () => {
    let s = attempt(initialCourse(), 'chain-rule', 'c1-linear', false, 'omit-inner');
    s = attempt(s, 'chain-rule', 'retired-template', true);
    s = attempt(s, 'chain-rule', 'retired-template', true);
    expect(openSlips(s)).toEqual([]);
  });
});

describe('targeted practice', () => {
  const pool = TRACK_BY_ID['product-quotient'].practice;

  it('with no open slips, keeps to the adaptive level', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { option, target } = pickPractice(pool, 1, null, seed, []);
      expect(option.level).toBe(1);
      expect(target).toBeNull();
    }
  });

  it('with an open slip, picks a template within one level that can catch it', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { option, target } = pickPractice(pool, 1, null, seed, ['quotient-order']);
      expect(target).toBe('quotient-order');
      expect(option.level).toBeLessThanOrEqual(2);
      expect(templateInfo(option.make(1).template)?.catches.has('quotient-order')).toBe(true);
    }
  });

  it('does not jump two levels to chase a slip', () => {
    const tangents = TRACK_BY_ID['tangents-normals'].practice;
    // Only level-3 t6 (and level-2 t2) catch normal slips; from level 1, t2 is within reach.
    const { option } = pickPractice(tangents, 1, null, 3, ['normal-reciprocal']);
    expect(option.level).toBeLessThanOrEqual(2);
  });

  it('avoids repeating the template just played when another fits', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { option } = pickPractice(pool, 2, 'p3-quot', seed, ['quotient-order']);
      expect(option.make(1).template).toBe('p4-quot');
    }
  });
});

describe('recognition versus production', () => {
  it('flags a clear gap between multiple choice and written answers', () => {
    const choiceId = [...['t2-which', 't3-order']].find((id) => templateInfo(id)?.choice);
    expect(choiceId).toBeDefined();
    let s = initialCourse();
    const track = 'dilations' as TrackId;
    for (let i = 0; i < 4; i++) s = attempt(s, track, choiceId!, true);
    for (let i = 0; i < 4; i++) s = attempt(s, track, 't2-rule', i === 0);
    const r = recognitionCheck(s, track);
    expect(r.choice.total).toBe(4);
    expect(r.gap).toBe(true);
  });

  it('does not flag with too little evidence', () => {
    let s = initialCourse();
    s = attempt(s, 'chain-rule', 'c1-linear', false);
    expect(recognitionCheck(s, 'chain-rule').gap).toBe(false);
  });
});
