// Every banked question carries metadata and a verification claim. With EXPORT_BANK set to
// a path, the bank is also written there for scripts/verify_questions.py (npm run verify:maths).
import { describe, expect, it } from 'vitest';
import { SOURCES, buildBank } from './bank';

const SEEDS = Array.from({ length: 25 }, (_, i) => i * 37 + 1);

describe('question bank', () => {
  const bank = buildBank(SEEDS);
  const templates = Object.values(SOURCES).reduce((n, t) => n + Object.keys(t).length, 0);

  it('every question has metadata and a claim the CAS can check', () => {
    expect(bank.length).toBe(templates * SEEDS.length);
    for (const q of bank) {
      expect(q.meta, q.id).toBeTruthy();
      expect(q.verify, `${q.id} has no verification claim`).toBeTruthy();
    }
  });

  it('spans the difficulty ladder', () => {
    const levels = new Set(bank.map((q) => q.meta!.difficulty));
    for (const d of [1, 2, 3, 4]) expect(levels.has(d as 1)).toBe(true);
  });

  it('exports for independent verification when asked', async () => {
    // The app's type settings have no Node types, so reach Node through globalThis here.
    const path = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.EXPORT_BANK;
    if (!path) return;
    const fs = (await import(/* @vite-ignore */ 'node:fs' as string)) as { mkdirSync: (p: string, o: object) => void; writeFileSync: (p: string, d: string) => void };
    fs.mkdirSync(path.replace(/[^/]+$/, '') || '.', { recursive: true });
    fs.writeFileSync(path, JSON.stringify(bank, null, 1));
  });
});
