import { describe, expect, it } from 'vitest';
import { loadPack } from '../data/packLoader';
import { checkPhrase, expectedSyllables, normalizeEnglish, normalizeMandarin } from './compare';

const pack = loadPack().entries;
const entry = (id: string) => pack.find((e) => e.id === id)!;
const zh = (id: string, ...heard: string[]) => { const e = entry(id); return checkPhrase('zh', { text: e.zh, pinyin: e.pinyin }, heard); };
const en = (id: string, ...heard: string[]) => checkPhrase('en', { text: entry(id).en }, heard);

describe('expected syllables', () => {
  it('cut every pack phrase into one syllable per character, keeping the pack tones', () => {
    for (const e of pack) {
      const s = expectedSyllables(e.zh, e.pinyin);
      expect(s.length, e.id).toBe(normalizeMandarin(e.zh).length);
      const packLetters = e.pinyin.toLowerCase().normalize('NFD').replace(/[^a-z̀-ͯ]/g, '').replace(/[̀-ͯ]/g, '');
      expect(s.map((x) => x.base).join('').replace(/v/g, 'u'), e.id).toBe(packLetters.replace(/ü/g, 'u'));
    }
  });
  it('shows tone marks, and none for the neutral tone', () => {
    expect(expectedSyllables('谢谢', 'xièxie').map((s) => s.shown)).toEqual(['xiè', 'xie']);
    expect(expectedSyllables('你好', 'nǐ hǎo').map((s) => s.shown)).toEqual(['nǐ', 'hǎo']);
  });
});

describe('Mandarin', () => {
  it('matches identical characters, ignoring punctuation, spaces and full-width forms', () => {
    expect(zh('hello', '你好').level).toBe('match');
    expect(zh('hello', '你好。').level).toBe('match');
    expect(zh('hello', ' 你 好！ ').level).toBe('match');
    expect(zh('how-much', '多少钱？').level).toBe('match');
    expect(zh('how-much', '多少钱?').level).toBe('match');
    expect(zh('hello', 'Ｈｅｌｌｏ，你好').level).toBe('match');
  });
  it('accepts the tone-sandhi reading of 你好 (ní hǎo) written with other characters', () => {
    expect(zh('hello', '尼好').level).toBe('match');
  });
  it('accepts 不客气 with either tone of 不, and a homophone of 客', () => {
    expect(zh('youre-welcome', '不客气').level).toBe('match');
    expect(zh('youre-welcome', '布客气').level).toBe('match'); // bù kè qì
    expect(zh('youre-welcome', '步客气').level).toBe('match');
    expect(zh('youre-welcome', '不客器').level).toBe('match'); // neutral tone of 气 passes any tone
  });
  it('is close when only tones differ, and names the syllable', () => {
    const r = zh('hello', '你豪'); // nǐ háo
    expect(r.level).toBe('close');
    expect(r.diffs).toEqual([{ text: 'hǎo 好', kind: 'tone' }]);
  });
  it('is missed when syllables are wrong or missing, with the differing syllables', () => {
    const wrong = zh('thank-you', '再见');
    expect(wrong.level).toBe('missed');
    expect(wrong.diffs.map((d) => d.kind)).toEqual(['wrong', 'wrong']);
    const missing = zh('hello', '你');
    expect(missing.level).toBe('missed');
    expect(missing.diffs).toEqual([{ text: 'hǎo 好', kind: 'missing' }]);
  });
  it('is close when one syllable of a longer phrase differs', () => {
    const r = zh('one-ticket', '请给我一张漂'); // piào -> piāo? 漂 piāo/piào: same base
    expect(['match', 'close']).toContain(r.level);
    expect(zh('one-ticket', '请给我一张桌').level).toBe('close');
  });
  it('reads digits as numbers', () => {
    expect(zh('five', '5').level).toBe('match');
    expect(zh('ten', '10').level).toBe('match');
    expect(zh('ten', '10。').level).toBe('match');
    expect(zh('ten', '５').level).toBe('missed');
    expect(normalizeMandarin('25')).toBe('二十五');
    expect(normalizeMandarin('110')).toBe('一一零');
    expect(normalizeMandarin('19')).toBe('十九');
  });
  it('takes the best of the alternatives', () => {
    expect(zh('hello', '你豪', '你好').level).toBe('match');
  });
  it('is missed when nothing was heard or only Latin letters', () => {
    expect(zh('hello').level).toBe('missed');
    expect(zh('hello', '', '  ').heard).toBe('');
    expect(zh('hello', 'hello').level).toBe('missed');
  });
});

describe('English', () => {
  it('ignores case, punctuation and full-width letters', () => {
    expect(en('hello', 'hello').level).toBe('match');
    expect(en('help', 'Help!').level).toBe('match');
    expect(en('one-ticket', 'one ticket please').level).toBe('match');
    expect(en('one-ticket', 'ＯＮＥ ticket, please.').level).toBe('match');
  });
  it('expands contractions and spells out numbers', () => {
    expect(en('i-am-lost', "I'm lost").level).toBe('match');
    expect(en('i-am-lost', 'I’m lost').level).toBe('match');
    expect(en('five', '5').level).toBe('match');
    expect(en('ten', '10').level).toBe('match');
    expect(normalizeEnglish('25 and 110')).toEqual(['twenty', 'five', 'and', 'one', 'one', 'zero']);
  });
  it('is close when one word of three or more differs, and names it', () => {
    const r = en('one-ticket', 'one ticket peas');
    expect(r.level).toBe('close');
    expect(r.diffs).toEqual([{ text: 'please', kind: 'wrong' }]);
  });
  it('is missed for a wrong or absent short phrase', () => {
    expect(en('hello', 'hallo').level).toBe('missed');
    expect(en('hello').level).toBe('missed');
    expect(en('thank-you', 'thank').diffs).toEqual([{ text: 'you', kind: 'missing' }]);
  });
});
