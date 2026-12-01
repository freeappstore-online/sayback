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

/** The jobs of a whole pack: its entries and the lines of its conversations (sayback#22), whose ids are unique across both. */
export function packJobs(pack, lang) {
  const jobs = phraseJobs([...pack.entries, ...(pack.conversations ?? []).flatMap((c) => c.lines)], lang);
  if (new Set(jobs.map((job) => job.key)).size !== jobs.length) throw new Error(`duplicate job keys for ${lang}`);
  return jobs;
}
