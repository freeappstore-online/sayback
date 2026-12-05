import { useEffect, useRef, useState } from 'react';
import type { Clip, ClipSource, Lang } from '../audio/clips';
import { stepsFor } from '../audio/pattern';
import { hidden, type Player } from '../audio/player';
import type { Playable } from '../data/packLoader';
import { addSession } from '../history';
import { lastPlayed, recordPlayed } from '../played';
import { pwa } from '../pwa';
import { buildOrder, stopMessages, stopReason, type Settings } from '../session';
import type { Command } from '../speech/commands';
import type { CheckResult, Level } from '../speech/compare';
import { listenForCommand, listenForPhrase, type PhraseListener } from '../speech/listener';
import { isRecognitionSupported } from '../speech/recognizer';

const TICK_MS = 250;
/** How long after the practice pause the check keeps listening for the end of the phrase. */
const CHECK_GRACE_MS = 2500;

export type CheckView = CheckResult & { id: string; replayed: boolean };
export type Summary = { matched: number; close: number; missed: number; practise: string[] };
export type Listening = null | 'command' | 'phrase';
/** Names one recording chip of an entry; `undefined` is the tapped text, which plays the best recording of the selected sources (sayback#43). */
export const chipKey = (id: string, lang: Lang, clip: Clip | null | undefined) => `${id}:${lang}:${clip === undefined ? 'best' : clip?.url ?? 'browser'}`;

/**
 * The practice session (sayback#5, #7, #8, #13, #20): plays the queue through the player with repeats, loop,
 * shuffle, the maximum and the timer; runs the pronunciation check and the hands-free command listener; and
 * reports what the screen shows. Everything the player's event handlers read lives in refs, so they never see
 * a stale render.
 */
