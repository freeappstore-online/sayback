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
