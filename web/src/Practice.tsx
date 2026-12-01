import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { StatusBar } from '@freeappstore/sdk/ui';
import { coreKeys, loadTakes, matchesAudio, warmTakes, type SetTakes } from './audio/clips';
import { Player } from './audio/player';
import { findPlayable, loadPack, type Conversation, type Entry, type Playable } from './data/packLoader';
import { Card, CheckSummary } from './practice/Card';
import { PlaybackBar } from './practice/PlaybackBar';
import { Queue } from './practice/Queue';
import { usePracticeSession } from './practice/usePracticeSession';
import type { Settings } from './session';
import { FilterSheet, activeFilters, type Filters } from './ui/FilterSheet';
import { CONVERSATION, filterConversations, filterEntries } from './ui/filters';
import { IconButton } from './ui/IconButton';
import { FilterIcon } from './ui/icons';
import { usePhone } from './ui/phone';

const pack = loadPack();
/** The platform manifests, kept for the page's lifetime: a revisit starts from them instead of an empty set (sayback#32). */
let loadedTakes: SetTakes | null = null;
const noTakes: SetTakes = new Map();

/** Where the learner is: the filters and the queue position. App owns it, so it survives a visit to Profile or My phrases. */
export type Position = Filters & { index: number };

/** `controls` is the slot in the Shell top bar that the filters (and, above phone width, the playback buttons) are rendered into. */
export default function Practice({ settings, mine, position, setPosition, controls }: {
  settings: Settings; mine: Entry[]; position: Position; setPosition: Dispatch<SetStateAction<Position>>; controls: HTMLElement | null;
}) {
  const { conversation, topic, difficulty, type, audio, index } = position;
  const [player] = useState(() => new Player());
  // The platform's recordings, by set: they drive the audio fallback and the Audio filter (sayback#25, #30). Null until first loaded.
  const [loaded, setLoaded] = useState(loadedTakes);
  const takes = loaded ?? noTakes;
  // With an Audio filter, the queue is only known once the manifests are in.
  const settled = loaded !== null || audio.length === 0;
  const [sheet, setSheet] = useState(false);
  const phone = usePhone();

  // What the filters select: the entries, or the lines of one conversation (the conversation type, sayback#28).
  const talking = type === CONVERSATION;
  const entries = [...pack.entries, ...mine];
  const heard = (id: string, filter: string[] = audio) => matchesAudio(id, filter, takes);
  const allHeard = (c: Conversation, filter: string[] = audio) => c.lines.every((l) => heard(l.id, filter));
  const talks = filterConversations(pack.conversations, topic, difficulty).filter((c) => allHeard(c));
  const talk = talking ? talks.find((c) => c.id === conversation) ?? talks[0] : undefined;
  const queue: Playable[] = talking ? talk?.lines ?? [] : filterEntries(entries, topic, difficulty, type).filter((e) => heard(e.id));
  const current = queue[index];
  const lookup = (id: string): Playable | undefined => entries.find((e) => e.id === id) ?? findPlayable(id);
  const setIndex = (i: number) => setPosition((p) => ({ ...p, index: i }));

  const session = usePracticeSession({ player, settings, queue, index, setIndex, inOrder: talking });

  useEffect(() => {
    let on = true;
    if (loadedTakes) player.takes = loadedTakes;
    void loadTakes().then((t) => { loadedTakes = t; if (!on) return; player.takes = t; setLoaded(t); void warmTakes(t, coreKeys); });
    return () => { on = false; };
  }, [player]);
  // Sessions play only the selected sources (sayback#33).
  useEffect(() => { player.sources = audio; }, [player, audio]);
  // The position outlives this screen: a queue that got shorter meanwhile, such as deleted own phrases, starts again at the top (sayback#27).
  useEffect(() => { if (settled && index > 0 && index >= queue.length) setIndex(0); }, [settled, index, queue.length]);

  const filters: Filters = { conversation: talk?.id ?? conversation, topic, difficulty, type, audio };
  const filtersOn = activeFilters(filters);
  // Applying changed filters stops the session and starts the new queue at the top.
  const apply = (f: Filters) => {
    setSheet(false);
    if ((Object.keys(f) as (keyof Filters)[]).some((k) => String(f[k]) !== String(filters[k]))) { session.stop(); setPosition({ ...f, index: 0 }); }
  };

  const playback = (
    <PlaybackBar canPlay={settled && !!current} running={session.running} paused={session.paused} position={index} total={queue.length} leftMs={session.progress.leftMs}
      onPlay={session.start} onPause={session.pause} onResume={session.resume} onMove={session.move} onReplay={session.replay} onStop={session.stop} />
  );
  const filterButton = <IconButton label={filtersOn ? `Filters, ${filtersOn} active` : 'Filters'} icon={<FilterIcon />} badge={filtersOn} onClick={() => setSheet(true)} />;

  return (
    <div className="practice">
      {controls && createPortal(phone ? filterButton : <div className="topbar-controls">{playback}{filterButton}</div>, controls)}
      {phone && <div className="bottom-bar">{playback}<StatusBar /></div>}
      {sheet && <FilterSheet initial={filters} keep={(id, filter) => allHeard(pack.conversations.find((c) => c.id === id)!, filter)} onClose={() => setSheet(false)} onApply={apply} />}
      <Card current={current} settings={settings} talking={talking}
        veiled={settings.hideTarget && session.running && !session.targetSpoken}
        running={session.running} shown={session.progress.completed + 1} leftMs={session.progress.leftMs}
        listening={session.listening} result={session.result} checkNote={session.checkNote} status={session.status} source={session.source} lookup={lookup}
        takes={takes} playingChip={session.playingChip} onPlayChip={session.playChip} />
      {session.summary && <CheckSummary summary={session.summary} lookup={lookup} />}
      <Queue title={talk?.title ?? 'Queue'} queue={queue} index={index} reverse={settings.reverse} hideTarget={settings.hideTarget} onChoose={session.choose} />
      <footer>Phrase pack v{pack.version} - <a href="https://freeappstore.online">FreeAppStore</a></footer>
    </div>
  );
}
