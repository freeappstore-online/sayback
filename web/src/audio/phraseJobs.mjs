/** Job key of one recording: stable, from the entry id and the language (`hello-zh`). */
export function clipKey(id, lang) {
  return `${id}-${lang}`;
}

const MAX_TEXT = 100_000;

/** One community TTS job per pack entry for `lang`; the input is the entry's text in that language. */
export function phraseJobs(entries, lang) {
  return entries.map((entry) => {
    const text = String(entry[lang] ?? '').trim();
    if (!text) throw new Error(`${entry.id}: no ${lang} text`);
    if (text.length > MAX_TEXT) throw new Error(`${entry.id}: ${lang} text over ${MAX_TEXT} characters`);
    return { key: clipKey(entry.id, lang), input: { text } };
  });
}
