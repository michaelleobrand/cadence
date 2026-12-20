import { describe, expect, it } from 'vitest';
import { DAY, TRACK_ORDER, courseReducer, dueTracks, initialCourse, parseSaved } from './progress';

describe('course progress across records', () => {
  it('has every track of every record', () => {
    const s = initialCourse();
    expect(Object.keys(s.tracks).sort()).toEqual([...TRACK_ORDER].sort());
    expect(TRACK_ORDER).toContain('translations');
    expect(TRACK_ORDER).toContain('chain-rule');
  });

  it('keeps each record\'s Soundcheck and Checkpoint apart', () => {
    let s = initialCourse();
    s = courseReducer(s, { type: 'soundcheck', record: 'differentiation', result: { at: 1, got: 3, of: 6, perTrack: {} } });
    s = courseReducer(s, { type: 'checkpoint', record: 'transformations', result: { at: 2, got: 5, of: 6, perTrack: {} }, pass: 0.75 });
    expect(s.sets.differentiation?.soundcheck?.got).toBe(3);
    expect(s.sets.differentiation?.checkpoint).toBeUndefined();
    expect(s.sets.transformations?.checkpoint?.passed).toBe(true);
    s = courseReducer(s, { type: 'checkpoint', record: 'transformations', result: { at: 3, got: 1, of: 6, perTrack: {} }, pass: 0.75 });
    expect(s.sets.transformations?.checkpoint?.passed).toBe(true);
    expect(s.sets.transformations?.checkpoint?.best).toBe(5);
  });

  it('lists due replays per record or across all records', () => {
    let s = initialCourse();
    s = courseReducer(s, { type: 'exam', track: 'translations', got: 3, of: 3, confidence: 3, now: 1, prove: false });
    s = courseReducer(s, { type: 'exam', track: 'chain-rule', got: 2, of: 3, confidence: 3, now: 1, prove: false });
    const later = 3 * DAY;
    expect(dueTracks(s, later)).toEqual(['translations', 'chain-rule']);
    expect(dueTracks(s, later, 'differentiation')).toEqual(['chain-rule']);
    expect(dueTracks(s, DAY)).toEqual([]);
  });

  it('migrates a save from before there were two records', () => {
    const old = { v: 1, tracks: { translations: { beat: 8, level: 2, pressedAt: 5 } }, soundcheck: { at: 1, got: 4, of: 6, perTrack: {} }, checkpoint: { at: 2, got: 5, of: 6, perTrack: {}, passed: true, best: 5 }, attempts: [], slips: {}, offsetDays: 0, withFocus: false };
    const s = parseSaved(JSON.stringify(old));
    expect(s.sets.transformations?.soundcheck?.got).toBe(4);
    expect(s.sets.transformations?.checkpoint?.passed).toBe(true);
    expect(s.tracks.translations.beat).toBe(8);
    expect(s.tracks['chain-rule']).toEqual({ beat: 0, level: 1 });
    expect('soundcheck' in s).toBe(false);
    expect(s.withFocus).toBe(false);
  });

  it('falls back to a fresh start for anything unreadable', () => {
    expect(parseSaved('not json')).toEqual(initialCourse());
    expect(parseSaved(JSON.stringify({ v: 2 }))).toEqual(initialCourse());
  });
});
