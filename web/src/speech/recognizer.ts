/**
 * A small wrapper over the browser's Web Speech API `SpeechRecognition` (`webkitSpeechRecognition`
 * in Chrome and Safari): support detection, start/stop, language and result events. Hands-free
 * mode (sayback#7) uses it for command words; the pronunciation check (#8) reuses it.
 *
 * Nothing is stored. In Chrome the browser can send the audio to its vendor's servers.
 */

type SpeechAlternative = { transcript: string; confidence: number };
type SpeechResultLike = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type SpeechEventLike = { resultIndex: number; results: { length: number; [index: number]: SpeechResultLike } };
type SpeechErrorLike = { error: string };

/** The part of the browser's `SpeechRecognition` that the wrapper uses. */
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: ((e: SpeechErrorLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** One recognised utterance: the best guess first, then the browser's other guesses. */
export type SpeechResult = { transcript: string; alternatives: string[]; isFinal: boolean };

export type RecognizerOptions = {
  /** BCP 47 tag, for example `en-US` or `zh-CN`. */
  lang: string;
  /** Keep listening across pauses in speech. Default true. */
  continuous?: boolean;
  /** Report partial results as they form. Default true. */
  interimResults?: boolean;
  maxAlternatives?: number;
};

export type RecognizerHandlers = {
  onStart?: () => void;
  onResult?: (result: SpeechResult) => void;
  /** An error code from the browser, for example `no-speech`, `not-allowed` or `network`. */
  onError?: (code: string) => void;
  /** Recognition ended, on its own (silence, network) or after stop() or abort(). */
  onEnd?: () => void;
};

/** Errors that mean listening cannot work, as opposed to `no-speech` and `aborted`, which are routine. */
export const FATAL_ERRORS = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];

function constructorOf(): SpeechRecognitionCtor | undefined {
  const w = globalThis as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function isRecognitionSupported(): boolean {
  return constructorOf() !== undefined;
}

/**
 * Asks for the microphone once, so the browser's prompt appears when the user turns a feature on
 * rather than the first time it listens. The stream is stopped straight away. False when refused.
 */
export async function requestMicrophone(): Promise<boolean> {
  if (!navigator.mediaDevices?.getUserMedia) return true; // No separate prompt here: start() asks.
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

export class Recognizer {
  private recognition?: SpeechRecognitionLike;
  private active = false;

  constructor(private options: RecognizerOptions, private handlers: RecognizerHandlers = {}) {}

  get listening(): boolean {
    return this.active;
  }

  /** Starts listening. Reports `unsupported` through onError when the browser has no recognition. */
  start(): void {
    if (this.active) return;
    const Ctor = constructorOf();
    if (!Ctor) { this.handlers.onError?.('unsupported'); return; }
    const r = new Ctor();
    r.lang = this.options.lang;
    r.continuous = this.options.continuous ?? true;
    r.interimResults = this.options.interimResults ?? true;
    r.maxAlternatives = this.options.maxAlternatives ?? 3;
    r.onstart = () => { if (this.recognition === r && this.active) this.handlers.onStart?.(); };
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        // A result handler can finish/abort recognition. Do not deliver the rest of that browser event afterwards.
        if (this.recognition !== r || !this.active) return;
        const res = e.results[i];
        const alternatives = Array.from({ length: res.length }, (_, k) => res[k].transcript);
        if (alternatives.length) this.handlers.onResult?.({ transcript: alternatives[0], alternatives, isFinal: res.isFinal });
      }
    };
    r.onerror = (e) => { if (this.recognition === r && this.active) this.handlers.onError?.(e.error); };
    r.onend = () => {
      // Ignore the end of a session that was replaced or released.
      if (this.recognition !== r) return;
      this.active = false;
      this.recognition = undefined;
      this.handlers.onEnd?.();
    };
    this.recognition = r;
    this.active = true;
    try { r.start(); } catch { this.active = false; this.recognition = undefined; this.handlers.onError?.('start-failed'); }
  }

  /** Stops listening and delivers what was heard so far. */
  stop(): void { this.recognition?.stop(); }

  /** Stops listening and drops what was heard. onEnd is not called. */
  abort(): void {
    const r = this.recognition;
    if (!r) return;
    this.recognition = undefined;
    this.active = false;
    r.onstart = r.onend = r.onresult = r.onerror = null;
    r.abort();
  }
}
