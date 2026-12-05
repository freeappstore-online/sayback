import {expect,test} from 'vitest'; import {loadPack} from '../data/packLoader'; import {filterEntries, toggleIn, topicLabel, topics} from './filters';
test('filters combine',()=>{const result=filterEntries(loadPack().entries,'food','beginner',['word']); expect(result.length).toBeGreaterThan(0); expect(result.every(e=>e.topic==='food'&&e.difficulty==='beginner'&&e.type==='word')).toBe(true);});
test('topics come from the pack, in its order, with labels',()=>{const pack=loadPack(); expect(topics).toEqual(['all','favorites',...pack.topics.map(t=>t.id),'my-phrases']); expect(topicLabel('my-phrases')).toBe('My phrases'); expect(topicLabel('favorites')).toBe('Favorites'); for(const t of pack.topics) expect(topicLabel(t.id)).toBe(t.label); expect(topicLabel('all')).toBe('All');});

test('several types together, none is every type; toggling keeps the options order (sayback#34)', () => {
  const entries = loadPack().entries;
  expect(filterEntries(entries, 'all', 'all', ['phrase', 'word'])).toHaveLength(entries.length);
  expect(filterEntries(entries, 'all', 'all', [])).toHaveLength(entries.length);
  expect(filterEntries(entries, 'all', 'all', ['word']).every((e) => e.type === 'word')).toBe(true);
  expect(toggleIn(['a', 'b', 'c'], ['c'], 'a')).toEqual(['a', 'c']);
  expect(toggleIn(['a', 'b', 'c'], ['a', 'c'], 'a')).toEqual(['c']);
});
