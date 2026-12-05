// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { listenForCommand } from './listener';
import { MockRecognition } from './mockRecognition';

const handlers = () => ({ onCommand: vi.fn(), onTimeout: vi.fn(), onError: vi.fn() });
beforeEach(() => { vi.useFakeTimers(); MockRecognition.instances = []; vi.stubGlobal('webkitSpeechRecognition', MockRecognition); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('a command word ends listening', () => {
  const h = handlers();
  listenForCommand({ langs: 'en', timeoutMs: 5000, ...h });
  MockRecognition.last.say('hello');
  expect(h.onCommand).not.toHaveBeenCalled();
  MockRecognition.last.say('um', 'next');
  expect(h.onCommand).toHaveBeenCalledExactlyOnceWith('next');
  vi.advanceTimersByTime(10000);
  expect(h.onTimeout).not.toHaveBeenCalled();
  expect(MockRecognition.instances).toHaveLength(1);
});

test('an interim command cannot act before the final transcript corrects it', () => {
  const h = handlers();
  listenForCommand({ langs: 'en', timeoutMs: 5000, ...h });
  const recognition = MockRecognition.last;
  const interim = Object.assign([{ transcript: 'next', confidence: 0.9 }], { isFinal: false });
  recognition.onresult?.({ resultIndex: 0, results: [interim] });
  expect(h.onCommand).not.toHaveBeenCalled();
  expect(recognition.abort).not.toHaveBeenCalled();
  recognition.say('nextdoor');
  expect(h.onCommand).not.toHaveBeenCalled();
  recognition.say('stop');
  expect(h.onCommand).toHaveBeenCalledExactlyOnceWith('stop');
  vi.advanceTimersByTime(5000);
  expect(h.onTimeout).not.toHaveBeenCalled();
});

test('an interim Mandarin command keeps the timeout and cancellation active', () => {
  const h = handlers();
  listenForCommand({ langs: 'zh', timeoutMs: 1000, ...h });
  const recognition = MockRecognition.last;
  const interim = Object.assign([{ transcript: '再来', confidence: 0.9 }], { isFinal: false });
  recognition.onresult?.({ resultIndex: 0, results: [interim] });
  expect(h.onCommand).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1000);
  expect(h.onTimeout).toHaveBeenCalledOnce();
  expect(recognition.abort).toHaveBeenCalledOnce();
  recognition.say('再来');
  expect(h.onCommand).not.toHaveBeenCalled();
});

test('no command within the timeout calls onTimeout once and stops listening', () => {
  const h = handlers();
  listenForCommand({ langs: 'en', timeoutMs: 3000, ...h });
  vi.advanceTimersByTime(2999);
  expect(h.onTimeout).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(h.onTimeout).toHaveBeenCalledTimes(1);
  expect(MockRecognition.last.abort).toHaveBeenCalled();
});

test('a timeout of 0 waits for ever', () => {
  const h = handlers();
  listenForCommand({ langs: 'en', timeoutMs: 0, ...h });
  vi.advanceTimersByTime(600000);
  expect(h.onTimeout).not.toHaveBeenCalled();
});

test('recognition that ends on its own restarts, alternating languages for both', () => {
  const h = handlers();
  listenForCommand({ langs: 'both', timeoutMs: 0, ...h });
  expect(MockRecognition.last.lang).toBe('en-US');
  MockRecognition.last.end();
  vi.advanceTimersByTime(300);
  expect(MockRecognition.instances).toHaveLength(2);
  expect(MockRecognition.last.lang).toBe('zh-CN');
  MockRecognition.last.say('停');
  expect(h.onCommand).toHaveBeenCalledWith('stop');
});

test('cancel stops everything', () => {
  const h = handlers();
  const l = listenForCommand({ langs: 'en', timeoutMs: 1000, ...h });
  l.cancel();
  expect(MockRecognition.last.abort).toHaveBeenCalled();
  vi.advanceTimersByTime(5000);
  expect(h.onTimeout).not.toHaveBeenCalled();
});

test('routine errors keep listening, blocked microphone is reported', () => {
  const h = handlers();
  listenForCommand({ langs: 'en', timeoutMs: 0, ...h });
  MockRecognition.last.fail('no-speech');
  expect(h.onError).not.toHaveBeenCalled();
  MockRecognition.last.fail('not-allowed');
  expect(h.onError).toHaveBeenCalledWith('not-allowed');
});
