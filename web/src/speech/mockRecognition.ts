import { vi } from 'vitest';

/** A stand-in for the browser's SpeechRecognition. Tests drive it with say(), end() and fail(). */
export class MockRecognition {
  static instances: MockRecognition[] = [];
  lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
  onstart: (() => void) | null = null; onend: (() => void) | null = null;
  onresult: ((e: any) => void) | null = null; onerror: ((e: { error: string }) => void) | null = null;
  start = vi.fn(() => { this.onstart?.(); });
  stop = vi.fn(() => { this.onend?.(); });
  abort = vi.fn();
  constructor() { MockRecognition.instances.push(this); }
  static get last() { return MockRecognition.instances[MockRecognition.instances.length - 1]; }
  say(...alternatives: string[]) {
    const result = Object.assign(alternatives.map((transcript) => ({ transcript, confidence: 0.9 })), { isFinal: true });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
  end() { this.onend?.(); }
  fail(error: string) { this.onerror?.({ error }); }
}
