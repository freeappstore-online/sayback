import { CUSTOM, MAX_RATE, MAX_STEPS, MIN_RATE, presets, previewSteps, stepsFor, type PauseAfter, type Side, type Step } from './audio/pattern';
import type { Settings } from './session';
import { IconButton } from './ui/IconButton';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from './ui/icons';

const RATES = [0.5, 0.75, 1, 1.25, 1.5].filter((r) => r >= MIN_RATE && r <= MAX_RATE);
const PAUSE_NAMES: Record<PauseAfter, string> = { none: 'No pause', think: 'Thinking pause', practice: 'Practice pause' };

/** The playback pattern picker and the custom step editor (sayback#13). */
export function PatternSettings({ settings, update }: { settings: Settings; update: (patch: Partial<Settings>) => void }) {
  const { patternId, customSteps, reverse } = settings;
  const setSteps = (steps: Step[]) => update({ customSteps: steps });
  const change = (i: number, patch: Partial<Step>) => setSteps(customSteps.map((st, j) => (j === i ? { ...st, ...patch } : st)));
  const move = (i: number, by: number) => {
    const next = [...customSteps];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setSteps(next);
  };
  return (
    <fieldset className="pattern" aria-labelledby="pattern-heading">
      <legend id="pattern-heading">Playback pattern</legend>
      {[...presets, { id: CUSTOM, name: 'Custom', steps: customSteps }].map((p) => (
        <label key={p.id} className="check pattern-option">
          <input type="radio" name="pattern" value={p.id} checked={patternId === p.id} onChange={() => update({ patternId: p.id })} />
          <span>{p.name}<span className="hint pattern-preview" data-testid={`preview-${p.id}`}> {previewSteps(stepsFor(p.id, customSteps), reverse)}</span></span>
        </label>
      ))}
      {patternId === CUSTOM && (
        <ol className="steps" aria-label="Custom pattern steps">
          {customSteps.map((st, i) => (
            <li key={i} className="step">
              <strong>{i + 1}</strong>
              <select aria-label={`Step ${i + 1} side`} value={st.side} onChange={(e) => change(i, { side: e.target.value as Side })}>
                <option value="source">Source</option>
                <option value="target">Target</option>
              </select>
              <select aria-label={`Step ${i + 1} speed`} value={st.rate} onChange={(e) => change(i, { rate: Number(e.target.value) })}>
                {(RATES.includes(st.rate) ? RATES : [...RATES, st.rate].sort()).map((r) => <option key={r} value={r}>{r}×</option>)}
              </select>
              <select aria-label={`Step ${i + 1} pause after`} value={st.pauseAfter} onChange={(e) => change(i, { pauseAfter: e.target.value as PauseAfter })}>
                {(Object.keys(PAUSE_NAMES) as PauseAfter[]).map((k) => <option key={k} value={k}>{PAUSE_NAMES[k]}</option>)}
              </select>
              <IconButton label={`Move step ${i + 1} up`} icon={<ArrowUpIcon />} disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton label={`Move step ${i + 1} down`} icon={<ArrowDownIcon />} disabled={i === customSteps.length - 1} onClick={() => move(i, 1)} />
              <IconButton label={`Remove step ${i + 1}`} icon={<TrashIcon />} disabled={customSteps.length === 1} onClick={() => setSteps(customSteps.filter((_, j) => j !== i))} />
            </li>
          ))}
          <li><IconButton label="Add step" icon={<PlusIcon />} disabled={customSteps.length >= MAX_STEPS} onClick={() => setSteps([...customSteps, { side: 'target', rate: 1, pauseAfter: 'none' }])} /></li>
        </ol>
      )}
      <p className="hint">Source and target follow the language direction. Each step's speed is multiplied by the source or target speed below. The whole pattern repeats as many times as set under repeat.</p>
    </fieldset>
  );
}
