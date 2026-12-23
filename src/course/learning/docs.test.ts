// The written explanation of the engine has to stay true.
import { describe, expect, it } from 'vitest';
import doc from '../../../docs/methods/LEARNING_ENGINE.md?raw';
import * as params from './params';

describe('docs/methods/LEARNING_ENGINE.md', () => {
  const rows = [...doc.matchAll(/^\| `([A-Z_]+(?:\.\w+)*)` \| (-?[\d.]+) \|/gm)].map(([, name, value]) => [name, Number(value)] as const);
  it('lists the settings', () => expect(rows.length).toBeGreaterThan(35));
  it.each(rows)('gives %s its real value', (name, value) => {
    const real = name.split('.').reduce<unknown>((o: unknown, k: string) => (o as Record<string, unknown>)?.[k], params);
    expect(real).toBe(value);
  });
});
