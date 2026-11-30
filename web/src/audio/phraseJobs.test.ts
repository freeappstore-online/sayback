import { expect, test } from 'vitest';
import { loadPack } from '../data/packLoader';
import { clipKey, phraseJobs } from './phraseJobs.mjs';

test('builds one job per entry and language, keyed by id and language', () => {
  const entries = loadPack().entries;
  const zh = phraseJobs(entries, 'zh');
  expect(zh).toHaveLength(entries.length);
  expect(zh[0]).toEqual({ key: 'hello-zh', input: { text: '你好' } });
  expect(phraseJobs(entries, 'en')[0]).toEqual({ key: 'hello-en', input: { text: 'Hello' } });
  expect(new Set(zh.map((job) => job.key)).size).toBe(entries.length);
  expect(clipKey('hello', 'zh')).toBe('hello-zh');
});

test('refuses an entry without text for the language', () => {
  expect(() => phraseJobs([{ id: 'x', en: 'X' }], 'zh')).toThrow('x: no zh text');
});
