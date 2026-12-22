// Simulated students, for testing the engine against people whose true ability is known.
//
// They are built differently from the engine's own model on purpose. If a simulated
// student obeyed the engine's equations exactly, the engine would look better than it is.
// Differences: question difficulty is not what the tag says (random error and uneven
// discrimination), careless errors vary by student, forgetting is exponential rather than
// a power law, learning depends on difficulty and on earlier skills, and misconceptions
// fade by chance after feedback. They are still invented people: results here show that
// the logic works and how the two engines compare, not what real students will gain.
import { DAY } from '../params';
import { type Item, itemById, slipsOf } from '../items';
import type { SkillCode } from '../skills';
import type { SlipId } from '../../content/types';

export interface Random { next(): number; normal(): number; pick<T>(xs: readonly T[]): T }
export function random(seed: number): Random {
  let a = (seed * 2654435761) >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next());
  return { next, normal, pick: (xs) => xs[Math.floor(next() * xs.length)] };
}

const sigmoid = (t: number) => 1 / (1 + Math.exp(-t));

export interface Setup {
  /** True ability by skill, in log-odds on a level 3 question. Anything not listed uses `base`. */
  ability?: Partial<Record<SkillCode, number>>;
  base?: number;
  slips?: SlipId[];
  /** Average gain in log-odds from one well-pitched question with feedback. */
  rate?: number;
}

/** The true difficulty of a question type, which the engine is never told. Shared by all students. */
const quirks = new Map<string, { b: number; a: number }>();
function truth(item: Item) {
  let q = quirks.get(item.id);
  if (!q) {
    let h = 7; for (const c of item.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const r = random(h);
    q = { b: item.b + 0.4 * r.normal(), a: 0.7 + 0.8 * r.next() };
    quirks.set(item.id, q);
  }
  return q;
}

export interface Reply { score: number; slip?: SlipId; also?: SlipId[]; chance: number }

export class Student {
  readonly ability = new Map<SkillCode, number>();
  readonly slips: Set<SlipId>;
  /** Days for recall to fall to 1/e, and when each skill was last used. */
  readonly memory = new Map<SkillCode, { tau: number; at: number }>();
  readonly careless: number;
  private readonly base: number;
  private readonly rate: number;
  constructor(readonly r: Random, readonly setup: Setup = {}) {
    this.base = setup.base ?? 0;
    this.rate = setup.rate ?? 0.18;
    this.careless = 0.03 + 0.07 * r.next();
    this.slips = new Set(setup.slips ?? []);
    for (const [k, v] of Object.entries(setup.ability ?? {})) this.ability.set(k, v!);
  }

  able(skill: SkillCode): number {
    if (!this.ability.has(skill)) this.ability.set(skill, this.base + 0.5 * this.r.normal());
    return this.ability.get(skill)!;
  }

  recall(skill: SkillCode, now: number): number {
    const m = this.memory.get(skill);
    return m ? Math.exp(-Math.max(0, now - m.at) / DAY / m.tau) : 1;
  }

  /** True chance of a right answer, before any misconception. */
  chance(item: Item, now: number): number {
    const t = truth(item);
    const works = [item.target, ...item.supports].reduce((p, k, i) => p * this.recall(k, now) * (i === 0 ? sigmoid(t.a * 1.3 * (this.able(k) - t.b)) : sigmoid(1.3 * (this.able(k) + 0.9))), 1);
    return item.guess + (1 - item.guess - this.careless) * works;
  }

  /** True chance of being right on this skill's exam-level written questions: what "secure" is meant to say. */
  ready(items: readonly Item[], now: number): number {
    return items.reduce((s, i) => s + this.chance(i, now), 0) / items.length;
  }

  answer(item: Item, seed: number, now: number): Reply {
    const chance = this.chance(item, now);
    const possible = [...this.slips].filter((s) => item.catches.has(s));
    if (possible.length) {
      const q = item.make(seed);
      const shown = new Set(slipsOf(q));
      const slip = possible.find((s) => shown.has(s));
      if (slip && this.r.next() < 0.75) {
        const a = q.answer;
        const also = a.kind !== 'choice' ? a.slips.find((s) => s.slip === slip || s.also?.includes(slip)) : undefined;
        return { score: 0, slip: also?.slip ?? slip, also: also?.also, chance: chance * 0.25 };
      }
    }
    if (this.r.next() < chance) return { score: 1, chance };
    // Some wrong answers happen to match a known mistake without the belief behind it.
    const named = [...item.catches.keys()];
    const accident = named.length > 0 && this.r.next() < (item.choice ? 0.7 : 0.15);
    return { score: item.marks === 2 && this.r.next() < 0.3 ? 0.5 : 0, slip: accident ? this.r.pick(named) : undefined, chance };
  }

  /** What working on a question with feedback changes. Most is learned near the edge of ability. */
  learn(item: Item, reply: Reply, now: number, feedback = true): void {
    const p = Math.min(0.98, Math.max(0.02, reply.chance));
    const edge = 4 * p * (1 - p);
    const support = item.supports.reduce((x, k) => x * sigmoid(1.3 * (this.able(k) + 1.2)), 1);
    const gain = this.rate * edge * (feedback ? 1 : 0.4) * (0.3 + 0.7 * support);
    this.ability.set(item.target, Math.min(3.5, this.able(item.target) + gain));
    for (const k of item.supports) this.ability.set(k, Math.min(3.5, this.able(k) + gain * 0.2));
    if (feedback && reply.slip && this.slips.has(reply.slip) && this.r.next() < 0.3) this.slips.delete(reply.slip);
    for (const k of [item.target, ...item.supports]) {
      const m = this.memory.get(k);
      const days = m ? Math.max(0, now - m.at) / DAY : 0;
      if (!m) this.memory.set(k, { tau: 12 + 12 * this.r.next(), at: now });
      // Recall that took effort lengthens memory; a miss does so only a little.
      else this.memory.set(k, { tau: Math.min(900, m.tau * (1 + (reply.score === 1 ? 1.6 : 0.2) * Math.min(1, days / (0.12 * m.tau)))), at: now });
    }
  }
}

export const examItems = (skill: SkillCode, all: readonly Item[]) => all.filter((i) => i.target === skill && !i.choice && i.level === 3);
export const lookup = (id: string) => itemById(id)!;
