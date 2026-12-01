import type { Page } from '@playwright/test';

type Spoken = { starts: { lang: string; whilePlaying: boolean }[]; micRequests: number; say: (text: string) => void; /** A recognizer is running. */ listening: () => boolean };
declare global { interface Window { __speech: Spoken } }

/** A fake SpeechRecognition (the app is given it as the browser's own) and a fake microphone prompt. */
export async function fakeRecognizer(page: Page, { mic = true }: { mic?: boolean } = {}) {
  await page.addInitScript((micAllowed) => {
    const playing = () => [...media].some((m) => !m.paused && !m.ended);
    const media = new Set<HTMLMediaElement>();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { media.add(this); return play.call(this); };
    let current: any;
    const speech: Spoken = {
      starts: [], micRequests: 0, listening: () => current !== undefined,
      say: (text) => { current?.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true })] }); },
    };
    window.__speech = speech;
    class Fake {
      lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
      onstart: any; onend: any; onresult: any; onerror: any;
      start() { current = this; speech.starts.push({ lang: this.lang, whilePlaying: playing() }); this.onstart?.(); }
      stop() { if (current === this) current = undefined; this.onend?.(); }
      abort() { if (current === this) current = undefined; }
    }
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: Fake, configurable: true });
    Object.defineProperty(window, 'SpeechRecognition', { value: Fake, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => { speech.micRequests++; if (!micAllowed) throw new DOMException('denied', 'NotAllowedError'); return { getTracks: () => [] }; } },
    });
  }, mic);
}

export async function seed(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript((value) => {
    if (!localStorage.getItem('fas:sayback:settings')) localStorage.setItem('fas:sayback:settings', JSON.stringify(value));
  }, settings);
}
