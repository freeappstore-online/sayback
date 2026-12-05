import { matchCommand, recognitionLangs, type Command, type CommandLangs } from './commands';
import { FATAL_ERRORS, Recognizer } from './recognizer';

export type ListenOptions = {
  langs: CommandLangs;
  /** Give up after this long without a command. 0 waits for ever. */
  timeoutMs: number;
  onCommand: (command: Command) => void;
  onTimeout: () => void;
  /** Listening cannot work (microphone blocked, no recognition). */
  onError: (code: string) => void;
};

const RESTART_MS = 200;

/**
 * Listens until a final command word is heard, the timeout passes or cancel() is called. The browser
 * ends recognition after silence, so it is restarted; with both languages it alternates between
 * them on each restart, because one recognizer hears one language.
 */
export function listenForCommand(o: ListenOptions): { cancel: () => void } {
  const langs = recognitionLangs(o.langs);
  let turn = 0;
  let done = false;
  let recognizer: Recognizer | undefined;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const cancel = () => {
    done = true;
    clearTimeout(restart);
    clearTimeout(timeout);
    recognizer?.abort();
    recognizer = undefined;
  };
  const begin = () => {
    if (done) return;
    const r = new Recognizer({ lang: langs[turn++ % langs.length], interimResults: false }, {
      onResult: (res) => {
        // Interim words can be revised ("next" can become "nextdoor"); only final speech may steer playback.
        if (!res.isFinal) return;
        for (const heard of res.alternatives) {
          const command = matchCommand(heard, o.langs);
          if (command) { cancel(); o.onCommand(command); return; }
        }
      },
      onError: (code) => { if (FATAL_ERRORS.includes(code) || code === 'unsupported' || code === 'start-failed') { cancel(); o.onError(code); } },
      onEnd: () => { recognizer = undefined; if (!done) restart = setTimeout(begin, RESTART_MS); },
    });
    recognizer = r;
    r.start();
  };
  if (o.timeoutMs > 0) timeout = setTimeout(() => { cancel(); o.onTimeout(); }, o.timeoutMs);
  begin();
  return { cancel };
}

export type PhraseListener = {
  /** Stops listening and drops everything. */
  cancel: () => void;
  /** The recogniser's alternatives for the latest result, final or not. Empty when nothing was heard. */
  heard: () => string[];
};

/**
 * Listens for one spoken phrase (sayback#8) in a single language and reports the recogniser's
 * alternatives once a final result arrives. Restarts after silence like listenForCommand;
 * the caller decides when to stop waiting and reads what was heard so far with heard().
 */
export function listenForPhrase(o: { lang: string; onFinal: (alternatives: string[]) => void; onError: (code: string) => void }): PhraseListener {
  let done = false;
  let latest: string[] = [];
  let recognizer: Recognizer | undefined;
  let restart: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => { done = true; clearTimeout(restart); recognizer?.abort(); recognizer = undefined; };
  const begin = () => {
    if (done) return;
    const r = new Recognizer({ lang: o.lang, continuous: false, interimResults: true, maxAlternatives: 5 }, {
      onResult: (res) => {
        latest = res.alternatives;
        if (res.isFinal) { cancel(); o.onFinal(res.alternatives); }
      },
      onError: (code) => { if (FATAL_ERRORS.includes(code) || code === 'unsupported' || code === 'start-failed') { cancel(); o.onError(code); } },
      onEnd: () => { recognizer = undefined; if (!done) restart = setTimeout(begin, RESTART_MS); },
    });
    recognizer = r;
    r.start();
  };
  begin();
  return { cancel, heard: () => latest };
}
