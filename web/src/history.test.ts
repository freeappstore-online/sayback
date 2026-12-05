// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { addSession, clearHistory, loadHistory, normalizeHistory } from './history';

const record = (n: number) => ({ at: `2026-11-${String(n).padStart(2, '0')}T10:00:00Z`, matched: n, close: 0, missed: 1, practise: ['hello'] });

describe('history', () => {
  beforeEach(() => localStorage.clear());
  it('starts empty, keeps the newest ten first and can be cleared', () => {
    expect(loadHistory()).toEqual([]);
    for (let n = 1; n <= 12; n++) expect(addSession(record(n))).toBe(true);
    const saved = loadHistory();
    expect(saved).toHaveLength(10);
    expect(saved[0].matched).toBe(12);
    expect(clearHistory()).toBe(true);
    expect(loadHistory()).toEqual([]);
  });
  it('drops invalid entries', () => {
    expect(normalizeHistory('nope')).toEqual([]);
    expect(normalizeHistory([null, { matched: 3 }, { at: 'x' }, { at: record(1).at, matched: -2, close: 'a', practise: [1, 'hi'] }]))
      .toEqual([{ at: record(1).at, matched: 0, close: 0, missed: 0, practise: ['hi'] }]);
  });
});
