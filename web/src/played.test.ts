// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { clearPlayed, lastPlayed, loadPlayed, normalizePlayed, recordPlayed } from './played';

beforeEach(() => { localStorage.clear(); clearPlayed(); });

// sayback#40: what was played is kept on the device, newest first.
test('records played items newest first and knows when each was last played', () => {
  recordPlayed('hello', 1); recordPlayed('goodbye', 2); recordPlayed('hello', 3);
  expect(loadPlayed()).toEqual([{ id: 'hello', at: 3 }, { id: 'goodbye', at: 2 }, { id: 'hello', at: 1 }]);
  expect(lastPlayed()).toEqual(new Map([['hello', 3], ['goodbye', 2]]));
  clearPlayed();
  expect(loadPlayed()).toEqual([]);
});

test('keeps the latest 1,000 and drops invalid saved items', () => {
  for (let i = 0; i < 1002; i++) recordPlayed(`e${i}`, i);
  expect(loadPlayed()).toHaveLength(1000);
  expect(loadPlayed()[0].id).toBe('e1001');
  expect(normalizePlayed([{ id: 'a', at: 1 }, { id: 2, at: 1 }, null, { id: 'b' }])).toEqual([{ id: 'a', at: 1 }]);
});

test('the same item right after itself only updates its time (a replay, or Play after its preview)', () => {
  recordPlayed('hello', 1); recordPlayed('hello', 2); recordPlayed('tea', 3); recordPlayed('hello', 4);
  expect(loadPlayed()).toEqual([{ id: 'hello', at: 4 }, { id: 'tea', at: 3 }, { id: 'hello', at: 2 }]);
});

test('drops timestamps that cannot be rendered as dates and empty ids', () => {
  expect(normalizePlayed([
    { id: 'hello', at: 1 }, { id: 'bad-date', at: 1e20 }, { id: 'not-finite', at: Infinity },
    { id: 'nan', at: NaN }, { id: ' ', at: 2 }, { id: '', at: 3 },
  ])).toEqual([{ id: 'hello', at: 1 }]);
});

test('refused writes do not change the in-memory history or recency', () => {
  recordPlayed('hello', 1);
  const write = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new DOMException('Storage unavailable', 'QuotaExceededError'); });
  try {
    expect(clearPlayed()).toBe(false);
    expect(recordPlayed('goodbye', 2)).toBe(false);
    expect(loadPlayed()).toEqual([{ id: 'hello', at: 1 }]);
    expect(lastPlayed()).toEqual(new Map([['hello', 1]]));
  } finally { write.mockRestore(); }
  expect(JSON.parse(localStorage.getItem('fas:sayback:played')!)).toEqual([{ id: 'hello', at: 1 }]);
});
