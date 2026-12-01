export function clipKey(id: string, lang: string): string;
export function phraseJobs(
  entries: Array<{ id: string } & Record<string, unknown>>,
  lang: string,
): Array<{ key: string; input: { text: string } }>;
export function packJobs(
  pack: { entries: Array<{ id: string } & Record<string, unknown>>; conversations?: Array<{ lines: Array<{ id: string } & Record<string, unknown>> }> },
  lang: string,
): Array<{ key: string; input: { text: string } }>;
