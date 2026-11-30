import { expect, test } from 'vitest';
import { buildOrder, formatClock, stopReason } from './session';

test('buildOrder starts at the chosen entry and keeps queue order', () => {
  expect(buildOrder(4, 0, false)).toEqual([0, 1, 2, 3]);
  expect(buildOrder(4, 2, false)).toEqual([2, 3]);
});

test('buildOrder shuffles the rest but keeps the chosen entry first', () => {
  const order = buildOrder(5, 2, true, () => 0);
  expect(order[0]).toBe(2);
  expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  expect(order).not.toEqual([2, 0, 1, 3, 4]);
});

test('stopReason: max phrases, then time, then the end of a queue that does not loop', () => {
  const base = { completed: 1, maxPhrases: 0, expired: false, atEnd: false, loop: false };
  expect(stopReason(base)).toBeNull();
  expect(stopReason({ ...base, completed: 3, maxPhrases: 3 })).toBe('max');
  expect(stopReason({ ...base, expired: true })).toBe('time');
  expect(stopReason({ ...base, atEnd: true })).toBe('end');
  expect(stopReason({ ...base, atEnd: true, loop: true })).toBeNull();
});

test('formatClock rounds up to whole seconds', () => {
  expect(formatClock(90_000)).toBe('1:30');
  expect(formatClock(400)).toBe('0:01');
  expect(formatClock(-5)).toBe('0:00');
});
