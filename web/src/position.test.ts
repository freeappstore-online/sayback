// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { loadPosition, normalizePosition, savePosition } from './position';

beforeEach(() => localStorage.clear());

// sayback#39: the app reopens on the last filters and position.
test('the position is saved on the device and loaded back', () => {
  expect(loadPosition()).toEqual({ conversation: '', topic: 'all', difficulty: 'all', type: [], audio: [], index: 0 });
  const p = { conversation: 'noodles', topic: 'restaurant', difficulty: 'beginner', type: ['phrase', 'conversation'], audio: ['human'], index: 7 };
  expect(savePosition(p)).toBe(true);
  expect(loadPosition()).toEqual(p);
});

test('invalid saved values fall back field by field', () => {
  expect(normalizePosition({ topic: 'nope', difficulty: 3, type: ['word', 'songs'], audio: 'human', index: -2 }))
    .toEqual({ conversation: '', topic: 'all', difficulty: 'all', type: ['word'], audio: [], index: 0 });
});
