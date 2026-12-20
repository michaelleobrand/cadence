import { describe, expect, it } from 'vitest';
import { RECORDS } from './courseMap';
import { RECORD_SEQUENCE, SKILLS, SKILL_BY_ID } from './curriculum';

// The Differentiation record is being rebuilt with these four tracks.
const DIFFERENTIATION_TRACKS = [
  'Derivatives of the standard functions',
  'Chain rule',
  'Product and quotient rules',
  'Tangents and normals',
];
const MOVED_TO_DERIVATIVES = 'Graphs of derivative functions';
const MOVED_TO_UNITS_12 = 'The derivative from first principles';

/** The tracks each record should have in the curriculum. */
function expectedTracks(recordId: string, courseTracks: string[]): string[] {
  if (recordId === 'differentiation') return DIFFERENTIATION_TRACKS;
  const tracks = courseTracks.filter((t) => t !== MOVED_TO_DERIVATIVES && t !== MOVED_TO_UNITS_12);
  if (recordId === 'derivatives') tracks.push(MOVED_TO_DERIVATIVES);
  return tracks;
}

describe('curriculum skill graph', () => {
  it('has unique skill ids and SKILL_BY_ID covers them all', () => {
    const ids = SKILLS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(SKILL_BY_ID).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('has unique misconception ids', () => {
    const ids = SKILLS.flatMap((s) => s.misconceptions.map((m) => m.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('references only existing skills in prerequisites, related and causes', () => {
    for (const s of SKILLS) {
      for (const p of s.prerequisites) expect(SKILL_BY_ID[p], `${s.id} prerequisite ${p}`).toBeDefined();
      for (const r of s.related) expect(SKILL_BY_ID[r], `${s.id} related ${r}`).toBeDefined();
      for (const m of s.misconceptions) {
        if (m.cause) expect(SKILL_BY_ID[m.cause], `${m.id} cause ${m.cause}`).toBeDefined();
      }
      expect(s.prerequisites).not.toContain(s.id);
      expect(s.related).not.toContain(s.id);
    }
  });

  it('has an acyclic prerequisite graph', () => {
    const state = new Map<string, 'visiting' | 'done'>();
    const visit = (id: string, path: string[]) => {
      if (state.get(id) === 'done') return;
      if (state.get(id) === 'visiting') throw new Error(`cycle: ${[...path, id].join(' -> ')}`);
      state.set(id, 'visiting');
      for (const p of SKILL_BY_ID[id].prerequisites) visit(p, [...path, id]);
      state.set(id, 'done');
    };
    expect(() => SKILLS.forEach((s) => visit(s.id, []))).not.toThrow();
  });

  it('gives each skill the required content', () => {
    for (const s of SKILLS) {
      expect(s.objectives.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.objectives.length, s.id).toBeLessThanOrEqual(4);
      expect(s.misconceptions.length, s.id).toBeGreaterThanOrEqual(2);
      expect(s.misconceptions.length, s.id).toBeLessThanOrEqual(4);
      expect(s.concepts.length, s.id).toBeGreaterThan(0);
      expect(s.procedures.length, s.id).toBeGreaterThan(0);
      expect(s.assessment.length, s.id).toBeGreaterThan(0);
      if (s.unit === '1/2') {
        expect(s.record, s.id).toBeNull();
        expect(s.track, s.id).toBeUndefined();
      } else {
        expect(s.record, s.id).not.toBeNull();
        expect(s.track, s.id).toBeDefined();
      }
    }
  });

  it('has 12 to 20 Units 1 and 2 prerequisite skills, including first principles', () => {
    const u12 = SKILLS.filter((s) => s.unit === '1/2');
    expect(u12.length).toBeGreaterThanOrEqual(12);
    expect(u12.length).toBeLessThanOrEqual(20);
    expect(SKILL_BY_ID['first-principles']?.unit).toBe('1/2');
  });

  it('has exactly one skill for every track of every record', () => {
    const recordIds = new Set(RECORDS.map((r) => r.id));
    for (const s of SKILLS) if (s.record !== null) expect(recordIds.has(s.record), s.id).toBe(true);

    for (const r of RECORDS) {
      const expected = expectedTracks(r.id, r.tracks);
      const skills = SKILLS.filter((s) => s.record === r.id);
      expect(skills.map((s) => s.track).sort(), r.id).toEqual([...expected].sort());
    }
  });

  it('uses the agreed ids for the Differentiation and Transformations records', () => {
    const ids = (record: string) => SKILLS.filter((s) => s.record === record).map((s) => s.id).sort();
    expect(ids('differentiation')).toEqual(['chain-rule', 'derivative-toolkit', 'product-quotient', 'tangents-normals']);
    expect(ids('transformations')).toEqual(['backwards', 'combining', 'dilations', 'translations']);
  });

  it('lists every record exactly once in RECORD_SEQUENCE', () => {
    const seq = RECORD_SEQUENCE.map((r) => r.record);
    expect(new Set(seq).size).toBe(seq.length);
    expect([...seq].sort()).toEqual(RECORDS.map((r) => r.id).sort());
    for (const r of RECORD_SEQUENCE) expect(r.why.length).toBeGreaterThan(0);
  });

  it('orders records so prerequisites are taught no later than the skills that need them', () => {
    const position = new Map(RECORD_SEQUENCE.map((r, i) => [r.record, i]));
    const pos = (id: string) => {
      const rec = SKILL_BY_ID[id].record;
      return rec === null ? -1 : position.get(rec)!;
    };
    for (const s of SKILLS.filter((x) => x.unit === '3/4')) {
      for (const p of s.prerequisites) {
        expect(pos(p), `${s.id} (${s.record}) needs ${p}`).toBeLessThanOrEqual(pos(s.id));
      }
    }
  });

  it('gives Units 1 and 2 skills only Units 1 and 2 prerequisites', () => {
    for (const s of SKILLS.filter((x) => x.unit === '1/2')) {
      for (const p of s.prerequisites) expect(SKILL_BY_ID[p].unit, `${s.id} needs ${p}`).toBe('1/2');
    }
  });
});
