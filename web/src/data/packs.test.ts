import { describe, expect, test } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { DIFFICULTIES, loadPack, type Conversation, type Entry, type Line, type PackManifest } from './packLoader';
import { syllableCount, validatePack, type Allowlist } from './packValidation';
import allowlist from './packs/en-zh-v1.allowlist.json';
import bundledIds from '../audio/bundled.json';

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

// The bundled set is frozen (#24): bundled.json names exactly the entries with both files, so the app never asks for a missing one (#30).
test('bundled.json lists exactly the entries that have both bundled recordings', () => {
  const has = (id: string) => (['en', 'zh'] as const).every((l) => existsSync(new URL(`../../public/audio/en-zh-v1/${id}-${l}.m4a`, import.meta.url)));
  expect(bundledIds.every(has)).toBe(true);
  expect(pack.entries.filter((e) => has(e.id)).map((e) => e.id).sort()).toEqual(bundledIds);
});

test('the first 32 ids are unchanged and core', () => {
  expect(pack.entries.slice(0, 3).map((e) => e.id)).toEqual(['hello', 'good-morning', 'good-evening']);
  expect(pack.entries.filter((e) => e.core)).toHaveLength(32);
});

describe('the validator reports', () => {
  const entry: Entry = { id: 'x-one', en: 'One', zh: '一', pinyin: 'yī', topic: 'numbers', difficulty: 'beginner', type: 'word' };
  const check = (patch: Partial<Entry>, extra: Entry[] = [], allow: Allowlist = {}) =>
    validatePack({ ...pack, topics: [{ id: 'numbers', label: 'Numbers' }], entries: [{ ...entry, ...patch }, ...extra], conversations: [] } as PackManifest, allow);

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

describe('the conversations', () => {
  const lines = pack.conversations.flatMap((c) => c.lines);
  test('are about thirty dialogs of 6 to 20 lines, both speakers, at every difficulty', () => {
    expect(pack.conversations.length).toBeGreaterThanOrEqual(30);
    for (const c of pack.conversations) {
      expect(c.lines.length, c.id).toBeGreaterThanOrEqual(6);
      expect(c.lines.length, c.id).toBeLessThanOrEqual(20);
      expect(new Set(c.lines.map((l) => l.speaker)), c.id).toEqual(new Set(['A', 'B']));
    }
    for (const d of DIFFICULTIES) expect(pack.conversations.filter((c) => c.difficulty === d).length, d).toBeGreaterThanOrEqual(5);
  });
  test('line ids never collide with entry ids and name no bundled recording', () => {
    const ids = new Set(pack.entries.map((e) => e.id));
    expect(lines.filter((l) => ids.has(l.id))).toEqual([]);
    expect(lines.filter((l) => existsSync(new URL(`../../public/audio/en-zh-v1/${l.id}-zh.m4a`, import.meta.url)))).toEqual([]);
  });

  const base = pack.conversations[0];
  const check = (patch: Partial<Conversation>, lineAt?: Partial<Line>) => {
    const c = { ...base, ...patch, lines: lineAt ? base.lines.map((l, i) => (i === 1 ? { ...l, ...lineAt } : l)) : (patch.lines ?? base.lines) };
    return validatePack({ ...pack, entries: [], conversations: [c] } as PackManifest).filter((p) => !p.startsWith('topic '));
  };
  test('a valid conversation as fine', () => expect(check({})).toEqual([]));
  test('an unknown topic or difficulty, or a missing title', () => {
    expect(check({ topic: 'nope' }).join()).toContain('unknown topic');
    expect(check({ difficulty: 'expert' }).join()).toContain('unknown difficulty');
    expect(check({ title: ' ' }).join()).toContain('missing or empty title');
  });
  test('a line problem: id, speaker, Chinese text, pinyin', () => {
    expect(check({}, { id: 'Not Kebab' }).join()).toContain('not kebab-case');
    expect(check({}, { id: base.lines[0].id }).join()).toContain('duplicate id');
    expect(check({}, { speaker: 'C' }).join()).toContain('speaker must be A or B');
    expect(check({}, { zh: '好ok' }).join()).toContain('characters other than Chinese');
    expect(check({}, { pinyin: 'nǐ' }).join()).toContain('syllables for');
  });
  test('a line id that is also an entry id', () => {
    const entry: Entry = { id: base.lines[0].id, en: 'One', zh: '一', pinyin: 'yī', topic: base.topic, difficulty: 'beginner', type: 'word' };
    expect(validatePack({ ...pack, entries: [entry], conversations: [base] } as PackManifest, allowlist as Allowlist).join()).toContain('duplicate id');
  });
  test('a dialog with one speaker only', () => {
    expect(check({ lines: base.lines.map((l) => ({ ...l, speaker: 'A' })) }).join()).toContain('needs both speakers');
  });
});

test('syllables are counted from the vowels, so words and apostrophes do not matter', () => {
  expect(syllableCount("bù hǎoyìsi")).toBe(4);
  expect(syllableCount("wǎn'ān")).toBe(2);
  expect(syllableCount("nǚ'ér")).toBe(2);
  expect(syllableCount('xiōngdì jiěmèi')).toBe(4);
});
