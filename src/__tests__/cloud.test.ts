import { describe, expect, it } from 'vitest';
import { reducer } from '../state/reducer';
import { createSeedState } from '../state/seed';
import { importableRecords } from '../cloud/sync';
import { loadOps, pushOp, removeOp } from '../cloud/outbox';

const T0 = new Date(2026, 11, 6, 10, 0, 0).getTime();

describe('guest history import selection', () => {
  it('excludes seeded samples and demo-length sessions', () => {
    let s = createSeedState(new Date(T0));
    s = { ...s, settings: { ...s.settings, demoDuration: true } };
    s = reducer(s, { type: 'timer/start', now: T0 });
    s = reducer(s, { type: 'timer/complete', sessionId: s.timer.sessionId, now: T0 + 10_000 });
    expect(s.records.at(-1)?.demo).toBe(true);
    // A real 25 minute session.
    s = reducer(s, { type: 'timer/stop' });
    s = reducer(s, { type: 'settings/update', patch: { demoDuration: false, focusMinutes: 25 } });
    s = reducer(s, { type: 'timer/start', now: T0 + 60_000 });
    const id = s.timer.sessionId;
    s = reducer(s, { type: 'timer/complete', sessionId: id, now: T0 + 60_000 + 25 * 60_000 });
    const picks = importableRecords(s.records);
    expect(picks.map((r) => r.sessionId)).toEqual([id]);
    expect(picks[0].plannedSeconds).toBe(1500);
    expect(picks[0].startedAt).toBe(T0 + 60_000);
  });
});

describe('demo sessions', () => {
  it('earn no coins and do not extend the streak', () => {
    let s = createSeedState(new Date(T0));
    s = { ...s, settings: { ...s.settings, demoDuration: true } };
    const coins = s.store.coins; const streak = s.streak;
    s = reducer(s, { type: 'timer/start', now: T0 });
    s = reducer(s, { type: 'timer/complete', sessionId: s.timer.sessionId, now: T0 + 10_000 });
    expect(s.store.coins).toBe(coins);
    expect(s.streak).toBe(streak);
  });
});

describe('shared room timer', () => {
  it('runs to the room’s end and records against the room session id', () => {
    let s = createSeedState(new Date(T0));
    s = reducer(s, { type: 'timer/startShared', sessionId: '11111111-1111-4111-8111-111111111111', roomId: 'room-1', durationMs: 30 * 60_000, runStartedAt: T0 });
    expect(s.timer).toMatchObject({ status: 'running', roomId: 'room-1', durationMs: 30 * 60_000 });
    s = reducer(s, { type: 'timer/complete', sessionId: '11111111-1111-4111-8111-111111111111', now: T0 + 30 * 60_000 });
    expect(s.records.at(-1)?.sessionId).toBe('11111111-1111-4111-8111-111111111111');
    expect(s.timer.roomId).toBeNull();
  });
  it('session ids are UUIDs (server idempotency keys)', () => {
    const s = createSeedState(new Date(T0));
    expect(s.timer.sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('sign-out', () => {
  it('drops account data and keeps device-only preferences', () => {
    let s = createSeedState(new Date(T0));
    s = reducer(s, { type: 'cloud/hydrate', data: { studentName: 'Quiet Owl', coins: 40, records: [], settings: { focusMinutes: 60 } } });
    s = reducer(s, { type: 'settings/update', patch: { paperTexture: false } });
    s = reducer(s, { type: 'cloud/signedOut' });
    expect(s.studentName).toBe('Mia');
    expect(s.settings.paperTexture).toBe(false);
    expect(s.settings.focusMinutes).toBe(45);
  });
});

describe('outbox', () => {
  it('dedupes operations per session and removes them once done', () => {
    const store: Record<string, string> = {};
    (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
    pushOp('u1', { kind: 'end', id: 's1', reason: 'stopped' });
    pushOp('u1', { kind: 'end', id: 's1', reason: 'stopped' });
    expect(loadOps('u1')).toHaveLength(1);
    removeOp('u1', { kind: 'end', id: 's1', reason: 'stopped' });
    expect(loadOps('u1')).toHaveLength(0);
  });
});
