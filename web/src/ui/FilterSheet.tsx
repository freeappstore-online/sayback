import { Modal } from '@freeappstore/sdk/ui';
import { loadPack } from '../data/packLoader';
import { audioSources } from '../audio/clips';
import { CONVERSATION, FAVORITES_TOPIC, difficulties, filterConversations, toggleIn, topicLabel, topics, types } from './filters';
import { IconButton } from './IconButton';
import { CloseIcon, TrashIcon } from './icons';

/** What the Filters sheet chooses. `type` and `audio` are selections, empty is all; with the `conversation` type selected, `conversation` narrows to one (empty: every one that matches). */
export type Filters = { conversation: string; topic: string; difficulty: string; type: string[]; /** The selected audio sources, none is all (sayback#33). */ audio: string[] };

const conversations = loadPack().conversations;
const label = (v: string) => (v === 'all' ? 'All' : v);
export const activeFilters = (f: Filters) => [f.topic, f.difficulty].filter((v) => v !== 'all').length + [f.type, f.audio].filter((v) => v.length).length + (f.conversation ? 1 : 0);

/** A single choice, or several when `value` is an array. */
function Group({ name, options, value, onPick, labelOf = label }: { name: string; options: string[]; value: string | string[]; onPick: (v: string) => void; labelOf?: (v: string) => string }) {
  return (
    <fieldset className="filter-group">
      <legend>{name}</legend>
      <div className="chips">{options.map((o) => <button key={o} type="button" className="chip" aria-pressed={Array.isArray(value) ? value.includes(o) : value === o} onClick={() => onPick(o)}>{labelOf(o)}</button>)}</div>
    </fieldset>
  );
}

/** Filter changes apply immediately and remain selected however the sheet is closed. */
export function FilterSheet({ value, recordedOnly = false, keep = () => true, onChange, onClose }: { value: Filters; /** Only recordings play, so the browser voice is not offered (sayback#45). */ recordedOnly?: boolean; /** Whether a conversation passes the Audio filter. */ keep?: (conversationId: string, audio: string[]) => boolean; onChange: (f: Filters) => void; onClose: () => void }) {
  const sources = audioSources().filter((s) => !recordedOnly || s.id !== 'browser'), sourceIds = sources.map((s) => s.id);
  const audio = value.audio.filter((id) => sourceIds.includes(id));
  const change = (patch: Partial<Filters>) => {
    const next = { ...value, ...patch };
    if (!next.type.includes(CONVERSATION) || !filterConversations(conversations, next.topic, next.difficulty).some((c) => c.id === next.conversation && keep(c.id, next.audio))) next.conversation = '';
    onChange(next);
  };
  const pick = (key: 'topic' | 'difficulty') => (v: string) => change({ [key]: v });
  const picking = value.type.includes(CONVERSATION) && value.topic !== FAVORITES_TOPIC;
  const talks = picking ? filterConversations(conversations, value.topic, value.difficulty).filter((c) => keep(c.id, value.audio)) : [];
  const talk = talks.find((c) => c.id === value.conversation);
  return (
    <Modal open onClose={onClose} ariaLabel="Filters" maxWidth={560}>
      <div className="filter-sheet">
        <div className="row"><h2>Filters</h2>
          <span className="row">
            <IconButton label="Reset filters" icon={<TrashIcon />} onClick={() => change({ conversation: '', topic: 'all', difficulty: 'all', type: [], audio: [] })} />
            <IconButton label="Close filters" icon={<CloseIcon />} onClick={onClose} />
          </span>
        </div>
        <Group name="Topic" options={topics} value={value.topic} onPick={pick('topic')} labelOf={topicLabel} />
        <Group name="Difficulty" options={difficulties} value={value.difficulty} onPick={pick('difficulty')} />
        <Group name="Type (pick any)" options={['all', ...types]} value={value.type.length ? value.type : 'all'} onPick={(v) => change({ type: v === 'all' ? [] : toggleIn(types, value.type, v) })} />
        <Group name="Audio (pick any)" options={['all', ...sources.map((s) => s.id)]} value={audio.length ? audio : 'all'}
          onPick={(v) => change({ audio: v === 'all' ? [] : toggleIn(sourceIds, value.audio, v) })} labelOf={(v) => sources.find((s) => s.id === v)?.label ?? 'All'} />
        {picking && (talks.length
          ? <Group name="Conversation" options={['all', ...talks.map((c) => c.id)]} value={talk?.id ?? 'all'} onPick={(v) => change({ conversation: v === 'all' ? '' : v })} labelOf={(id) => talks.find((c) => c.id === id)?.title ?? 'All'} />
          : <p className="hint">No conversations match these filters.</p>)}
      </div>
    </Modal>
  );
}
