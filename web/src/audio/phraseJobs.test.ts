import { expect, test } from 'vitest';
import { loadPack } from '../data/packLoader';
import { clipKey, packJobs, phraseJobs } from './phraseJobs.mjs';

test('builds one job per entry and language, keyed by id and language', () => {
  const entries = loadPack().entries;
  const zh = phraseJobs(entries, 'zh');
  expect(zh).toHaveLength(entries.length);
  expect(zh[0]).toEqual({ key: 'hello-zh', input: { text: '你好' } });
  expect(phraseJobs(entries, 'en')[0]).toEqual({ key: 'hello-en', input: { text: 'Hello' } });
  expect(new Set(zh.map((job) => job.key)).size).toBe(entries.length);
  expect(clipKey('hello', 'zh')).toBe('hello-zh');
});

test('a pack is queued as its entries plus the lines of its conversations, keyed by line id', () => {
  const pack = loadPack();
  const lines = pack.conversations.flatMap((c) => c.lines);
  const zh = packJobs(pack, 'zh');
  expect(lines.length).toBeGreaterThan(60);
  expect(zh).toHaveLength(pack.entries.length + lines.length);
  expect(zh[pack.entries.length]).toEqual({ key: `${lines[0].id}-zh`, input: { text: lines[0].zh } });
  expect(packJobs(pack, 'en').at(-1)).toEqual({ key: `${lines.at(-1)!.id}-en`, input: { text: lines.at(-1)!.en } });
  expect(new Set(zh.map((job) => job.key)).size).toBe(zh.length);
});

test('refuses a pack whose line id repeats an entry id', () => {
  const entries = [{ id: 'a', en: 'A', zh: '一' }];
  expect(() => packJobs({ entries, conversations: [{ lines: [{ id: 'a', en: 'B', zh: '二' }] }] }, 'zh')).toThrow('duplicate job keys');
});

test('refuses an entry without text for the language', () => {
  expect(() => phraseJobs([{ id: 'x', en: 'X' }], 'zh')).toThrow('x: no zh text');
});
