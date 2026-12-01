export function licenceFamily(name: unknown): 'CC0' | 'CC BY' | 'CC BY-SA' | undefined;
export function normalise(text: string): string;
export function parseTitle(title: string, code: string): { speaker: string; text: string } | undefined;
