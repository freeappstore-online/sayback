import { useToast } from '@freeappstore/sdk/ui';
import type { Settings } from './session';
import { difficulties, topics, types } from './ui/filters';

const label = (value: string) => (value === 'all' ? 'All' : value);

/** The Practice section of Profile. Every change is saved on this device as it is made. */
export function PracticeSettings({ settings, onChange }: { settings: Settings; onChange: (patch: Partial<Settings>) => boolean }) {
  const toast = useToast();
  const update = (patch: Partial<Settings>) => {
    if (!onChange(patch)) toast.show('Could not save settings on this device', { variant: 'error' });
  };
  const s = settings;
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
        <label className="field">Thinking pause: {s.thinkingSec}s<input type="range" min="0" max="5" value={s.thinkingSec} onChange={(e) => update({ thinkingSec: Number(e.target.value) })} /></label>
        <label className="field">Practice pause: {s.practiceSec}s<input type="range" min="0" max="10" value={s.practiceSec} onChange={(e) => update({ practiceSec: Number(e.target.value) })} /></label>
        <label className="field">Delay between phrases: {s.delaySec}s<input type="range" min="0" max="10" value={s.delaySec} onChange={(e) => update({ delaySec: Number(e.target.value) })} /></label>
        <label className="field">Playback speed: {s.playbackRate.toFixed(2)}x<input type="range" min="0.5" max="1.5" step="0.25" value={s.playbackRate} onChange={(e) => update({ playbackRate: Number(e.target.value) })} /></label>
        <label className="field">Repeat each phrase (times)<input type="number" min="1" max="5" step="1" value={s.repeatCount} onChange={(e) => update({ repeatCount: Math.min(5, Math.max(1, Math.floor(Number(e.target.value)) || 1)) })} /></label>
        <label className="field">Session timer (minutes, 0 = off)<input type="number" min="0" max="120" step="0.5" value={s.sessionMinutes} onChange={(e) => update({ sessionMinutes: Math.max(0, Number(e.target.value)) })} /></label>
        <label className="field">Maximum phrases (0 = no limit)<input type="number" min="0" max="999" step="1" value={s.maxPhrases} onChange={(e) => update({ maxPhrases: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} /></label>
        <label className="check"><input type="checkbox" checked={s.loop} onChange={(e) => update({ loop: e.target.checked })} /> Loop the queue</label>
        <label className="check"><input type="checkbox" checked={s.shuffle} onChange={(e) => update({ shuffle: e.target.checked })} /> Shuffle</label>
        <label className="check"><input type="checkbox" checked={s.showPinyin} onChange={(e) => update({ showPinyin: e.target.checked })} /> Show pinyin</label>
        <label className="check"><input type="checkbox" checked={s.hideTarget} onChange={(e) => update({ hideTarget: e.target.checked })} /> Hide the target text until it has been spoken</label>
        <label className="field">Default topic<select value={s.defaultTopic} onChange={(e) => update({ defaultTopic: e.target.value })}>{topics.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
        <label className="field">Default difficulty<select value={s.defaultDifficulty} onChange={(e) => update({ defaultDifficulty: e.target.value })}>{difficulties.map((d) => <option key={d} value={d}>{label(d)}</option>)}</select></label>
        <label className="field">Default type<select value={s.defaultType} onChange={(e) => update({ defaultType: e.target.value })}>{types.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
      </form>
    </section>
  );
}
