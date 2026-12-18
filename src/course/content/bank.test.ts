// Every banked question carries metadata and a verification claim. With EXPORT_BANK set to
// a path, the bank is also written there for scripts/verify_questions.py (npm run verify:maths).
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildBank } from './bank';

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 37 + 1);

describe('question bank', () => {
  const bank = buildBank(SEEDS);

  it('every question has metadata and a claim the CAS can check', () => {
    expect(bank.length).toBeGreaterThan(500);
    for (const q of bank) {
      expect(q.meta, q.id).toBeTruthy();
      expect(q.verify, `${q.id} has no verification claim`).toBeTruthy();
    }
  });

  it('spans the difficulty ladder', () => {
    const levels = new Set(bank.map((q) => q.meta!.difficulty));
    for (const d of [1, 2, 3, 4]) expect(levels.has(d as 1)).toBe(true);
  });

  it('exports for independent verification when asked', () => {
    const path = process.env.EXPORT_BANK;
    if (!path) return;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(bank, null, 1));
  });
});
