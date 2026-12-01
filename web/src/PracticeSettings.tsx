import { useState } from 'react';
import { useToast } from '@freeappstore/sdk/ui';
import { CARD_SIZE, cardFonts, type CardFont, type Settings } from './session';
import { isRecognitionSupported, requestMicrophone } from './speech/recognizer';
import type { CommandLangs } from './speech/commands';
import { loadHistory, clearHistory } from './history';
import { findPlayable, type Entry } from './data/packLoader';
import { PatternSettings } from './PatternSettings';
import { IconButton } from './ui/IconButton';
import { PhrasesIcon, TrashIcon } from './ui/icons';
import { difficulties, toggleIn, topicLabel, topics, types } from './ui/filters';
import { audioSources } from './audio/clips';
import { MAX_RATE, MIN_RATE, RATE_STEP } from './audio/pattern';
import { OfflineDownload } from './OfflineDownload';

const label = (value: string) => (value === 'all' ? 'All' : value);
const sourceIds = audioSources().map((o) => o.id);

/** The Practice section of Profile. Every change is saved on this device as it is made. */
export function PracticeSettings({ settings, phrases, onChange, onOpenPhrases }: { settings: Settings; phrases: Entry[]; onChange: (patch: Partial<Settings>) => boolean; onOpenPhrases: () => void }) {
  const toast = useToast();
  const update = (patch: Partial<Settings>) => {
    if (!onChange(patch)) toast.show('Could not save settings on this device', { variant: 'error' });
  };
  const s = settings;
  const supported = isRecognitionSupported();
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState(loadHistory);
  // Both speech features share one microphone permission: it is requested when the first of them is turned on, and not before.
  const toggleSpeech = async (key: 'handsFree' | 'checkPronunciation', on: boolean, name: string) => {
    if (!on) { update({ [key]: false }); return; }
    if (s.handsFree || s.checkPronunciation) { update({ [key]: true }); return; }
    setAsking(true);
    const granted = await requestMicrophone();
    setAsking(false);
    if (granted) update({ [key]: true });
    else toast.show(`Microphone access was refused, so ${name} stays off`, { variant: 'error' });
  };
  return (
    <section className="practice-settings" aria-labelledby="practice-heading">
      <h2 id="practice-heading">Practice</h2>
      <form onSubmit={(e) => e.preventDefault()}>
        <label className="field">
          Language direction
          <select value={s.reverse ? 'zh-en' : 'en-zh'} onChange={(e) => update({ reverse: e.target.value === 'zh-en' })}>
            <option value="en-zh">English to Mandarin</option>
            <option value="zh-en">Mandarin to English</option>
          </select>
        </label>
        <PatternSettings settings={s} update={update} />
        <label className="field">Thinking pause: {s.thinkingSec}s<input type="range" min="0" max="5" value={s.thinkingSec} onChange={(e) => update({ thinkingSec: Number(e.target.value) })} /></label>
        <label className="field">Practice pause: {s.practiceSec}s<input type="range" min="0" max="10" value={s.practiceSec} onChange={(e) => update({ practiceSec: Number(e.target.value) })} /></label>
        <label className="field">Delay between phrases: {s.delaySec}s<input type="range" min="0" max="10" value={s.delaySec} onChange={(e) => update({ delaySec: Number(e.target.value) })} /></label>
        {(['source', 'target'] as const).map((side) => <label key={side} className="field">{side === 'source' ? 'Source' : 'Target'} speed: {s[`${side}Rate`].toFixed(2)}x<input type="range" min={MIN_RATE} max={MAX_RATE} step={RATE_STEP} value={s[`${side}Rate`]} onChange={(e) => update({ [`${side}Rate`]: Number(e.target.value) })} /></label>)}
        <label className="field">Repeat each phrase (times)<input type="number" min="1" max="5" step="1" value={s.repeatCount} onChange={(e) => update({ repeatCount: Math.min(5, Math.max(1, Math.floor(Number(e.target.value)) || 1)) })} /></label>
        <label className="field">Session timer (minutes, 0 = off)<input type="number" min="0" max="120" step="0.5" value={s.sessionMinutes} onChange={(e) => update({ sessionMinutes: Math.max(0, Number(e.target.value)) })} /></label>
        <label className="field">Maximum phrases (0 = no limit)<input type="number" min="0" max="999" step="1" value={s.maxPhrases} onChange={(e) => update({ maxPhrases: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} /></label>
        <label className="check"><input type="checkbox" checked={s.loop} onChange={(e) => update({ loop: e.target.checked })} /> Loop the queue</label>
        <label className="check"><input type="checkbox" checked={s.shuffle} onChange={(e) => update({ shuffle: e.target.checked })} /> Shuffle</label>
        <label className="check"><input type="checkbox" checked={s.continueConversations} onChange={(e) => update({ continueConversations: e.target.checked })} /> Continue to the next conversation (otherwise a conversation plays once and stops)</label>
        <label className="check"><input type="checkbox" checked={s.showPinyin} onChange={(e) => update({ showPinyin: e.target.checked })} /> Show pinyin</label>
        <label className="check"><input type="checkbox" checked={s.hideTarget} onChange={(e) => update({ hideTarget: e.target.checked })} /> Hide the target text until it has been spoken</label>
        <fieldset className="pattern">
          <legend>Card text</legend>
          {([['original', 'Original'], ['translation', 'Translation'], ['pinyin', 'Pinyin']] as const).map(([k, name]) => (
            <div key={k} className="card-font">
              <label className="field">{name} size: {s[`${k}Size`]}px<input type="range" min={CARD_SIZE.min} max={CARD_SIZE.max} step="1" value={s[`${k}Size`]} onChange={(e) => update({ [`${k}Size`]: Number(e.target.value) })} /></label>
              <label className="field">{name} font<select value={s[`${k}Font`]} onChange={(e) => update({ [`${k}Font`]: e.target.value as CardFont })}>{Object.entries(cardFonts).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            </div>
          ))}
        </fieldset>
        <label className="field">Default topic<select value={s.defaultTopic} onChange={(e) => update({ defaultTopic: e.target.value })}>{topics.map((t) => <option key={t} value={t}>{topicLabel(t)}</option>)}</select></label>
        <label className="field">Default difficulty<select value={s.defaultDifficulty} onChange={(e) => update({ defaultDifficulty: e.target.value })}>{difficulties.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select></label>
        <fieldset className="pattern">
          <legend>Default type</legend>
          <p className="hint">None ticked starts with every type.</p>
          {types.map((t) => <label key={t} className="check"><input type="checkbox" checked={s.defaultType.includes(t)} onChange={() => update({ defaultType: toggleIn(types, s.defaultType, t) })} /> <span className="capitalize">{t}</span></label>)}
        </fieldset>
        <fieldset className="pattern">
          <legend>Default audio</legend>
          <p className="hint">Practice plays only the ticked sources. None ticked plays every source.</p>
          {audioSources().map((o) => <label key={o.id} className="check"><input type="checkbox" checked={s.defaultAudio.includes(o.id)} onChange={() => update({ defaultAudio: toggleIn(sourceIds, s.defaultAudio, o.id) })} /> {o.label}</label>)}
        </fieldset>
      </form>
      <OfflineDownload />
      <h3>My phrases</h3>
      <p className="hint">Add your own phrases and words to practise. They stay on this device.</p>
      <IconButton label="Open My phrases" icon={<PhrasesIcon />} onClick={onOpenPhrases} />
      <h3 id="speech-heading">Speech recognition</h3>
      {!supported ? (
        <p data-testid="handsfree-unsupported">Hands-free mode and the pronunciation check need speech recognition, which this browser does not provide (Firefox and some iOS versions do not). Sayback keeps moving on by itself here. Chrome, Edge and Safari on recent systems support it.</p>
      ) : (
        <form aria-labelledby="speech-heading" onSubmit={(e) => e.preventDefault()}>
          <p className="hint">Both options use the microphone, and only after the practice pause, never while Sayback's own audio plays. When both are on, Sayback checks your phrase first and then waits for your command.</p>
          <h4 id="handsfree-heading">Hands-free</h4>
          <label className="check"><input type="checkbox" checked={s.handsFree} disabled={asking} onChange={(e) => void toggleSpeech('handsFree', e.target.checked, 'hands-free mode')} /> Wait for a spoken command instead of moving on</label>
          <p className="hint">Say Next, Again (or Repeat), Back (or Previous) or Stop; in Mandarin 下一个, 再来, 上一个 or 停.</p>
          {s.handsFree && <>
            <label className="field">Command languages<select value={s.commandLangs} onChange={(e) => update({ commandLangs: e.target.value as CommandLangs })}><option value="en">English</option><option value="zh">Mandarin</option><option value="both">English and Mandarin</option></select></label>
            <label className="field">Wait for a command (seconds, 0 = until you speak)<input type="number" min="0" max="120" step="1" value={s.commandTimeoutSec} onChange={(e) => update({ commandTimeoutSec: Math.min(120, Math.max(0, Math.floor(Number(e.target.value)) || 0)) })} /></label>
            <label className="field">When no command is heard<select value={s.onNoCommand} onChange={(e) => update({ onNoCommand: e.target.value as Settings['onNoCommand'] })}><option value="continue">Continue to the next phrase</option><option value="stop">Stop the session</option></select></label>
          </>}
          <h4 id="check-heading">Pronunciation check</h4>
          <label className="check"><input type="checkbox" checked={s.checkPronunciation} disabled={asking} onChange={(e) => void toggleSpeech('checkPronunciation', e.target.checked, 'the pronunciation check')} /> Listen to me say the phrase and compare it</label>
          <p className="hint">Sayback listens in the language of the target phrase and shows Match, Close or Missed, with the syllables or words that differed. It is a guide, not a grade: speech recognition mishears accents and tones, and Mandarin tones are matched loosely.</p>
          {s.checkPronunciation && <>
            <label className="check"><input type="checkbox" checked={s.replayMissed} onChange={(e) => update({ replayMissed: e.target.checked })} /> Replay a missed phrase once before moving on</label>
            <label className="check"><input type="checkbox" checked={s.keepHistory} onChange={(e) => { update({ keepHistory: e.target.checked }); }} /> Keep the results of my last sessions on this device</label>
          </>}
          <p className="hint" data-testid="handsfree-privacy">Privacy: in Chrome, speech recognition can send what the microphone hears to the browser vendor's servers. Sayback itself stores no audio and no transcripts{s.keepHistory ? '; the session history keeps only counts and the names of phrases to practise again' : ''}.</p>
        </form>
      )}
      {history.length > 0 && (
        <div data-testid="check-history">
          <h4>Recent checked sessions</h4>
          <ul>{history.map((h) => <li key={h.at}>{new Date(h.at).toLocaleString()}: {h.matched} matched, {h.close} close, {h.missed} missed{h.practise.length > 0 ? `. Practise again: ${h.practise.map((id) => (phrases.find((p) => p.id === id) ?? findPlayable(id))?.en ?? id).join(', ')}` : ''}</li>)}</ul>
          <IconButton label="Clear history" icon={<TrashIcon />} onClick={() => { if (clearHistory()) setHistory([]); else toast.show('Could not clear the history', { variant: 'error' }); }} />
        </div>
      )}
    </section>
  );
}
