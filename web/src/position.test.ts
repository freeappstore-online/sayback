// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { loadPosition, normalizePosition, savePosition } from './position';

beforeEach(() => localStorage.clear());

// sayback#39: the app reopens on the last filters and position.
test('the position is saved on the device and loaded back', () => {
  expect(loadPosition()).toEqual({ conversation: '', topic: 'all', difficulty: 'all', type: [], audio: [], index: 0, id: '' });
  const p = { conversation: 'noodles', topic: 'restaurant', difficulty: 'beginner', type: ['phrase', 'conversation'], audio: ['human'], index: 7, id: 'noodles-3' };
  expect(savePosition(p)).toBe(true);
  expect(loadPosition()).toEqual(p);
});

test('invalid saved values fall back field by field', () => {
  // A conversation the pack no longer has is dropped (sayback#41).
  expect(normalizePosition({ conversation: 'gone', topic: 'nope', difficulty: 3, type: ['word', 'songs'], audio: 'human', index: -2, id: 4 }))
    .toEqual({ conversation: '', topic: 'all', difficulty: 'all', type: ['word'], audio: [], index: 0, id: '' });
});

test('an incompatible saved conversation cannot constrain a different topic, level or type after reload', () => {
  const base = { conversation: 'doctor', topic: 'health', difficulty: 'intermediate', type: ['conversation'], index: 5, id: 'doctor-6' };
  expect(normalizePosition(base)).toMatchObject(base);
  for (const patch of [{ topic: 'food' }, { difficulty: 'beginner' }, { type: ['phrase'] }, { type: [] }, { topic: 'favorites' }]) {
    expect(normalizePosition({ ...base, ...patch })).toMatchObject({ conversation: '', index: 0, id: '' });
  }
});
