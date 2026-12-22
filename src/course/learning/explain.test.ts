import { describe, expect, it } from 'vitest';
import { SKILL_BY_ID } from '../content/curriculum';
import { SLIPS } from '../content/slips';
import type { SlipId } from '../content/types';
import type { Finding } from './diagnose';
import { howSure, sayDay, sayFinding, whatIsMissing, whyThis } from './explain';
import { trackedSkills } from './items';
import type { Reason } from './select';

const slips = Object.keys(SLIPS) as SlipId[];
/** A full sentence, with no ids, blanks or placeholder values. */
const readable = (s: string) => { expect(s).toMatch(/^[A-Z0-9].*[.]$/); expect(s).not.toMatch(/undefined|null|NaN|[a-z]+-[a-z]+-[a-z]+/); for (const id of trackedSkills()) if (id.includes('-')) expect(s).not.toContain(id); };

describe('reasons in words', () => {
  it('has a readable sentence for every reason that needs one', () => {
    const reasons: Reason[] = [
      ...slips.map((slip): Reason => ({ code: 'probe', slip })),
      ...trackedSkills().flatMap((skill): Reason[] => [{ code: 'check', skill, forTrack: 'chain-rule' }, { code: 'refresh', skill, forTrack: 'chain-rule' }, { code: 'review', skill }, { code: 'mixed', skill }]),
      { code: 'write', skill: 'chain-rule' }, { code: 'level', chance: 0.95 }, { code: 'level', chance: 0.3 },
    ];
    for (const r of reasons) readable(whyThis(r)!);
  });
  it('says nothing about an ordinary question, or during a test', () => {
    for (const r of [{ code: 'level', chance: 0.75 }, { code: 'exam' }, { code: 'measure', skill: 'chain-rule' }] as Reason[]) expect(whyThis(r)).toBeNull();
  });
  it('gives every finding a title, its evidence and what helps', () => {
    const t = { right: 1, total: 4, guess: 1 };
    const all: Finding[] = [
      ...slips.flatMap((slip): Finding[] => [{ kind: 'habit', slip, skill: 'chain-rule', chance: 0.8, seen: 3 }, { kind: 'watch', slip, skill: 'chain-rule', chance: 0.4, seen: 1 }]),
      { kind: 'prerequisite', skill: 'index-laws', behind: 'chain-rule', works: 0.4 }, { kind: 'recognition', skill: 'chain-rule', choice: t, written: t }, { kind: 'careless', skill: 'chain-rule', count: 2 },
    ];
    for (const f of all) { const s = sayFinding(f); expect(s.title.length).toBeGreaterThan(3); readable(s.evidence); readable(s.help); }
  });
  it('names every skill it can mention', () => {
    for (const id of trackedSkills()) expect(SKILL_BY_ID[id]?.title, id).toBeTruthy();
  });
  it('puts a returning slip first among what is missing, and says nothing when nothing is', () => {
    expect(whatIsMissing({ sure: 0.3, secure: false, missing: ['evidence', 'misconception'] })[0]).toContain('slip');
    expect(whatIsMissing({ sure: 0.9, secure: true, missing: [] })).toEqual([]);
  });
  it('never sounds surer than the number behind it', () => {
    expect([0.95, 0.8, 0.5, 0.1].map(howSure)).toEqual([...new Set([0.95, 0.8, 0.5, 0.1].map(howSure))]);
    expect(howSure(0.74)).toContain('either way');
  });
  it('names days by the calendar, not by 24-hour steps', () => {
    const late = new Date(2027, 1, 1, 23, 30).getTime();
    expect(sayDay(new Date(2027, 1, 2, 0, 30).getTime(), late)).toBe('tomorrow');
    expect(sayDay(new Date(2027, 1, 4, 9).getTime(), late)).toBe('on Thursday');
    expect(sayDay(new Date(2027, 2, 9).getTime(), late)).toBe('around 9 March');
    expect(sayDay(late - 5 * 864e5, late)).toBe('today');
  });
});
