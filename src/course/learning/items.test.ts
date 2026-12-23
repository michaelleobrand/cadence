import { describe, expect, it } from 'vitest';
import { SKILL_BY_ID } from '../content/curriculum';
import { TRACK_CONTENT } from '../content/records';
import { TRACK_ORDER } from '../content/ids';
import { allItems, itemById, itemsAbout, supportsOfLesson, trackedSkills } from './items';
import { ancestors, dependents, inTeachingOrder } from './skills';

describe('question types as the model sees them', () => {
  const items = allItems();
  it('tags every question type with real skills, and never lists its own skill as a support', () => {
    expect(items.length).toBe(84);
    for (const i of items) {
      expect(SKILL_BY_ID[i.target], i.id).toBeDefined();
      for (const s of i.supports) expect(SKILL_BY_ID[s], `${i.id} ${s}`).toBeDefined();
      expect(i.supports, i.id).not.toContain(i.target);
      expect(i.supports.length, `${i.id} spreads blame too thinly`).toBeLessThanOrEqual(2);
    }
  });
  it('only leans on skills the graph puts before the target', () => {
    const missing = items.flatMap((i) => i.supports.filter((s) => !ancestors(i.target).has(s)).map((s) => `${i.id}: ${s} is not behind ${i.target}`));
    expect(missing).toEqual([]);
  });
  it('can check every skill it leans on directly, so a weak one is never a dead end', () => {
    for (const s of trackedSkills()) expect(itemsAbout(s).length, s).toBeGreaterThan(0);
  });
  it('gives each lesson questions at more than one level, with written ones at exam level', () => {
    for (const t of TRACK_ORDER) {
      const mine = itemsAbout(t).filter((i) => !i.examOnly);
      expect(new Set(mine.map((i) => i.level)).size, t).toBeGreaterThanOrEqual(2);
      expect(mine.some((i) => !i.choice && i.level >= 3), t).toBe(true);
      expect(TRACK_CONTENT[t].exam.every((e) => itemById(e(1).template)?.examOnly), t).toBe(true);
    }
  });
  it('knows a multiple-choice question can be guessed', () => {
    expect(itemById('t1-asym')!.guess).toBe(0.25);
    expect(itemById('t1-rule')!.guess).toBeLessThan(0.05);
  });
});

describe('the prerequisite graph', () => {
  it('finds everything behind a skill, nearest first', () => {
    const a = ancestors('tangents-normals');
    expect(a.get('chain-rule')).toBe(1);
    expect(a.get('derivative-toolkit')).toBe(2);
    expect(a.has('tangents-normals')).toBe(false);
    expect(dependents('coordinate-geometry').has('tangents-normals')).toBe(true);
  });
  it('puts prerequisites first', () => {
    expect(inTeachingOrder(['backwards', 'combining', 'translations'])).toEqual(['translations', 'combining', 'backwards']);
  });
  it('lists the earlier skills a lesson leans on', () => expect(supportsOfLesson('chain-rule')).toEqual(expect.arrayContaining(['composite', 'index-laws'])));
});
