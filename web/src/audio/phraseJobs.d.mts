export function clipKey(id: string, lang: string): string;
export function phraseJobs(
  entries: Array<{ id: string } & Record<string, unknown>>,
  lang: string,
): Array<{ key: string; input: { text: string } }>;
