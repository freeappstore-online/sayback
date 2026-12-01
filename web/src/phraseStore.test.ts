// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { loadPhrases, newId, normalizePhrases, pinyinFor, savePhrases, toEntry, validatePhrase } from './phraseStore';

beforeEach(() => localStorage.clear());

const draft = { en: ' Good luck ', zh: ' 祝你好运 ', pinyin: '', type: 'phrase', difficulty: '' };

test('both texts are required and the Mandarin needs Chinese characters', () => {
  expect(validatePhrase(draft)).toEqual({});
  expect(validatePhrase({ ...draft, en: ' ', zh: '' })).toEqual({ en: 'Enter the English text.', zh: 'Enter the Mandarin text.' });
  expect(validatePhrase({ ...draft, zh: 'hello' }).zh).toMatch(/Chinese characters/);
  expect(validatePhrase({ ...draft, zh: 'OK 好' })).toEqual({});
});

test('an own entry has an own_ id, the My phrases topic and trimmed texts', () => {
  const id = newId();
  expect(id).toMatch(/^own_./);
  expect(toEntry(draft, id)).toEqual({ id, en: 'Good luck', zh: '祝你好运', pinyin: '', topic: 'my-phrases', difficulty: '', type: 'phrase' });
});

test('pinyin is tone-marked and read from the characters', async () => {
  expect(await pinyinFor('你好')).toBe('nǐ hǎo');
});

test('saved phrases survive a reload and invalid ones are dropped', () => {
  const a = toEntry({ ...draft, difficulty: 'beginner', type: 'word' }, 'own_a');
  expect(savePhrases([a])).toBe(true);
  expect(loadPhrases()).toEqual([a]);
  expect(normalizePhrases([a, a, { ...a, id: 'hello' }, { ...a, id: 'own_b', zh: 'abc' }, { ...a, id: 'own_c', en: '' }, null, 'x'])).toEqual([a]);
  expect(normalizePhrases({ ...a })).toEqual([]);
  expect(normalizePhrases([{ ...a, type: 'sentence', difficulty: 'expert' }])).toEqual([{ ...a, type: 'phrase', difficulty: '' }]);
});

test('nothing saved gives no phrases', () => {
  expect(loadPhrases()).toEqual([]);
});
