import { useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import { loadPack } from '../data/packLoader';
import { audioSources, toggleSource } from '../audio/clips';
import { CONVERSATION, difficulties, filterConversations, topicLabel, topics, types } from './filters';
import { IconButton } from './IconButton';
import { CheckIcon, CloseIcon, TrashIcon } from './icons';

/** What the Filters sheet chooses. With the `conversation` type, `conversation` is the chosen one (empty: the first that matches). */
export type Filters = { conversation: string; topic: string; difficulty: string; type: string; /** The selected audio sources, none is all (sayback#33). */ audio: string[] };

const conversations = loadPack().conversations;
const label = (v: string) => (v === 'all' ? 'All' : v);
export const activeFilters = (f: Filters) => [f.topic, f.difficulty, f.type].filter((v) => v !== 'all').length + (f.audio.length ? 1 : 0);
const sources = audioSources();

/** A single choice, or several when `value` is an array. */
function Group({ name, options, value, onPick, labelOf = label }: { name: string; options: string[]; value: string | string[]; onPick: (v: string) => void; labelOf?: (v: string) => string }) {
  return (
    <fieldset className="filter-group">
      <legend>{name}</legend>
      <div className="chips">{options.map((o) => <button key={o} type="button" className="chip" aria-pressed={Array.isArray(value) ? value.includes(o) : value === o} onClick={() => onPick(o)}>{labelOf(o)}</button>)}</div>
    </fieldset>
  );
}

/** Topic, difficulty and type, kept as a draft until Apply so browsing does not stop playback. The `conversation` type also picks which conversation (sayback#28). */
export function FilterSheet({ initial, keep = () => true, onApply, onClose }: { initial: Filters; /** Whether a conversation passes the draft's Audio filter. */ keep?: (conversationId: string, audio: string[]) => boolean; onApply: (f: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const pick = (key: keyof Filters) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));
  const talks = draft.type === CONVERSATION ? filterConversations(conversations, draft.topic, draft.difficulty).filter((c) => keep(c.id, draft.audio)) : [];
  const talk = talks.find((c) => c.id === draft.conversation) ?? talks[0];
  return (
    <Modal open onClose={onClose} ariaLabel="Filters" maxWidth={560}>
      <div className="filter-sheet">
        <div className="row"><h2>Filters</h2>
          <span className="row">
            <IconButton label="Reset filters" icon={<TrashIcon />} onClick={() => setDraft({ conversation: '', topic: 'all', difficulty: 'all', type: 'all', audio: [] })} />
            <IconButton label="Close filters" icon={<CloseIcon />} onClick={onClose} />
          </span>
        </div>
        <Group name="Topic" options={topics} value={draft.topic} onPick={pick('topic')} labelOf={topicLabel} />
        <Group name="Difficulty" options={difficulties} value={draft.difficulty} onPick={pick('difficulty')} />
        <Group name="Type" options={types} value={draft.type} onPick={pick('type')} />
        <Group name="Audio (pick any)" options={['all', ...sources.map((s) => s.id)]} value={draft.audio.length ? draft.audio : 'all'}
          onPick={(v) => setDraft((d) => ({ ...d, audio: v === 'all' ? [] : toggleSource(d.audio, v) }))} labelOf={(v) => sources.find((s) => s.id === v)?.label ?? 'All'} />
        {draft.type === CONVERSATION && (talks.length
          ? <Group name="Conversation" options={talks.map((c) => c.id)} value={talk?.id ?? ''} onPick={pick('conversation')} labelOf={(id) => talks.find((c) => c.id === id)?.title ?? id} />
          : <p className="hint">No conversations match these filters.</p>)}
        <div className="sheet-actions"><IconButton primary label="Apply filters" icon={<CheckIcon />} onClick={() => onApply({ ...draft, conversation: talk?.id ?? '' })} /></div>
      </div>
    </Modal>
  );
}
