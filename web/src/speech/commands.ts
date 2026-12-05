export type Command = 'next' | 'repeat' | 'back' | 'stop';
export type CommandLangs = 'en' | 'zh' | 'both';

export const commandLangOptions: CommandLangs[] = ['en', 'zh', 'both'];

const words: Record<'en' | 'zh', Record<Command, string[]>> = {
  en: { next: ['next'], repeat: ['again', 'repeat'], back: ['back', 'previous'], stop: ['stop'] },
  zh: { next: ['下一个'], repeat: ['再来'], back: ['上一个'], stop: ['停'] },
};

const active = (langs: CommandLangs) => (langs === 'both' ? (['en', 'zh'] as const) : ([langs] as const));

/** The command words to show the learner, in the order next, repeat, back, stop. */
export function commandWords(langs: CommandLangs): string[] {
  return active(langs).flatMap((l) => Object.values(words[l]).map((w) => w[0]));
}

/** The recognition languages to listen in: one, or both in turn. */
export function recognitionLangs(langs: CommandLangs): string[] {
  return langs === 'en' ? ['en-US'] : langs === 'zh' ? ['zh-CN'] : ['en-US', 'zh-CN'];
}

/**
 * The command in what was heard, or null. English words must stand alone ("next one" matches,
 * "nextdoor" does not); Mandarin may contain recognition-inserted spaces and appear anywhere.
 * When several appear, the one said first wins.
 */
export function matchCommand(heard: string, langs: CommandLangs): Command | null {
  const text = heard.toLowerCase();
  let best: { command: Command; at: number } | null = null;
  const consider = (command: Command, at: number) => { if (at >= 0 && (!best || at < best.at)) best = { command, at }; };
  for (const lang of active(langs)) {
    for (const command of Object.keys(words[lang]) as Command[]) {
      for (const word of words[lang][command]) {
        if (lang === 'en') consider(command, text.search(new RegExp(`(?<![a-z])${word}(?![a-z])`)));
        // Keep Mandarin matches in the original text's coordinates when comparing with English.
        else consider(command, text.search(new RegExp([...word].join('\\s*'))));
      }
    }
  }
  return (best as { command: Command } | null)?.command ?? null;
}