export function usePracticeSession({ player, settings, queue, groups, index, setIndex, settled, startup }: {
  player: Player;
  settings: Settings;
  queue: Playable[];
  /** Each item's conversation, null for an entry: a conversation's lines always play in order, as one block (sayback#34). */
  groups: (string | null)[];
  index: number;
  setIndex: (i: number) => void;
  settled: boolean;
  startup: { current: { pending: boolean; picked: string | null } };
}) {
  const [status, setStatus] = useState('Ready');
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [source, setSource] = useState<ClipSource | null>(null);
  const [listening, setListening] = useState<Listening>(null);
  const [result, setResult] = useState<CheckView | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [checkNote, setCheckNote] = useState<string | null>(null);
  const [progress, setProgress] = useState({ completed: 0, leftMs: null as number | null });
  const [targetSpoken, setTargetSpoken] = useState(false);
  // The recording chip playing on its own (sayback#23): `<id>:<lang>:<url or browser>`.
  const [playingChip, setPlayingChip] = useState<string | null>(null);
  // A tapped queue item playing once, outside a session: Stop can end it (sayback#41).
  const [previewing, setPreviewing] = useState(false);
  const chipToken = useRef(0);
  const busy = running || previewing || playingChip !== null;
  const busyRef = useRef(busy); busyRef.current = busy;
  useEffect(() => pwa.addBusyGuard(() => busyRef.current), []);
  const currentId = queue[index]?.id;
  useEffect(() => { setResult(null); setCheckNote(null); }, [currentId]);

  const live = useRef(settings); live.current = settings;
  const items = useRef(queue); items.current = queue;
  const blocks = useRef(groups); blocks.current = groups;
  // The player's handlers are registered once: they must select with this render's queue, not the first one's.
  const select = useRef(setIndex); select.current = setIndex;
  const active = useRef(false), pausedRef = useRef(false);
  // The running session: play order (queue indices), position in it, phrases finished, time left.
  // `failed`: items skipped in a row because no recording would play (sayback#45).
  const session = useRef({ order: [] as number[], cursor: 0, completed: 0, plays: 0, leftMs: null as number | null, expired: false, failed: 0 });
  // Hands-free: the running command listener, whether the session waits for a command, and the latest handlers.
  const listener = useRef<{ cancel: () => void } | null>(null), awaiting = useRef(false);
  const advance = useRef(() => {});
  const latest = useRef({ command: (_c: Command) => {}, timeout: () => {}, failed: () => {} });
  // The pronunciation check for the phrase being practised, and the phrases checked so far this session.
  const check = useRef({
    evaluation: null as Promise<CheckView | null> | null, state: 'idle' as 'idle' | 'listening' | 'done' | 'failed',
    listener: null as PhraseListener | null, alts: [] as string[], atEnd: false,
    grace: undefined as ReturnType<typeof setTimeout> | undefined, token: 0, replayed: false, records: new Map<string, Level>(),
  });

  // Shuffled orders play the never played first, then those played longer ago, then the most recent half of the
  // queue, random within each tier, so passes differ and what was just heard comes last (sayback#40, #41).
  const order = (first?: number, avoidFirst?: number) => {
    const rank = new Map([...lastPlayed().keys()].map((id, r) => [id, r]));
    const recent = Math.ceil(items.current.length / 2);
    const tier = (i: number) => { const r = rank.get(items.current[i].id); return r === undefined ? 0 : r < recent ? 2 : 1; };
    return buildOrder(blocks.current, { shuffle: live.current.shuffle, first, avoidFirst, recency: tier });
  };
  // A session from `start`: shuffled, the block holding `start` first and the rest by recency; otherwise the whole
  // queue in order. Either way positioned at `start`, so Previous can go back before it (sayback#32). A shuffled
  // session started with Play leads with the selection only if the learner picked it or it was prepared on open.
  const orderFrom = (start: number, lead = true) => {
    const o = order(lead ? start : undefined, lead ? undefined : start);
    return { order: o, cursor: lead ? o.indexOf(start) : 0 };
  };
  useEffect(() => {
    if (!startup.current.pending || !settled) return;
    startup.current.pending = false;
    if (!settings.shuffle || !queue.length) return;
    const first = order(undefined, index)[0];
    startup.current.picked = queue[first].id;
    select.current(first);
  }, [settled, queue, index, settings.shuffle, startup]);
  // A new pass of a looping session: the whole queue, reshuffled when shuffling (no entry pinned first).
  const nextPass = () => order();
  const lastPhrase = () => live.current.maxPhrases > 0 && session.current.completed + 1 >= live.current.maxPhrases;
  // No wait after the phrase that ends the session.
  const delayMs = () => (session.current.expired || (lastPhrase() && lastRepeat()) ? 0 : live.current.delaySec * 1000);
  // A locked screen (or a hidden page) plays the list without listening: no microphone there (sayback#52).
  const checkOn = () => live.current.checkPronunciation && isRecognitionSupported() && !hidden();
  const wantsCommand = () => live.current.handsFree && isRecognitionSupported() && !hidden() && !session.current.expired && !lastPhrase();
  const lastRepeat = () => session.current.plays + 1 >= live.current.repeatCount;

  useEffect(() => {
    const ended = () => {
      // A tapped queue item (sayback#20) plays once outside a session.
      if (!active.current) { setPreviewing(false); setStatus('Ready'); return; }
      const s = session.current;
      s.failed = 0;
      // Repeat the phrase before moving on, unless the time is up.
      if (!s.expired && !lastRepeat()) { s.plays++; run(s.order[s.cursor]); return; }
      s.completed++; s.plays = 0;
      const atEnd = s.cursor + 1 >= s.order.length;
      // A conversation plays through once and stops, or replays when looping, unless the learner goes on (sayback#34).
      const g = blocks.current, talk = g[s.order[s.cursor]];
      const talkDone = talk !== null && g[s.order[s.cursor + 1]] !== talk && !live.current.continueConversations;
      const reason = stopReason({ completed: s.completed, maxPhrases: live.current.maxPhrases, expired: s.expired, atEnd, loop: live.current.loop, talkDone });
      if (reason) { finish(stopMessages[reason]); return; }
      if (talkDone) s.cursor = s.order.findIndex((i) => g[i] === talk);
      else if (atEnd) { s.order = nextPass(); s.cursor = 0; } else s.cursor++;
      setProgress((p) => ({ ...p, completed: s.completed }));
      go(s.order[s.cursor]);
    };
    advance.current = ended;
    const practiced = () => {
      if (!active.current) return;
      const c = check.current;
      c.atEnd = true;
      // The check comes first; the command (hands-free) is listened for after it.
      if (c.state === 'listening') { c.atEnd = true; setStatus('Checking your phrase'); c.grace = setTimeout(settleCheck, CHECK_GRACE_MS); }
      else if (c.state === 'done') decideWhenReady();
      // A pattern without a practice pause: the check listens after the last step.
      else if (c.state === 'idle' && checkOn()) {
        startCheck(); c.atEnd = true; setStatus('Checking your phrase');
        c.grace = setTimeout(settleCheck, Math.max(CHECK_GRACE_MS, live.current.practiceSec * 1000));
      } else afterCheck();
    };
    const error = (e: Event) => {
      const message = (e as CustomEvent<string>).detail, s = session.current;
      // An item with no recording that plays (offline, or only recordings allowed) is skipped, not the end of the session,
      // unless the time is up or nothing in the whole pass played (sayback#45).
      if (active.current && message.startsWith('Recording unavailable') && !s.expired && ++s.failed < s.order.length) {
        s.plays = 0;
        if (s.cursor + 1 < s.order.length) s.cursor++;
        else if (live.current.loop) { s.order = nextPass(); s.cursor = 0; }
        else { finish(stopMessages.end); return; }
        go(s.order[s.cursor]);
        return;
      }
      // A session that ends on an error keeps its pronunciation results.
      if (active.current) { finish(message); return; }
      teardown();
      setRunning(false); setPaused(false); setPreviewing(false); setStatus(message);
    };
    player.addEventListener('ended', ended);
    player.addEventListener('practiced', practiced);
    player.addEventListener('error', error);
    // Audio paused by something else (a call, Siri, another app): the session pauses, so Play resumes it (sayback#53).
    const interrupted = () => { if (active.current && !pausedRef.current) pause(); };
    player.addEventListener('interrupted', interrupted);
    return () => {
      player.removeEventListener('interrupted', interrupted);
      player.removeEventListener('ended', ended);
      player.removeEventListener('practiced', practiced);
      player.removeEventListener('error', error);
      // Leaving the screen ends the session: no listener, timer or later step may run on another screen (sayback#32).
      teardown();
      chipToken.current++;
      player.stop();
    };
  }, [player]);

  // Session timer: counts down only while playing, not while paused. At zero the current phrase finishes and the session stops (see `ended`).
  useEffect(() => {
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now(), dt = now - last; last = now;
      const s = session.current;
      if (!active.current || pausedRef.current || s.leftMs === null || s.expired) return;
      s.leftMs = Math.max(0, s.leftMs - dt);
      if (s.leftMs === 0) {
        s.expired = true;
        // Waiting for a spoken command (possibly without a timeout): time is up, so the session ends now (sayback#32).
        if (awaiting.current) { stopListening(); awaiting.current = false; advance.current(); }
      }
      setProgress((p) => ({ ...p, leftMs: s.leftMs }));
    }, TICK_MS);
    return () => clearInterval(id);
  }, []);

  // A hidden page (screen lock, tab switch) keeps playing the list, without listening (sayback#52): a pending
  // pronunciation check is dropped and a session waiting for a spoken command moves on.
  useEffect(() => {
    // Paused, resume() does the same.
    const change = () => { if (hidden() && active.current && !pausedRef.current) dropListening(); };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, [player]);

  /** Plays queue entry `i`; a `preview` (a tapped queue item) plays the pattern once, without listening or the delay. */
  function run(i: number, preview = false) {
    const e = items.current[i];
    if (!e) return;
    const s = live.current;
    setTargetSpoken(false); stopListening(); awaiting.current = false; resetCheck();
    void player.playSequence(e, {
      reverse: s.reverse, steps: stepsFor(s.patternId, s.customSteps), rates: { source: s.sourceRate, target: s.targetRate },
      thinkingPauseMs: s.thinkingSec * 1000, practicePauseMs: s.practiceSec * 1000,
      delayMs: preview ? () => 0 : delayMs,
      // After the last repeat the app takes over: it checks the pronunciation and/or waits for a spoken command. Listening starts with the practice pause, never while audio plays.
      awaitCommand: () => !preview && lastRepeat() && (checkOn() || wantsCommand()),
      onState: (state) => {
        setStatus(state);
        if (state === 'Speaking target') setTargetSpoken(true);
        if (!preview && state === 'Practice aloud' && check.current.state === 'idle' && checkOn() && lastRepeat()) startCheck();
      },
      // A pattern with more steps after its first practice pause: the check ends there, so it never listens while audio plays.
      onPracticeEnd: (last) => { if (!last && check.current.state === 'listening') settleCheck(); },
      onSource: setSource,
    });
  }
  function go(i: number) { session.current.plays = 0; check.current.replayed = false; select.current(i); recordPlayed(items.current[i].id); run(i); }

  function stopCheckListener() {
    const c = check.current;
    if (c.listener) { if (!c.alts.length) c.alts = c.listener.heard(); c.listener.cancel(); c.listener = null; }
    setListening((l) => (l === 'phrase' ? null : l));
  }
  function resetCheck() {
    const c = check.current;
    clearTimeout(c.grace); c.grace = undefined; stopCheckListener();
    c.state = 'idle'; c.alts = []; c.atEnd = false; c.evaluation = null; c.token++;
  }
  function openCheckListener() {
    const c = check.current;
    setListening('phrase');
    c.listener = listenForPhrase({
      lang: live.current.reverse ? 'en-US' : 'zh-CN',
      onFinal: (alts) => { c.listener = null; c.alts = alts; if (c.atEnd) clearTimeout(c.grace); settleCheck(); },
      onError: () => {
        const atEnd = c.atEnd;
        clearTimeout(c.grace); stopCheckListener(); c.state = 'failed';
        setCheckNote('Microphone unavailable: pronunciation check skipped');
        if (atEnd && active.current) afterCheck();
      },
    });
  }
  function startCheck() { const c = check.current; c.state = 'listening'; c.alts = []; c.atEnd = false; openCheckListener(); }
  // Compares what was heard with the phrase and shows the badge at once; the decision (replay, next) waits for the end of the practice pause.
  function settleCheck() {
    const c = check.current, t = c.token;
    clearTimeout(c.grace); stopCheckListener(); c.state = 'done';
    const e = items.current[session.current.order[session.current.cursor]];
    if (!e) return;
    const zh = !live.current.reverse, alts = c.alts, replayed = c.replayed;
    c.evaluation = import('../speech/compare')
      .then((m) => ({ id: e.id, replayed, ...m.checkPhrase(zh ? 'zh' : 'en', { text: zh ? e.zh : e.en, pinyin: e.pinyin }, alts) }))
      .catch(() => {
        if (t === c.token) { c.state = 'failed'; setCheckNote('Pronunciation check unavailable: check skipped'); }
        return null;
      });
    void c.evaluation.then((v) => { if (t !== c.token || !v) return; setResult(v); c.records.set(v.id, v.level); });
    decideWhenReady();
  }
  function decide(v: CheckView) {
    const c = check.current;
    // A comparison can finish loading while paused, or have more than one continuation awaiting it.
    if (!active.current || pausedRef.current || !c.atEnd) return;
    c.atEnd = false;
    // A missed phrase is replayed once before moving on, when asked for.
    if (v.level === 'missed' && live.current.replayMissed && !c.replayed && !session.current.expired) {
      c.replayed = true; setStatus('Replaying the phrase'); run(session.current.order[session.current.cursor]); return;
    }
    afterCheck();
  }
  function decideWhenReady() {
    const c = check.current, t = c.token;
    void c.evaluation?.then((v) => {
      if (t !== c.token || !active.current || pausedRef.current || !c.atEnd) return;
      if (v) decide(v); else afterCheck();
    });
  }
  // Then the spoken command (hands-free), or on to the next phrase after the usual delay.
  function afterCheck() {
    if (!active.current || pausedRef.current) return;
    check.current.atEnd = false;
    if (wantsCommand()) beginListening(); else { setStatus('Next phrase soon'); void player.endAfter(delayMs()); }
  }

  function stopListening() { listener.current?.cancel(); listener.current = null; setListening((l) => (l === 'command' ? null : l)); }
  function beginListening() {
    stopListening(); awaiting.current = true; setListening('command'); setStatus('Listening');
    const s = live.current;
    listener.current = listenForCommand({
      langs: s.commandLangs, timeoutMs: s.commandTimeoutSec * 1000,
      onCommand: (c) => latest.current.command(c), onTimeout: () => latest.current.timeout(), onError: () => latest.current.failed(),
    });
  }

  /** Ends everything the session runs besides the player: the check, the listener, the session itself. */
  function teardown() { resetCheck(); stopListening(); awaiting.current = false; active.current = false; pausedRef.current = false; }
  function finish(message: string) {
    teardown();
    const records = [...check.current.records];
    check.current.records = new Map();
    if (records.length) {
      const count = (l: Level) => records.filter(([, v]) => v === l).length;
      const s = { matched: count('match'), close: count('close'), missed: count('missed'), practise: records.filter(([, v]) => v === 'missed').map(([id]) => id) };
      setSummary(s);
      if (live.current.keepHistory) addSession({ at: new Date().toISOString(), ...s });
    }
    setRunning(false); setPaused(false); setStatus(message);
  }
  function clearChip() { chipToken.current++; setPlayingChip(null); }
  /** Stops the session, or outside one a tapped item's preview or a recording chip. */
  function stop() {
    player.stop(); clearChip();
    if (active.current) { finish('Stopped'); return; }
    setPreviewing(false); setStatus('Ready');
  }
  function pause() {
    stopListening();
    const c = check.current;
    if (c.state === 'listening') { clearTimeout(c.grace); stopCheckListener(); }
    player.pause(); pausedRef.current = true; setPaused(true);
  }
  /** Hidden page: drop the pronunciation check and go on as without it; a session waiting for a command moves on. */
  function dropListening() {
    const c = check.current;
    if (c.state === 'listening') {
      const atEnd = c.atEnd;
      clearTimeout(c.grace); stopCheckListener(); c.state = 'failed';
      if (atEnd) afterCheck();
    }
    if (awaiting.current) { stopListening(); awaiting.current = false; advance.current(); }
  }
  function resume() {
    if (!active.current || !pausedRef.current) return;
    player.unlockSpeech();
    player.resume();
    pausedRef.current = false; setPaused(false);
    // Resumed from the lock screen: no listening there.
    if (hidden() && active.current) { dropListening(); return; }
    // Resume an existing command wait before a check continuation can open a new one.
    if (awaiting.current && active.current) { beginListening(); return; }
    const c = check.current;
    if (c.state === 'listening') { if (c.atEnd) settleCheck(); else openCheckListener(); }
    else if (c.state === 'done' && c.atEnd) decideWhenReady();
    else if (c.state === 'failed' && c.atEnd) afterCheck();
  }
  function start() {
    player.unlockSpeech();
    if (!items.current[index]) return;
    // A tapped item's preview or a recording chip may still be playing (sayback#32).
    player.stop(); clearChip();
    const minutes = live.current.sessionMinutes;
    const fresh = !live.current.shuffle || startup.current.picked === items.current[index].id;
    startup.current.picked = null; setPreviewing(false);
    session.current = { ...orderFrom(index, fresh), completed: 0, plays: 0, leftMs: minutes > 0 ? minutes * 60000 : null, expired: false, failed: 0 };
    setProgress({ completed: 0, leftMs: session.current.leftMs }); setSummary(null); setResult(null); setCheckNote(null);
    check.current.records = new Map(); check.current.replayed = false;
    if (live.current.checkPronunciation) void import('../speech/compare').catch(() => {});
    active.current = true; pausedRef.current = false; setRunning(true); setPaused(false);
    go(session.current.order[session.current.cursor]);
  }
  /** Jump within the running session by `delta` places in play order (0 replays the phrase); outside one, move the selection. */
  function move(delta: number) {
    player.unlockSpeech();
    player.stop(); clearChip(); pausedRef.current = false; setPaused(false); setPreviewing(false);
    if (!active.current) {
      const i = Math.max(0, Math.min(items.current.length - 1, index + delta));
      startup.current.picked = items.current[i]?.id ?? null; setStatus('Ready'); setSource(null); setIndex(i); return;
    }
    const s = session.current;
    let c = s.cursor + delta;
    if (c >= s.order.length) {
      if (live.current.loop) { s.order = nextPass(); c = 0; } else c = s.order.length - 1;
    }
    s.cursor = Math.max(0, c);
    go(s.order[s.cursor]);
  }
  /** A tapped queue item: jump there in a running session, else select it and play it once. */
  function choose(i: number) {
    player.unlockSpeech();
    player.stop(); clearChip(); pausedRef.current = false; setPaused(false);
    if (active.current) { Object.assign(session.current, orderFrom(i)); go(i); }
    else { startup.current.picked = items.current[i].id; setIndex(i); recordPlayed(items.current[i].id); setPreviewing(true); run(i, true); }
  }
  /** Plays one recording of an entry once, outside a session (sayback#23); `clip` null is the browser voice, `undefined` the best of the selected sources. */
  function playChip(e: Playable, lang: Lang, clip?: Clip | null) {
    if (active.current) stop();
    // playBest/playOne stop a preview without its `ended`, so it ends here.
    setPreviewing(false);
    const key = chipKey(e.id, lang, clip), token = ++chipToken.current, s = live.current;
    setPlayingChip(key); setStatus('Playing one recording');
    const rate = (lang === 'zh') === s.reverse ? s.sourceRate : s.targetRate;
    (clip === undefined ? player.playBest(e, lang, rate, setSource) : player.playOne(e, lang, clip, rate, setSource))
      .catch(() => { if (token === chipToken.current) setStatus(`Recording unavailable: ${clip?.chip ?? (lang === 'zh' ? 'Mandarin' : 'English')}`); })
      .finally(() => {
        if (token !== chipToken.current) return;
        setPlayingChip(null);
        if (!active.current) setStatus((st) => (st === 'Playing one recording' ? 'Ready' : st));
      });
  }
  /** Replay restarts the phrase in a session, or starts one. */
  function replay() { if (active.current) move(0); else start(); }

  // Lock-screen controls and the phrase shown there (sayback#52).
  const controls = useRef({ pause, resume, move }); controls.current = { pause, resume, move };
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => (active.current ? controls.current.resume() : undefined)],
      ['pause', () => (active.current ? controls.current.pause() : undefined)],
      ['nexttrack', () => controls.current.move(1)],
      ['previoustrack', () => controls.current.move(-1)],
    ];
    for (const [action, run] of handlers) { try { ms.setActionHandler(action, run); } catch { /* unsupported action */ } }
    return () => { for (const [action] of handlers) { try { ms.setActionHandler(action, null); } catch { /* unsupported action */ } } };
  }, [player]);
  const shown = queue[index];
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.playbackState = running ? (paused ? 'paused' : 'playing') : 'none';
    // Outside a session the lock screen shows no phrase (sayback#53).
    ms.metadata = running && shown && typeof MediaMetadata !== 'undefined' ? new MediaMetadata({ title: `${shown.zh} · ${shown.en}`, artist: 'Sayback' }) : null;
  }, [running, paused, shown]);

  latest.current = {
    command: (c) => {
      stopListening(); awaiting.current = false;
      if (c === 'next') advance.current(); else if (c === 'repeat') move(0); else if (c === 'back') move(-1); else stop();
    },
    timeout: () => {
      stopListening(); awaiting.current = false;
      if (live.current.onNoCommand === 'stop') { player.stop(); finish('No command heard: stopped'); } else advance.current();
    },
    failed: () => { player.stop(); finish('Microphone unavailable: hands-free stopped'); },
  };

  return {
    /** In a session, the queue indices still to play in play order (shuffled or not); null outside one. */
    ahead: running ? session.current.order.slice(session.current.cursor) : null,
    status, running, paused, source, listening, result, summary, checkNote, progress, targetSpoken, playingChip,
    /** Something plays that Stop can end: the session, a preview or a recording chip. */
    busy,
    start, pause, resume, stop, move, choose, replay, playChip,
  };
}
