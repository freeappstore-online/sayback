// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { buildOrder, defaultSettings, formatClock, loadSettings, normalizeSettings, saveSettings, stopReason } from './session';

beforeEach(() => localStorage.clear());

const entries = (n: number) => Array<string | null>(n).fill(null);

test('buildOrder keeps queue order', () => {
  expect(buildOrder(entries(4), { shuffle: false, first: 2 })).toEqual([0, 1, 2, 3]);
});

test('buildOrder shuffles the rest but keeps the chosen entry first', () => {
  const order = buildOrder(entries(5), { shuffle: true, first: 2, random: () => 0 });
  expect(order[0]).toBe(2);
  expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  expect(order).not.toEqual([2, 0, 1, 3, 4]);
});

test('a fresh shuffle avoids reopening the saved item, even without play history', () => {
  expect(buildOrder(entries(3), { shuffle: true, avoidFirst: 1, random: () => 0 })).toEqual([2, 1, 0]);
  // An explicit choice still takes priority, and a single available item remains playable.
  expect(buildOrder(entries(3), { shuffle: true, first: 1, avoidFirst: 1, random: () => 0 })[0]).toBe(1);
  expect(buildOrder(entries(1), { shuffle: true, avoidFirst: 0 })).toEqual([0]);
});

test('avoiding the saved conversation keeps every conversation together and starts at its first line', () => {
  expect(buildOrder([null, 'a', 'a', 'b', 'b'], { shuffle: true, avoidFirst: 2, random: () => 0 }))
    .toEqual([3, 4, 1, 2, 0]);
  expect(buildOrder(['a', 'a'], { shuffle: true, avoidFirst: 1 })).toEqual([0, 1]);
});

// sayback#34: a conversation's lines stay together and in order when shuffling; its block leads when one of its lines is chosen.
test('buildOrder shuffles conversations as whole blocks', () => {
  const groups = [null, null, 'a', 'a', 'a', 'b', 'b'];
  for (let k = 0; k < 20; k++) {
    const order = buildOrder(groups, { shuffle: true });
    const pos = (i: number) => order.indexOf(i);
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([pos(3) - pos(2), pos(4) - pos(3), pos(6) - pos(5)]).toEqual([1, 1, 1]);
  }
  expect(buildOrder(groups, { shuffle: true, first: 3, random: () => 0 }).slice(0, 3)).toEqual([2, 3, 4]);
});

// sayback#40: shuffling plays what was never played, or played longest ago, first; a conversation counts by its latest line.
test('buildOrder shuffles the least recently played first', () => {
  const played = [0, 500, 0, 100, 50, 0, 300];
  const groups = [null, null, null, null, 'a', 'a', null];
  for (let k = 0; k < 20; k++) {
    const order = buildOrder(groups, { shuffle: true, recency: (i) => played[i] });
    expect(order.slice(0, 2).sort()).toEqual([0, 2]);
    expect(order.slice(2)).toEqual([4, 5, 3, 6, 1]);
  }
});

test('stopReason: max phrases, then time, then the end of a queue that does not loop', () => {
  const base = { completed: 1, maxPhrases: 0, expired: false, atEnd: false, loop: false };
  expect(stopReason(base)).toBeNull();
  expect(stopReason({ ...base, completed: 3, maxPhrases: 3 })).toBe('max');
  expect(stopReason({ ...base, expired: true })).toBe('time');
  expect(stopReason({ ...base, atEnd: true })).toBe('end');
  expect(stopReason({ ...base, atEnd: true, loop: true })).toBeNull();
  // A finished conversation stops the session unless it loops (sayback#34).
  expect(stopReason({ ...base, talkDone: true })).toBe('conversation');
  expect(stopReason({ ...base, talkDone: true, loop: true })).toBeNull();
  expect(stopReason({ ...base, talkDone: true, maxPhrases: 1 })).toBe('max');
});

test('formatClock rounds up to whole seconds', () => {
  expect(formatClock(90_000)).toBe('1:30');
  expect(formatClock(400)).toBe('0:01');
  expect(formatClock(-5)).toBe('0:00');
});

