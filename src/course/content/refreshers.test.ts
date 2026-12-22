import { describe, expect, it } from 'vitest';
import { checkAnswer } from '../engine/check';
import { tex } from '../engine/build';
import { setTextFor } from './gen';
import { ALL_TEMPLATES, exactAgrees } from './refreshers';
import { SKILL_BY_ID } from './curriculum';
import { SLIPS } from './slips';
import type { SlipId } from './types';

const seeds = Array.from({ length: 60 }, (_, i) => i + 1);

describe('refresher questions', () => {
  for (const [name, make] of Object.entries(ALL_TEMPLATES)) {
    it(`${name}: accepts its own answer, names its own wrong answers, and varies`, () => {
      const prompts = new Set<string>();
      for (const seed of seeds) {
        const q = make(seed);
        const a = q.answer;
        prompts.add(q.prompt);
        expect(exactAgrees(q), q.id).toBe(true);
        if (a.kind === 'rule') {
          expect(checkAnswer(q, tex(a.target)).ok, q.id).toBe(true);
          for (const s of a.slips) expect(checkAnswer(q, tex(s.node)), q.id).toMatchObject({ ok: false, slip: s.slip });
        } else if (a.kind === 'number') {
          expect(checkAnswer(q, a.exact!).ok, `${q.id} ${a.exact}`).toBe(true);
          for (const s of a.slips) expect(checkAnswer(q, String(s.value)), q.id).toMatchObject({ ok: false, slip: s.slip });
        } else if (a.kind === 'range') {
          expect(checkAnswer(q, setTextFor(a.target)).ok, q.id).toBe(true);
          for (const s of a.slips) expect(checkAnswer(q, setTextFor(s.set)), `${q.id} ${setTextFor(s.set)}`).toMatchObject({ ok: false, slip: s.slip });
        }
      }
      expect(prompts.size).toBeGreaterThanOrEqual(name === 'rParent' ? 8 : 12);
    });
  }

  it('never prints an unfinished "+ -" or "1x"', () => {
    for (const make of Object.values(ALL_TEMPLATES)) for (const seed of seeds) {
      const q = make(seed);
      for (const text of [q.prompt, ...q.hints, ...q.solution.map((s) => s.step)]) {
        expect(text, q.id).not.toMatch(/\+ -|- -|(?<![\d.])1x|\^1(?!\d)|undefined|NaN/);
      }
    }
  });
});

describe('mistake library', () => {
  it('points only at misconceptions and skills the curriculum has', () => {
    const known = new Set(Object.values(SKILL_BY_ID).flatMap((s) => s.misconceptions.map((m) => m.id)));
    for (const [id, s] of Object.entries(SLIPS) as [SlipId, (typeof SLIPS)[SlipId]][]) {
      if (s.misconception) expect(known.has(s.misconception), id).toBe(true);
      if (s.cause) expect(SKILL_BY_ID[s.cause], id).toBeDefined();
    }
  });
});
