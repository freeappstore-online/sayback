// @vitest-environment happy-dom
import { beforeEach, expect, test } from 'vitest';
import { buildOrder, defaultSettings, formatClock, loadSettings, normalizeSettings, saveSettings, stopReason } from './session';

beforeEach(() => localStorage.clear());

test('buildOrder starts at the chosen entry and keeps queue order', () => {
  expect(buildOrder(4, 0, false)).toEqual([0, 1, 2, 3]);
  expect(buildOrder(4, 2, false)).toEqual([2, 3]);
});

test('buildOrder shuffles the rest but keeps the chosen entry first', () => {
  const order = buildOrder(5, 2, true, () => 0);
  expect(order[0]).toBe(2);
  expect([...order].sort()).toEqual([0, 1, 2, 3, 4]);
  expect(order).not.toEqual([2, 0, 1, 3, 4]);
});

test('stopReason: max phrases, then time, then the end of a queue that does not loop', () => {
  const base = { completed: 1, maxPhrases: 0, expired: false, atEnd: false, loop: false };
  expect(stopReason(base)).toBeNull();
  expect(stopReason({ ...base, completed: 3, maxPhrases: 3 })).toBe('max');
  expect(stopReason({ ...base, expired: true })).toBe('time');
  expect(stopReason({ ...base, atEnd: true })).toBe('end');
  expect(stopReason({ ...base, atEnd: true, loop: true })).toBeNull();
});

test('formatClock rounds up to whole seconds', () => {
  expect(formatClock(90_000)).toBe('1:30');
  expect(formatClock(400)).toBe('0:01');
  expect(formatClock(-5)).toBe('0:00');
});

test('with nothing saved, the defaults apply', () => {
  expect(loadSettings()).toEqual(defaultSettings);
  expect(defaultSettings).toMatchObject({ sourceRate: 1, targetRate: 1, repeatCount: 1, showPinyin: true, hideTarget: false, defaultTopic: 'all' });
});

test('saved settings are read back after a reload', () => {
  const saved = { ...defaultSettings, reverse: true, thinkingSec: 3, sessionMinutes: 10, maxPhrases: 20, loop: true, shuffle: true, repeatCount: 3, sourceRate: 1.25, targetRate: 0.75, showPinyin: false, hideTarget: true, defaultTopic: 'food', defaultDifficulty: 'beginner', defaultType: 'conversation' };
  expect(saveSettings(saved)).toBe(true);
  expect(loadSettings()).toEqual(saved);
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
test('buildOrder with start = length orders the whole queue', () => {
  expect(buildOrder(4, 4, false)).toEqual([0, 1, 2, 3]);
  const seq = [0.9, 0.1, 0.5];
  expect(buildOrder(4, 4, true, () => seq.shift() ?? 0).sort()).toEqual([0, 1, 2, 3]);
  expect(buildOrder(3, 3, true, () => 0)[0]).not.toBe(0);
});
