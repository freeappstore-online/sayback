import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { StatusBar } from '@freeappstore/sdk/ui';
import { coreKeys, loadTakes, matchesAudio, playableSources, warmTakes, type SetTakes } from './audio/clips';
import { Player } from './audio/player';
import { findOwnOrPack, loadPack, type Conversation, type Entry, type Playable } from './data/packLoader';
import { Card, CheckSummary } from './practice/Card';
import { PlaybackBar } from './practice/PlaybackBar';
import { Queue } from './practice/Queue';
import { usePracticeSession } from './practice/usePracticeSession';
import type { Position } from './position';
import type { Settings } from './session';
import { FilterSheet, activeFilters, type Filters } from './ui/FilterSheet';
import { CONVERSATION, filterConversations, filterEntries, withTalks } from './ui/filters';
import { IconButton } from './ui/IconButton';
import { FilterIcon } from './ui/icons';
import { usePhone } from './ui/phone';
import { fas } from './fas';

const pack = loadPack();
/** The platform manifests, kept for the page's lifetime: a revisit starts from them instead of an empty set (sayback#32). */
let loadedTakes: SetTakes | null = null;
const noTakes: SetTakes = new Map();

/** `controls` is the slot in the Shell top bar that the filters (and, above phone width, the playback buttons) are rendered into. */
export default function Practice({ settings, mine, position, setPosition, controls }: {
  settings: Settings; mine: Entry[]; position: Position; setPosition: Dispatch<SetStateAction<Position>>; controls: HTMLElement | null;
}) {
  const { conversation, topic, difficulty, type } = position;
  // The sources that may play: the Audio filter's, without the browser voice when only recordings play (sayback#45).
  const audio = useMemo(() => playableSources(position.audio, settings.recordedOnly), [position.audio, settings.recordedOnly]);
  const [player] = useState(() => new Player());
  // The platform's recordings, by set: they drive the audio fallback and the Audio filter (sayback#25, #30). Null until first loaded.
  const [loaded, setLoaded] = useState(loadedTakes);
  const takes = loaded ?? noTakes;
  // With an Audio filter, the queue is only known once the manifests are in.
  const settled = loaded !== null || audio.length === 0;
  const [sheet, setSheet] = useState(false);
  const phone = usePhone();

  // What the filters select: the entries of the selected types, then the lines of each matching conversation (sayback#28, #34).
  // Built only when the filters, own phrases or recordings change, not on every tick of the session clock (sayback#41).
  const onlyTalks = type.length === 1 && type[0] === CONVERSATION;
  const allHeard = (c: Conversation, filter: string[] = audio) => c.lines.every((l) => matchesAudio(l.id, filter, takes));
  const { talks, queue, groups, headings } = useMemo(() => {
    const talks = withTalks(type) ? filterConversations(pack.conversations, topic, difficulty).filter((c) => (!conversation || c.id === conversation) && allHeard(c)) : [];
    const picked = onlyTalks ? [] : filterEntries([...pack.entries, ...mine], topic, difficulty, type.filter((t) => t !== CONVERSATION)).filter((e) => matchesAudio(e.id, audio, takes));
    const queue: Playable[] = [...picked, ...talks.flatMap((c) => c.lines)];
    const groups = [...picked.map(() => null), ...talks.flatMap((c) => c.lines.map(() => c.id))];
    // The queue list names each conversation above its first line.
    const headings = new Map(talks.map((c) => [picked.length + talks.slice(0, talks.indexOf(c)).reduce((n, t) => n + t.lines.length, 0), c.title]));
    return { talks, queue, groups, headings };
    // allHeard and onlyTalks follow from these.
  }, [mine, topic, difficulty, type, audio, conversation, takes]);
  // The saved item, found again by id: the queue may have changed since (own phrases, a pack update, new recordings);
  // otherwise the saved place, or the top when the queue got shorter (sayback#27, #41).
  const found = position.id ? queue.findIndex((e) => e.id === position.id) : -1;
  const index = found >= 0 ? found : position.index < queue.length ? position.index : 0;
  const current = queue[index];
  // The conversation the current line belongs to: its title heads the card (sayback#44).
  const talk = groups[index] ? talks.find((c) => c.id === groups[index]) : undefined;
  const lookup = (id: string) => findOwnOrPack(id, mine);
  const setIndex = (i: number) => setPosition((p) => ({ ...p, index: i, id: queue[i]?.id ?? '' }));

  const session = usePracticeSession({ player, settings, queue, groups, index, setIndex });

  // Manifests that arrive during a session wait for it to end: with an Audio filter they can change the queue, and the
  // session's play order holds queue indices (sayback#41).
  const running = useRef(false); running.current = session.running;
  const pending = useRef<SetTakes | null>(null);
  useEffect(() => {
    let on = true;
    if (loadedTakes) player.takes = loadedTakes;
    void loadTakes().then((t) => {
      loadedTakes = t;
      if (!on) return;
      player.takes = t;
      if (running.current) pending.current = t; else setLoaded(t);
      void warmTakes(t, coreKeys);
    });
    return () => { on = false; };
  }, [player]);
  useEffect(() => { if (!session.running && pending.current) { setLoaded(pending.current); pending.current = null; } }, [session.running]);
  // Sessions play only the selected sources (sayback#33).
  useEffect(() => { player.sources = audio; }, [player, audio]);

  const filters: Filters = { conversation, topic, difficulty, type, audio: position.audio };
  // With only recordings, a saved Browser voice choice is not shown in the sheet, so it is not counted (sayback#45).
  const filtersOn = activeFilters({ ...filters, audio: settings.recordedOnly ? filters.audio.filter((a) => a !== 'browser') : filters.audio });
  // Applying changed filters stops the session and starts the new queue at the top.
  const apply = (f: Filters) => {
    setSheet(false);
    if ((Object.keys(f) as (keyof Filters)[]).some((k) => String(f[k]) !== String(filters[k]))) { session.stop(); setPosition({ ...f, index: 0, id: '' }); }
  };

  const playback = (
    <PlaybackBar canPlay={settled && !!current} canStop={session.busy} running={session.running} paused={session.paused} position={index} total={queue.length} leftMs={session.progress.leftMs}
      onPlay={session.start} onPause={session.pause} onResume={session.resume} onMove={session.move} onReplay={session.replay} onStop={session.stop} />
  );
  const filterButton = <IconButton label={filtersOn ? `Filters, ${filtersOn} active` : 'Filters'} icon={<FilterIcon />} badge={filtersOn} onClick={() => setSheet(true)} />;

  return (
    <div className="practice">
      {controls && createPortal(phone ? filterButton : <div className="topbar-controls">{playback}{filterButton}</div>, controls)}
      {phone && <div className="bottom-bar">{playback}<StatusBar appName="Sayback" appId={fas.appId} /></div>}
      {sheet && <FilterSheet initial={filters} recordedOnly={settings.recordedOnly} keep={(id, filter) => allHeard(pack.conversations.find((c) => c.id === id)!, playableSources(filter, settings.recordedOnly))} onClose={() => setSheet(false)} onApply={apply} />}
      {talk && <h2>{talk.title}</h2>}
      <Card current={current} settings={settings} talking={onlyTalks}
        veiled={settings.hideTarget && session.running && !session.targetSpoken}
        running={session.running} shown={session.progress.completed + 1} leftMs={session.progress.leftMs}
        listening={session.listening} result={session.result} checkNote={session.checkNote} status={session.status} source={session.source} lookup={lookup}
        takes={takes} playingChip={session.playingChip} onPlayChip={session.playChip} />
      {session.summary && <CheckSummary summary={session.summary} lookup={lookup} />}
      <Queue headings={headings} queue={queue} index={index} ahead={session.ahead} reverse={settings.reverse} hideTarget={settings.hideTarget} onChoose={session.choose} />
      {/* The status bar links to the store page; no attribution here (sayback#51). */}
      <footer>Phrase pack v{pack.version}</footer>
    </div>
  );
}
