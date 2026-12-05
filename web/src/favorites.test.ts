// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { favoriteCards, loadFavorites, mergeFavoriteChanges, normalizeFavorites, saveFavorites } from './favorites';
import { loadPack, type Entry } from './data/packLoader';

const pack = loadPack();
const own: Entry = { id: 'own_saved', en: 'My phrase', zh: '我的句子', pinyin: 'wǒ de jùzi', type: 'phrase', topic: 'my-phrases', difficulty: '' };
beforeEach(() => localStorage.clear());

test('favorites survive a reload and malformed or duplicate ids are dropped', () => {
  expect(loadFavorites()).toEqual([]);
  expect(normalizeFavorites(['hello', 'hello', null, 5, '', 'bad id', 'own_saved', 'doctor-2'])).toEqual(['hello', 'own_saved', 'doctor-2']);
  expect(normalizeFavorites({ hello: true })).toEqual([]);
  expect(saveFavorites(['hello', 'doctor-2', own.id])).toBe(true);
  expect(loadFavorites()).toEqual(['hello', 'doctor-2', own.id]);
  expect(saveFavorites(['doctor-2'])).toBe(true);
  expect(loadFavorites()).toEqual(['doctor-2']);
});

test('resolves individual saved cards in saved order and ignores retired or deleted cards', () => {
  const ids = ['doctor-2', 'hello', 'water', own.id, 'retired-card', 'own_deleted'];
  const cards = favoriteCards(ids, pack, [own], 'all', []);
  expect(cards.map((e) => e.id)).toEqual(ids.slice(0, 4));
  expect(cards[0]).toHaveProperty('speaker', 'B');
  expect(favoriteCards(ids, pack, [], 'all', []).map((e) => e.id)).toEqual(ids.slice(0, 3));
});

test('difficulty and type filter favorite conversation lines by their conversation metadata', () => {
  const ids = ['doctor-2', 'hello', 'water', own.id];
  expect(favoriteCards(ids, pack, [own], 'intermediate', []).map((e) => e.id)).toEqual(['doctor-2']);
  expect(favoriteCards(ids, pack, [own], 'all', ['conversation']).map((e) => e.id)).toEqual(['doctor-2']);
  expect(favoriteCards(ids, pack, [own], 'all', ['word']).map((e) => e.id)).toEqual(['water']);
  expect(favoriteCards(ids, pack, [own], 'all', ['phrase']).map((e) => e.id)).toEqual(['hello', own.id]);
});

test('a stale tab applies only its own favorite changes without losing another tab additions or restoring removals', () => {
  expect(mergeFavoriteChanges([], ['water'], ['hello'])).toEqual(['hello', 'water']);
  expect(mergeFavoriteChanges(['hello'], ['hello', 'water'], [])).toEqual(['water']);
  expect(mergeFavoriteChanges(['hello'], [], ['hello', 'water'])).toEqual(['water']);
});
