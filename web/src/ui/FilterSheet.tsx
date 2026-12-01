import { useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import { difficulties, topicLabel, topics, types } from './filters';
import { IconButton } from './IconButton';
import { CheckIcon, CloseIcon, TrashIcon } from './icons';

export type Filters = { topic: string; difficulty: string; type: string };

const label = (v: string) => (v === 'all' ? 'All' : v);
export const activeFilters = (f: Filters) => [f.topic, f.difficulty, f.type].filter((v) => v !== 'all').length;

function Group({ name, options, value, onPick, labelOf = label }: { name: string; options: string[]; value: string; onPick: (v: string) => void; labelOf?: (v: string) => string }) {
  return (
    <fieldset className="filter-group">
      <legend>{name}</legend>
      <div className="chips">{options.map((o) => <button key={o} type="button" className="chip" aria-pressed={value === o} onClick={() => onPick(o)}>{labelOf(o)}</button>)}</div>
    </fieldset>
  );
}

/** Topic, difficulty and type, kept as a draft until Apply so browsing the topics does not stop playback. Conversations have no type, so the group is left out for them. */
export function FilterSheet({ initial, conversations = false, onApply, onClose }: { initial: Filters; conversations?: boolean; onApply: (f: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const pick = (key: keyof Filters) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));
  return (
    <Modal open onClose={onClose} ariaLabel="Filters" maxWidth={560}>
      <div className="filter-sheet">
        <div className="row"><h2>Filters</h2>
          <span className="row">
            <IconButton label="Reset filters" icon={<TrashIcon />} onClick={() => setDraft((d) => ({ topic: 'all', difficulty: 'all', type: conversations ? d.type : 'all' }))} />
            <IconButton label="Close filters" icon={<CloseIcon />} onClick={onClose} />
          </span>
        </div>
        <Group name="Topic" options={topics} value={draft.topic} onPick={pick('topic')} labelOf={topicLabel} />
        <Group name="Difficulty" options={difficulties} value={draft.difficulty} onPick={pick('difficulty')} />
        {!conversations && <Group name="Type" options={types} value={draft.type} onPick={pick('type')} />}
        <div className="sheet-actions"><IconButton primary label="Apply filters" icon={<CheckIcon />} onClick={() => onApply(draft)} /></div>
      </div>
    </Modal>
  );
}
