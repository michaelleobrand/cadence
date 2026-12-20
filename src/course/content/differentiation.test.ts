import { describe, expect, it } from 'vitest';
import { equivalent, parse, parseDisplay } from '../engine/expr';
import { derivative } from '../engine/calculus';
import { checkAnswer, checkRuleLine, checkRuleNode } from '../engine/check';
import { ALL_TEMPLATES, CHECKPOINT, REPLAY_POOL, SOUNDCHECK, TRACKS } from './differentiation';
import { ruleText } from './gen';
import { SLIPS } from './slips';
import { SKILL_BY_ID } from './curriculum';
import type { GradientExploreSpec, Question } from './types';

const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);

function mathOk(text: string): string[] {
  const bad: string[] = [];
  for (const m of text.matchAll(/\$([^$]+)\$/g)) {
    try { parseDisplay(m[1]); } catch { bad.push(m[1]); }
  }
  return bad;
}

const allText = (q: Question) => [q.prompt, ...q.hints, ...q.solution.flatMap((s) => [s.step, s.why, s.deeper ?? '']), ...(q.answer.kind === 'choice' ? q.answer.options : [])];

describe('differentiation templates', () => {
  for (const [name, make] of Object.entries(ALL_TEMPLATES)) {
    it(`${name}: generates, accepts the right answer, names every slip, carries metadata`, () => {
      const prompts = new Set<string>();
      for (const seed of SEEDS) {
        const q = make(seed);
        prompts.add(q.prompt);
        expect(allText(q).flatMap(mathOk), `${q.id} unreadable maths`).toEqual([]);
        expect(q.meta, `${q.id} metadata`).toBeTruthy();
        expect(q.meta!.objective.length).toBeGreaterThan(10);
        for (const p of q.meta!.prerequisites) expect(SKILL_BY_ID[p], `${q.id} unknown prerequisite ${p}`).toBeTruthy();
        expect(q.solution.length).toBeGreaterThan(0);
        const a = q.answer;
        if (a.kind === 'rule') {
          // The answer as written, in y = … form and in the question's own notation.
          expect(checkAnswer(q, ruleText(a.target)).ok, `${q.id} right answer rejected`).toBe(true);
          if (a.lhs) expect(checkAnswer(q, `${a.lhs} = ${ruleText(a.target).slice(4)}`).ok, `${q.id} ${a.lhs} form rejected`).toBe(true);
          for (const s of a.slips) {
            const v = checkRuleNode(a, s.node);
            expect(v.status === 'slip' && v.slip === s.slip, `${q.id} slip ${s.slip} not named (${v.status} ${v.slip ?? ''})`).toBe(true);
          }
          for (const st of a.stages) expect(checkRuleNode(a, st.node).status).toBe('stage');
          if (a.lhs === 'y') {
            // Point-gradient form is accepted for lines.
            const pg = q.solution.find((s) => /\$y [+-] .* = .*\(x/.test(s.step));
            if (pg) expect(checkRuleLine(a, pg.step.match(/\$([^$]+)\$/)![1]).status, `${q.id} point-gradient form`).toBe('final');
          }
          expect(q.verify, `${q.id} has no verification claim`).toBeTruthy();
        } else if (a.kind === 'number') {
          expect(a.exact, `${q.id} exact form`).toBeTruthy();
          expect(checkAnswer(q, a.exact!).ok, `${q.id} exact answer ${a.exact} rejected`).toBe(true);
          for (const s of a.slips) {
            expect(Math.abs(s.value - a.target)).toBeGreaterThan(1e-9);
            const v = checkAnswer(q, String(s.value));
            expect(!v.ok && v.kind === 'slip', `${q.id} slip ${s.slip}`).toBe(true);
          }
        } else if (a.kind === 'choice') {
          expect(new Set(a.options).size).toBe(a.options.length);
          expect(checkAnswer(q, a.correct).ok).toBe(true);
        }
        for (const s of 'slips' in a ? (a.slips as unknown[]) : []) {
          const sid = typeof s === 'string' ? s : s && typeof s === 'object' && 'slip' in s ? (s as { slip: string }).slip : null;
          if (sid) expect(SLIPS[sid as keyof typeof SLIPS], `${q.id} unknown slip ${sid}`).toBeTruthy();
        }
      }
      // Templates should vary: at least a handful of distinct questions over the seeds.
      expect(prompts.size, `${name} barely varies`).toBeGreaterThanOrEqual(Math.min(4, SEEDS.length));
    });
  }
});

describe('differentiation tracks', () => {
  for (const t of TRACKS) {
    it(`${t.title}: content is consistent`, () => {
      expect(SKILL_BY_ID[t.id], `${t.id} is in the curriculum`).toBeTruthy();
      expect(SKILL_BY_ID[t.id].track).toBe(t.title);
      expect(t.rival.options).toContain(t.rival.slip);
      for (const p of t.teach.points) expect(p.test.test(t.teach.model.replace(/\$/g, '')), `${t.id} model misses ${p.id}`).toBe(true);
      const ex = t.explore as GradientExploreSpec;
      expect(ex.kind).toBe('gradient');
      expect(equivalent(parse(ex.derivative), derivative(parse(ex.fn))), `${t.id} explore derivative`).toBe(true);
      const texts = [ex.predict.prompt, ex.predict.reveal, ex.notice, ex.task, ...ex.predict.options, t.learn.keyIdea, t.learn.rule, t.learn.example.question, ...t.learn.example.steps.flatMap((s) => [s.step, s.why, s.deeper ?? '']), t.rival.question, ...t.rival.lines, t.rival.concession, t.rival.fixLine, t.teach.prompt, t.teach.model];
      expect(texts.flatMap(mathOk)).toEqual([]);
      for (const lvl of [1, 2, 3]) expect(t.practice.some((p) => p.level === lvl), `${t.id} level ${lvl}`).toBe(true);
    });
  }

  it('the soundcheck, checkpoint and replays cover every track', () => {
    const tracksIn = (ts: typeof SOUNDCHECK) => new Set(ts.map((m) => m(7).track));
    expect(tracksIn(SOUNDCHECK).size).toBe(4);
    expect(tracksIn(CHECKPOINT).size).toBe(4);
    for (const t of TRACKS) expect(REPLAY_POOL[t.id as keyof typeof REPLAY_POOL].length).toBeGreaterThan(2);
  });

  it('exam checks are worth three marks', () => {
    for (const t of TRACKS) expect(t.exam[0](3).marks + t.exam[1](3).marks, t.id).toBe(3);
  });
});

describe('presentation of generated questions', () => {
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  it('gives exact answers in lowest terms, with no unevaluated arithmetic', () => {
    for (const [name, make] of Object.entries(ALL_TEMPLATES)) {
      for (let seed = 0; seed < 200; seed++) {
        const q = make(seed);
        if (q.answer.kind !== 'number' || !q.answer.exact) continue;
        const e = q.answer.exact;
        expect(e, `${name} ${seed}`).not.toMatch(/\*|\/\(/);
        for (const [, p, r] of e.matchAll(/(\d+)\/(\d+)/g)) expect(gcd(Number(p), Number(r)), `${name} ${seed}: ${e}`).toBe(1);
      }
    }
  });
  it('never writes a coefficient of 1 in a prompt', () => {
    for (const [name, make] of Object.entries(ALL_TEMPLATES)) {
      for (let seed = 0; seed < 200; seed++) expect(make(seed).prompt, `${name} ${seed}`).not.toMatch(/(^|[^\d.])1(e\^|x|sin|cos|tan|ln|sqrt)/);
    }
  });
});
