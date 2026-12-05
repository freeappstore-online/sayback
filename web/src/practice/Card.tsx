import { useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import { clipsFor, type Clip, type ClipSource, type Lang, type SetTakes } from '../audio/clips';
import type { Playable } from '../data/packLoader';
import { formatClock, type Settings } from '../session';
import { commandWords } from '../speech/commands';
import type { Level } from '../speech/compare';
import { IconButton } from '../ui/IconButton';
import { CloseIcon, SpeakerIcon, StarIcon } from '../ui/icons';
import { SpeakerBadge } from '../ui/SpeakerBadge';
import { chipKey, type CheckView, type Listening, type Summary } from './usePracticeSession';

const levelLabel: Record<Level, string> = { match: 'Match', close: 'Close', missed: 'Missed' };
type TextRole = 'original' | 'translation' | 'pinyin';

/** The current entry or line (tap a text to hear it), the session's progress and the pronunciation check's result. Recordings, credits and the audio source are in a dialog (sayback#43). */
export function Card({ current, settings, talking, veiled, running, shown, leftMs, listening, result, checkNote, status, source, lookup, takes, playingChip, onPlayChip, favorite, onFavorite, emptyMessage }: {
  current: Playable | undefined; settings: Settings; talking: boolean;
  /** The target is hidden until it has been spoken. */
  veiled: boolean;
  running: boolean; shown: number; leftMs: number | null; listening: Listening; result: CheckView | null; checkNote: string | null;
  status: string; source: ClipSource | null; lookup: (id: string) => Playable | undefined;
  takes: SetTakes; playingChip: string | null; onPlayChip: (e: Playable, lang: Lang, clip?: Clip | null) => void;
  favorite: boolean; onFavorite: () => void; emptyMessage?: string;
}) {
  const [audioOpen, setAudioOpen] = useState(false);
  const { reverse, showPinyin, maxPhrases } = settings;
  // Size is per device, inline; the typeface is a `.card-font-<id>` class from index.css.
  const text = (role: TextRole, cls: string) => ({ className: `${cls} card-font-${settings[`${role}Font`]}`, style: { fontSize: `${settings[`${role}Size`]}px` } });
  const enRole: TextRole = reverse ? 'translation' : 'original', zhRole: TextRole = reverse ? 'original' : 'translation';
  const say = (lang: Lang, textOf: string, name: string) => current && (
    <button type="button" className="say" aria-pressed={playingChip === chipKey(current.id, lang, undefined)} aria-label={`Play ${name}: ${textOf}`} onClick={() => onPlayChip(current, lang)}>{textOf}</button>
  );
  const enLang: Lang = 'en', zhLang: Lang = 'zh';
  // The speaker goes before the first sentence shown: the English, unless only the Mandarin is.
  const badge = (first: boolean) => first && current?.speaker && <SpeakerBadge speaker={current.speaker} />;
  return (
    <section className="card">
      {current && <div className="card-tools">
        <IconButton label={favorite ? 'Remove from favorites' : 'Add to favorites'} pressed={favorite} icon={<StarIcon filled={favorite} />} onClick={onFavorite} />
        <IconButton label="Recordings and audio credits" icon={<SpeakerIcon />} onClick={() => setAudioOpen(true)} />
      </div>}
      {current ? <>
        {(!reverse || !veiled) && <p lang="en" {...text(enRole, 'english')}>{badge(true)}{say(enLang, current.en, 'English')}</p>}
        {(reverse || !veiled) && <>
          <p lang="zh-Hans" {...text(zhRole, 'chinese')}>{badge(reverse && veiled)}{say(zhLang, current.zh, 'Mandarin')}</p>
          {showPinyin && <p lang="zh-Latn-pinyin" {...text('pinyin', 'pinyin')}>{say(zhLang, current.pinyin, 'Mandarin (pinyin)')}</p>}
        </>}
        {veiled && <p>Target hidden until it has been spoken.</p>}
      </> : <p>{emptyMessage ?? `No ${talking ? 'conversations' : 'entries'} match these filters.`}</p>}
      {running && <p className="progress">{current?.speaker ? 'Line' : 'Phrase'} {shown}{maxPhrases > 0 ? ` of ${maxPhrases}` : ''}{leftMs !== null ? ` - ${formatClock(leftMs)} left` : ''}</p>}
      {listening && <p className="listening" data-testid="listening"><span className="dot" aria-hidden="true" />{listening === 'phrase' ? 'Listening. Say the phrase aloud' : `Listening. Say: ${commandWords(settings.commandLangs).join(', ')}`}</p>}
      {result && (
        <div className="check-result" data-testid="check-result" data-level={result.level} aria-live="polite">
          <strong>{lookup(result.id)?.[reverse ? 'en' : 'zh']}</strong> <span className="badge">{result.heard ? levelLabel[result.level] : 'Nothing heard'}</span>
          {result.replayed && <span> (after a replay)</span>}
          {result.heard && <p>Heard: {result.heard}</p>}
          {result.diffs.length > 0 && <p>Differs: {result.diffs.map((d) => `${d.text}${d.kind === 'tone' ? ' (tone)' : d.kind === 'missing' ? ' (missing)' : ''}`).join(', ')}</p>}
        </div>
      )}
      {checkNote && <p role="status" className="hint">{checkNote}</p>}
      {/* Only the status and the check result are announced: the clock ticks every second (sayback#41). */}
      <p className="status" aria-live="polite">{status}</p>
      {audioOpen && current && (
        <Modal open onClose={() => setAudioOpen(false)} ariaLabel="Recordings" maxWidth={560}>
          <div className="filter-sheet">
            <div className="row"><h2>Recordings</h2><IconButton label="Close recordings" icon={<CloseIcon />} onClick={() => setAudioOpen(false)} /></div>
            <Recordings entry={current} browser={!settings.recordedOnly} langs={(['en', 'zh'] as const).filter((l) => !(veiled && l === (reverse ? 'en' : 'zh')))} takes={takes} playing={playingChip} onPlay={onPlayChip} />
            {source && <p className="source" data-source={source.kind}>Audio: {source.label}</p>}
            <p className="hint">The pronunciation check is a guide only: speech recognition can mishear you.</p>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** The pronunciation check's result for a finished session. */
export function CheckSummary({ summary, lookup }: { summary: Summary; lookup: (id: string) => Playable | undefined }) {
  return (
    <section className="card summary" aria-label="Pronunciation summary" data-testid="check-summary">
      <h2>Pronunciation check</h2>
      <p>{summary.matched} matched, {summary.close} close, {summary.missed} missed. A guide, not a grade.</p>
      {summary.practise.length > 0 && <p>Practise again: {summary.practise.map((id) => lookup(id)?.en).join(', ')}</p>}
    </section>
  );
}

const langName: Record<Lang, string> = { en: 'English', zh: 'Mandarin' };
const langTag: Record<Lang, string> = { en: 'EN', zh: '中文' };

/** Every recording of the entry per language, in fallback order, plus the browser voice: tap one to hear it once (sayback#23). Human recordings are credited. */
function Recordings({ entry, browser, langs, takes, playing, onPlay }: {
  entry: Playable; /** Offer the browser voice (not when only recordings play, sayback#45). */ browser: boolean; langs: Lang[]; takes: SetTakes; playing: string | null; onPlay: (e: Playable, lang: Lang, clip: Clip | null) => void;
}) {
  const rows = langs.map((lang) => ({ lang, clips: clipsFor(entry.id, lang, takes) }));
  const credits = rows.flatMap((r) => r.clips.flatMap((c) => (c.human ? [{ lang: r.lang, url: c.url, human: c.human }] : [])));
  const chip = (lang: Lang, clip: Clip | null, name: string) => (
    <button key={clip?.url ?? 'browser'} type="button" className="chip" aria-pressed={playing === chipKey(entry.id, lang, clip)}
      aria-label={`Play ${langName[lang]} recording: ${name}`} onClick={() => onPlay(entry, lang, clip)}>{name}</button>
  );
  return (
    <div aria-label="Recordings" role="group">
      {rows.map((r) => (
        <div key={r.lang} className="recordings" role="group" aria-label={`${langName[r.lang]} recordings`}>
          <span className="rec-lang" aria-hidden="true">{langTag[r.lang]}</span>
          {r.clips.map((c) => chip(r.lang, c, c.chip))}
          {browser && typeof speechSynthesis !== 'undefined' && chip(r.lang, null, 'Browser voice')}
        </div>
      ))}
      {credits.length > 0 && (
        <ul className="credits" aria-label="Recording credits">
          {credits.map(({ lang, url, human: h }) => (
            <li key={url}>{langTag[lang]} human recording by {h.speaker}, <a href={h.licenceUrl || h.sourceUrl} target="_blank" rel="noreferrer">{h.licence}</a>, <a href={h.sourceUrl} target="_blank" rel="noreferrer">{h.source}</a></li>
          ))}
        </ul>
      )}
    </div>
  );
}
