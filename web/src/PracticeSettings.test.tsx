// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { defaultSettings } from './session';
import { PracticeSettings } from './PracticeSettings';

const mocks = vi.hoisted(() => ({ request: vi.fn(), toast: vi.fn() }));
vi.mock('@freeappstore/sdk/ui', () => ({ useToast: () => ({ show: mocks.toast }) }));
vi.mock('./speech/recognizer', () => ({ isRecognitionSupported: () => true, requestMicrophone: mocks.request }));
vi.mock('./OfflineDownload', () => ({ OfflineDownload: () => null }));

let root: Root;
let host: HTMLDivElement;
const change = vi.fn(() => true);
const names = {
  handsFree: 'Wait for a spoken command instead of moving on',
  checkPronunciation: 'Listen to me say the phrase and compare it',
} as const;
async function mount() {
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () => { root.render(<PracticeSettings settings={defaultSettings} phrases={[]} onChange={change} onOpenPhrases={() => {}} />); });
}
function toggle(key: keyof typeof names) {
  return [...host.querySelectorAll('label')].find((label) => label.textContent?.includes(names[key]))!.querySelector('input')!;
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); mocks.request.mockReset(); mocks.toast.mockReset(); change.mockClear();
});
afterEach(async () => { await act(async () => root?.unmount()); });

for (const key of ['handsFree', 'checkPronunciation'] as const) {
  for (const granted of [true, false]) {
    test(`ignores a late ${granted ? 'grant' : 'refusal'} for ${key} after leaving Settings and allows retry`, async () => {
      let resolve!: (granted: boolean) => void;
      mocks.request.mockImplementationOnce(() => new Promise<boolean>((done) => { resolve = done; })).mockResolvedValue(true);
      await mount();
      await act(async () => { toggle(key).click(); });
      expect(toggle(key).disabled).toBe(true);
      expect(mocks.request).toHaveBeenCalledOnce();
      await act(async () => root.unmount());
      await act(async () => { resolve(granted); });
      expect(change).not.toHaveBeenCalled();
      expect(mocks.toast).not.toHaveBeenCalled();
      await mount();
      expect(toggle(key).disabled).toBe(false);
      await act(async () => { toggle(key).click(); });
      expect(mocks.request).toHaveBeenCalledTimes(2);
      expect(change).toHaveBeenCalledExactlyOnceWith({ [key]: true });
    });
  }
}

test('only one permission request can start before the pending state renders', async () => {
  let resolve!: (granted: boolean) => void;
  mocks.request.mockImplementation(() => new Promise<boolean>((done) => { resolve = done; }));
  await mount();
  await act(async () => { toggle('handsFree').click(); toggle('checkPronunciation').click(); });
  expect(mocks.request).toHaveBeenCalledOnce();
  await act(async () => { resolve(true); });
  expect(change).toHaveBeenCalledExactlyOnceWith({ handsFree: true });
});
