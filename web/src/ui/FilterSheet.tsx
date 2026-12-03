import { useState } from 'react';
import { Modal } from '@freeappstore/sdk/ui';
import { loadPack } from '../data/packLoader';
import { audioSources } from '../audio/clips';
import { CONVERSATION, difficulties, filterConversations, toggleIn, topicLabel, topics, types } from './filters';
import { IconButton } from './IconButton';
import { CheckIcon, CloseIcon, TrashIcon } from './icons';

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

/** Topic, difficulty, types and audio sources, kept as a draft until Apply so browsing does not stop playback. The `conversation` type can also narrow to one conversation (sayback#28, #34). */
export function FilterSheet({ initial, recordedOnly = false, keep = () => true, onApply, onClose }: { initial: Filters; /** Only recordings play, so the browser voice is not offered (sayback#45). */ recordedOnly?: boolean; /** Whether a conversation passes the draft's Audio filter. */ keep?: (conversationId: string, audio: string[]) => boolean; onApply: (f: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const sources = audioSources().filter((s) => !recordedOnly || s.id !== 'browser'), sourceIds = sources.map((s) => s.id);
  const audio = draft.audio.filter((id) => sourceIds.includes(id));
  const pick = (key: keyof Filters) => (v: string) => setDraft((d) => ({ ...d, [key]: v }));
  const picking = draft.type.includes(CONVERSATION);
  const talks = picking ? filterConversations(conversations, draft.topic, draft.difficulty).filter((c) => keep(c.id, draft.audio)) : [];
  const talk = talks.find((c) => c.id === draft.conversation);
  return (
    <Modal open onClose={onClose} ariaLabel="Filters" maxWidth={560}>
      <div className="filter-sheet">
        <div className="row"><h2>Filters</h2>
          <span className="row">
            <IconButton label="Reset filters" icon={<TrashIcon />} onClick={() => setDraft({ conversation: '', topic: 'all', difficulty: 'all', type: [], audio: [] })} />
            <IconButton label="Close filters" icon={<CloseIcon />} onClick={onClose} />
          </span>
        </div>
        <Group name="Topic" options={topics} value={draft.topic} onPick={pick('topic')} labelOf={topicLabel} />
        <Group name="Difficulty" options={difficulties} value={draft.difficulty} onPick={pick('difficulty')} />
        <Group name="Type (pick any)" options={['all', ...types]} value={draft.type.length ? draft.type : 'all'} onPick={(v) => setDraft((d) => ({ ...d, type: v === 'all' ? [] : toggleIn(types, d.type, v) }))} />
        <Group name="Audio (pick any)" options={['all', ...sources.map((s) => s.id)]} value={audio.length ? audio : 'all'}
          onPick={(v) => setDraft((d) => ({ ...d, audio: v === 'all' ? [] : toggleIn(sourceIds, d.audio, v) }))} labelOf={(v) => sources.find((s) => s.id === v)?.label ?? 'All'} />
        {picking && (talks.length
          ? <Group name="Conversation" options={['all', ...talks.map((c) => c.id)]} value={talk?.id ?? 'all'} onPick={(v) => setDraft((d) => ({ ...d, conversation: v === 'all' ? '' : v }))} labelOf={(id) => talks.find((c) => c.id === id)?.title ?? 'All'} />
          : <p className="hint">No conversations match these filters.</p>)}
        <div className="sheet-actions"><IconButton primary label="Apply filters" icon={<CheckIcon />} onClick={() => onApply({ ...draft, conversation: talk?.id ?? '' })} /></div>
      </div>
    </Modal>
  );
}