test('with nothing saved, the defaults apply', () => {
  expect(loadSettings()).toEqual(defaultSettings);
  expect(defaultSettings).toMatchObject({ sourceRate: 1, targetRate: 1, repeatCount: 1, showPinyin: true, hideTarget: false });
});

test('saved settings are read back after a reload', () => {
  const saved = { ...defaultSettings, reverse: true, thinkingSec: 3, sessionMinutes: 10, maxPhrases: 20, loop: true, shuffle: true, repeatCount: 3, sourceRate: 1.25, targetRate: 0.75, showPinyin: false, hideTarget: true, continueConversations: true };
  expect(saveSettings(saved)).toBe(true);
  expect(loadSettings()).toEqual(saved);
});

test('the settings write boundary stores the same normalized limits used after reload', () => {
  expect(saveSettings({ ...defaultSettings, maxPhrases: 99999, repeatCount: 42, sourceRate: 20 })).toBe(true);
  expect(JSON.parse(localStorage.getItem('fas:sayback:settings')!)).toMatchObject({ maxPhrases: 999, repeatCount: 5, sourceRate: 2 });
  expect(loadSettings()).toMatchObject({ maxPhrases: 999, repeatCount: 5, sourceRate: 2 });
});

test('invalid or missing saved values fall back field by field', () => {
  const settings = normalizeSettings({ thinkingSec: 99, practiceSec: 'x', maxPhrases: 4.7, repeatCount: 0, sourceRate: 3, targetRate: 1.85, defaultTopic: 'nope', defaultMode: 'songs', loop: 'yes', shuffle: true, extra: 1 });
  expect(settings).toEqual({ ...defaultSettings, thinkingSec: 5, maxPhrases: 4, repeatCount: 1, sourceRate: 2, targetRate: 1.85, shuffle: true });
  expect(normalizeSettings(null)).toEqual(defaultSettings);
  expect(normalizeSettings('text')).toEqual(defaultSettings);
  // A single speed saved before sayback#18 seeds both sides.
  expect(normalizeSettings({ playbackRate: 0.5, targetRate: 0.75 })).toMatchObject({ sourceRate: 0.5, targetRate: 0.75 });
  // The Kai typeface was removed (sayback#17); a saved choice falls back to the default.
  expect(normalizeSettings({ translationFont: 'kai' }).translationFont).toBe(defaultSettings.translationFont);
});

test('an unreadable saved value gives the defaults and is not overwritten', () => {
  localStorage.setItem('fas:sayback:settings', '{broken');
  expect(loadSettings()).toEqual(defaultSettings);
  expect(localStorage.getItem('fas:sayback:settings')).toBe('{broken');
});

test('hands-free mode is off by default and its settings are read back or repaired', () => {
  expect(defaultSettings).toMatchObject({ handsFree: false, commandLangs: 'both', commandTimeoutSec: 15, onNoCommand: 'continue' });
  expect(normalizeSettings({ handsFree: true, commandLangs: 'zh', commandTimeoutSec: 30, onNoCommand: 'stop' })).toMatchObject({ handsFree: true, commandLangs: 'zh', commandTimeoutSec: 30, onNoCommand: 'stop' });
  expect(normalizeSettings({ handsFree: 'yes', commandLangs: 'fr', commandTimeoutSec: -4, onNoCommand: 'quit' })).toMatchObject({ handsFree: false, commandLangs: 'both', commandTimeoutSec: 0, onNoCommand: 'continue' });
});

test('the pronunciation check settings are off by default and validated', () => {
  expect(defaultSettings).toMatchObject({ checkPronunciation: false, replayMissed: false, keepHistory: false });
  expect(normalizeSettings({ checkPronunciation: true, replayMissed: 'yes', keepHistory: true })).toMatchObject({ checkPronunciation: true, replayMissed: false, keepHistory: true });
});

// sayback#32: a new pass of a looping session pins nothing first; unshuffled it is the whole queue in order.
