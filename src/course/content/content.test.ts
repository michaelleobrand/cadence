import { describe, expect, it } from 'vitest';
import { equivalent, parseDisplay } from '../engine/expr';
import { standardSteps } from '../engine/transform';
import { checkAnswer, checkRuleLine } from '../engine/check';
import { ALL_TEMPLATES, CHECKPOINT, SOUNDCHECK, TRACKS } from './transformations';
import { pointText, ruleText, setTextFor } from './gen';
import { SLIPS } from './slips';
import type { Question } from './types';

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

/** Every $…$ segment must be readable by the display parser (or be an "R \ {…}" set). */
function mathOk(text: string): string[] {
  const bad: string[] = [];
  for (const m of text.matchAll(/\$([^$]+)\$/g)) {
    const src = m[1];
    if (/^R\s*\\\s*\{.+\}$/.test(src.trim())) continue;
    try { parseDisplay(src); } catch { bad.push(src); }
  }
  return bad;
}

function allText(q: Question): string[] {
  const out = [q.prompt, ...q.hints, ...q.solution.flatMap((s) => [s.step, s.why, s.deeper ?? ''])];
  if (q.answer.kind === 'choice') out.push(...q.answer.options);
  return out;
}

function rightInput(q: Question) {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': return ruleText(a.target);
    case 'point': return pointText(a.target);
    case 'range': return setTextFor(a.target).replace('inf', '∞');
    case 'number': return String(a.target);
    case 'choice': return a.correct;
    case 'steps': return standardSteps(a.target);
    case 'mapping': {
      const lin = (k: number, v: string, c: number) => `${k}*${v} + (${c})`;
      return { x: lin(a.target.p, 'x', a.target.q), y: lin(a.target.r, 'y', a.target.s) };
    }
  }
}

describe('every question template', () => {
  for (const [name, make] of Object.entries(ALL_TEMPLATES)) {
    it(`${name}: right answers pass, slips are caught, maths text parses`, () => {
      for (const seed of SEEDS) {
        const q = make(seed);
        const bad = allText(q).flatMap(mathOk);
        expect(bad, `${q.id} unreadable maths`).toEqual([]);
        expect(checkAnswer(q, rightInput(q)).ok, `${q.id} right answer rejected`).toBe(true);
        const a = q.answer;
        if (a.kind === 'rule') {
          expect(equivalent(a.target, a.target), `${q.id} target has too few defined points`).toBe(true);
          for (const s of a.slips) {
            const v = checkAnswer(q, ruleText(s.node));
            expect(v.ok, `${q.id} slip ${s.slip} accepted as right`).toBe(false);
            expect(!v.ok && v.kind === 'slip', `${q.id} slip ${s.slip} not recognised`).toBe(true);
          }
          for (const g of q.given ?? []) expect(['stage', 'final']).toContain(checkRuleLine(a, g).status);
        }
        if (a.kind === 'point') for (const s of a.slips) expect(checkAnswer(q, pointText(s.point)).ok, `${q.id} ${s.slip}`).toBe(false);
        if (a.kind === 'range') for (const s of a.slips) expect(checkAnswer(q, setTextFor(s.set)).ok, `${q.id} ${s.slip}`).toBe(false);
        if (a.kind === 'choice') {
          expect(new Set(a.options).size, `${q.id} duplicate options`).toBe(a.options.length);
          expect(a.options.length).toBeGreaterThanOrEqual(3);
        }
        for (const s of 'slips' in a ? (a.slips as unknown[]) : []) {
          const id = typeof s === 'string' ? s : s && typeof s === 'object' && 'slip' in s ? (s as { slip: string }).slip : null;
          if (id) expect(SLIPS[id as keyof typeof SLIPS], `${q.id} unknown slip ${id}`).toBeTruthy();
        }
      }
    });
  }
});

describe('tracks', () => {
  for (const t of TRACKS) {
    it(`${t.title}: content is consistent`, () => {
      expect(t.rival.options).toContain(t.rival.slip);
      expect(t.rival.slipLine).toBeLessThan(t.rival.lines.length);
      for (const p of t.teach.points) expect(p.test.test(t.teach.model.replace(/\$/g, '')), `${t.id} model misses ${p.id}`).toBe(true);
      const texts = [t.explore.predict.prompt, t.explore.predict.reveal, t.explore.notice, t.learn.example.question, ...t.learn.example.steps.flatMap((s) => [s.step, s.why, s.deeper ?? '']), t.rival.question, ...t.rival.lines, t.rival.concession, t.rival.fixLine, t.teach.prompt, t.teach.model];
      expect(texts.flatMap(mathOk)).toEqual([]);
      expect(t.practice.some((p) => p.level === 1)).toBe(true);
      for (const w of t.warmups) expect(w(1).id).toBeTruthy();
    });
  }

  it('the soundcheck and checkpoint cover every track', () => {
    const tracksIn = (ts: typeof SOUNDCHECK) => new Set(ts.map((m) => m(7).track));
    expect(tracksIn(SOUNDCHECK).size).toBe(4);
    expect(tracksIn(CHECKPOINT).size).toBe(4);
  });
});
