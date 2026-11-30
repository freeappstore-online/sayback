import { describe, expect, test } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { loadPack, type Entry, type PackManifest } from './packLoader';
import { syllableCount, validatePack, type Allowlist } from './packValidation';
import allowlist from './packs/en-zh-v1.allowlist.json';

const pack = loadPack();

test('the pack passes validation', () => {
  expect(validatePack(pack, allowlist as Allowlist)).toEqual([]);
});

// Only the core entries need bundled recordings (precached for offline use). All other audio comes from the
// platform's community generation and is never rendered locally (docs/audio-generation.md).
test('every core entry has both bundled recordings', () => {
  const missing = pack.entries.filter((e) => e.core).flatMap((e) => (['en', 'zh'] as const).map((l) => `${e.id}-${l}.m4a`))
    .filter((f) => { const p = new URL(`../../public/audio/en-zh-v1/${f}`, import.meta.url); return !existsSync(p) || statSync(p).size === 0; });
  expect(missing).toEqual([]);
});

test('the first 32 ids are unchanged and core', () => {
  expect(pack.entries.slice(0, 3).map((e) => e.id)).toEqual(['hello', 'good-morning', 'good-evening']);
  expect(pack.entries.filter((e) => e.core)).toHaveLength(32);
});

describe('the validator reports', () => {
  const entry: Entry = { id: 'x-one', en: 'One', zh: '一', pinyin: 'yī', topic: 'numbers', difficulty: 'beginner', type: 'word' };
  const check = (patch: Partial<Entry>, extra: Entry[] = [], allow: Allowlist = {}) =>
    validatePack({ ...pack, topics: [{ id: 'numbers', label: 'Numbers' }], entries: [{ ...entry, ...patch }, ...extra] } as PackManifest, allow);

  test('a valid entry as fine', () => expect(check({})).toEqual([]));
  test('duplicate ids', () => expect(check({}, [{ ...entry }]).join()).toContain('duplicate id'));
  test('a missing field', () => expect(check({ pinyin: undefined as unknown as string }).join()).toContain('missing or empty pinyin'));
  test('empty text', () => expect(check({ en: '  ' }).join()).toContain('missing or empty en'));
  test('an unknown topic, difficulty and type', () => {
    expect(check({ topic: 'nope' }).join()).toContain('unknown topic');
    expect(check({ difficulty: 'expert' }).join()).toContain('unknown difficulty');
    expect(check({ type: 'sentence' }).join()).toContain('unknown type');
  });
  test('a pinyin syllable count that differs from the characters', () => expect(check({ zh: '你好', pinyin: 'nǐ' }).join()).toContain('1 syllables for 2 characters'));
  test('pinyin that disagrees with pinyin-pro', () => expect(check({ zh: '你好', pinyin: 'nǐ hāo' }).join()).toContain('disagrees with pinyin-pro'));
  test('a wrong 不 sandhi', () => expect(check({ zh: '不客气', pinyin: 'bù kèqi' }).join()).toContain('disagrees'));
  test('the pack conventions as fine', () => {
    expect(check({ zh: '你好', pinyin: 'nǐ hǎo' })).toEqual([]);
    expect(check({ zh: '不客气', pinyin: 'bú kèqi' })).toEqual([]);
    expect(check({ zh: '谢谢！', pinyin: 'xièxie!' })).toEqual([]);
  });
  test('a reviewed difference only while it is listed and still differs', () => {
    const wrong = { zh: '我想吐', pinyin: 'wǒ xiǎng tù' };
    expect(check(wrong).join()).toContain('disagrees');
    expect(check(wrong, [], { 'x-one': 'wǒ xiǎng tǔ' })).toEqual([]);
    expect(check({ zh: '你好', pinyin: 'nǐ hǎo' }, [], { 'x-one': 'nǐ hǎo' }).join()).toContain('allowlisted but pinyin-pro now agrees');
  });
});

test('syllables are counted from the vowels, so words and apostrophes do not matter', () => {
  expect(syllableCount("bù hǎoyìsi")).toBe(4);
  expect(syllableCount("wǎn'ān")).toBe(2);
  expect(syllableCount("nǚ'ér")).toBe(2);
  expect(syllableCount('xiōngdì jiěmèi')).toBe(4);
});
