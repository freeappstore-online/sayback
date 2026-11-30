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
 * Listens until a command word is heard, the timeout passes or cancel() is called. The browser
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
    const r = new Recognizer({ lang: langs[turn++ % langs.length] }, {
      onResult: (res) => {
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
