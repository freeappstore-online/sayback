// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Recognizer, isRecognitionSupported, requestMicrophone } from './recognizer';
import { MockRecognition } from './mockRecognition';

beforeEach(() => { MockRecognition.instances = []; });
afterEach(() => vi.unstubAllGlobals());

test('support is detected for the standard and the webkit constructor', () => {
  expect(isRecognitionSupported()).toBe(false);
  vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
  expect(isRecognitionSupported()).toBe(true);
  vi.unstubAllGlobals();
  vi.stubGlobal('SpeechRecognition', MockRecognition);
  expect(isRecognitionSupported()).toBe(true);
});

test('start sets the language and reports results with their alternatives', () => {
  vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
  const onStart = vi.fn(), onResult = vi.fn();
  const r = new Recognizer({ lang: 'zh-CN' }, { onStart, onResult });
  r.start();
  expect(MockRecognition.last.lang).toBe('zh-CN');
  expect(onStart).toHaveBeenCalled();
  expect(r.listening).toBe(true);
  MockRecognition.last.say('下一个', '下一格');
  expect(onResult).toHaveBeenCalledWith({ transcript: '下一个', alternatives: ['下一个', '下一格'], isFinal: true });
});

test('stop ends the session; abort drops it without onEnd', () => {
  vi.stubGlobal('SpeechRecognition', MockRecognition);
  const onEnd = vi.fn();
  const r = new Recognizer({ lang: 'en-US' }, { onEnd });
  r.start(); r.stop();
  expect(onEnd).toHaveBeenCalledTimes(1);
  expect(r.listening).toBe(false);
  r.start(); r.abort();
  expect(MockRecognition.last.abort).toHaveBeenCalled();
  expect(onEnd).toHaveBeenCalledTimes(1);
  expect(r.listening).toBe(false);
});

test('errors are passed on, and starting without support reports unsupported', () => {
  const onError = vi.fn();
  new Recognizer({ lang: 'en-US' }, { onError }).start();
  expect(onError).toHaveBeenCalledWith('unsupported');
  vi.stubGlobal('SpeechRecognition', MockRecognition);
  const r = new Recognizer({ lang: 'en-US' }, { onError });
  r.start();
  MockRecognition.last.fail('not-allowed');
  expect(onError).toHaveBeenCalledWith('not-allowed');
});

test('requestMicrophone stops the stream and reports a refusal', async () => {
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValueOnce({ getTracks: () => [{ stop }] }).mockRejectedValueOnce(new Error('denied'));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  expect(await requestMicrophone()).toBe(true);
  expect(stop).toHaveBeenCalled();
  expect(await requestMicrophone()).toBe(false);
});
