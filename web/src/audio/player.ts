import type { Playable } from '../data/packLoader'; import { planSteps, presets, type Side, type Step } from './pattern'; import { allowedClips, browserAllowed, clipsFor, type Clip, type ClipSource, type Lang, type SetTakes } from './clips';
export type Options = { reverse: boolean; /** The pattern to play (sayback#13); the listen-and-repeat preset when not given. */ steps?: Step[]; /** Called after a practice pause; `last` when no clip or pause follows. */ onPracticeEnd?: (last: boolean) => void; /** Playback speed of the source and target recordings, 1 is normal. */ rates?: Record<Side, number>; thinkingPauseMs: number; practicePauseMs: number; /** Silence after the practice pause, read when it starts so the app can skip it before the last phrase. */ delayMs?: () => number; onState?: (state: string) => void; onSource?: (source: ClipSource) => void; /** Read after the practice pause: true to emit `practiced` and wait for the app (a spoken command) instead of the delay and `ended`. */ awaitCommand?: () => boolean };
const silences = new Map<number, string>();
/** `ms` of silence as a WAV (8 kHz, 16-bit mono): pauses play on the audio element so a locked screen keeps the session going (sayback#52). */
function silence(ms: number) {
 let url = silences.get(ms);
 if (url) return url;
 const rate = 8000, bytes = Math.round((ms / 1000) * rate) * 2, buf = new ArrayBuffer(44 + bytes), v = new DataView(buf);
 const text = (at: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)); };
 text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVE'); text(12, 'fmt ');
 v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
 text(36, 'data'); v.setUint32(40, bytes, true);
 url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
 silences.set(ms, url);
 return url;
}
/** The page is hidden: the screen is locked or the app is in the background (sayback#52). */
export const hidden = () => document.visibilityState === 'hidden';
export class Player extends EventTarget {
 takes: SetTakes = new Map();
 /** The Audio filter's selected sources: only these play in a session (sayback#33). Empty is every source. */
 sources: string[] = [];
 private generation = 0;
 private timer: ReturnType<typeof setTimeout> | undefined;
 private remaining = 0;
 private started = 0;
 private wake?: () => void;
 private paused = false;
 private gate?: () => void;
 /**
  * One element for every recording. Safari only lets an element play outside a user gesture once
  * it has been played inside one, so a new Audio() per clip is refused as soon as the first clip
  * has ended and the next one starts from a timer (sayback#5).
  */
 private audio?: HTMLAudioElement;
 private rate = 1;
 private clip = false;
 /** A browser-voice utterance is in progress (the last fallback, sayback#25). */
 private speaking = false;
 private waiting = false;
 private emit(name: string) { this.dispatchEvent(new Event(name)); }
 /**
  * The one audio element. When something else pauses it (a call, Siri, another app), the player emits `interrupted`
  * so the session pauses and Play, on the lock screen too, resumes it (sayback#53).
  */
 private element() {
  if (this.audio) return this.audio;
  const audio = (this.audio = new Audio());
  // Still paused when the event arrives: a new source that started playing again is not an interruption.
  audio.onpause = () => { if (this.clip && !this.paused && audio.paused && !audio.ended) this.emit('interrupted'); };
  return audio;
 }
 private async ready() { if (this.paused) await new Promise<void>((r) => { this.gate = r; }); }
 private startTimer() {
  this.started = Date.now();
  this.timer = setTimeout(this.elapse, this.remaining);
 }
 /** A pause ends when its timer fires or its silence ends, whichever is first: a locked screen freezes timers but not audio (sayback#52). */
 private elapse = () => {
  clearTimeout(this.timer);
  this.timer = undefined;
  if (this.waiting && this.audio) {
   this.audio.onended = this.audio.onerror = null;
   const silencePlaying = this.clip;
   this.clip = false;
   if (silencePlaying) this.audio.pause();
  }
  this.waiting = false;
  this.wake?.();
  this.wake = undefined;
 };
 private async wait(ms: number, token: number) {
  this.remaining = ms;
  await this.ready();
  if (token !== this.generation) return;
  document.addEventListener('visibilitychange', this.keepAwake);
  try { await new Promise<void>((resolve) => { this.wake = resolve; this.waiting = true; this.startTimer(); this.keepAwake(); }); }
  finally { document.removeEventListener('visibilitychange', this.keepAwake); }
 }
 /**
  * While the page is hidden, a running pause plays its remaining time as silence, so iOS does not suspend a locked
  * screen between clips (sayback#52). With the screen on the timer alone carries it: no audio plays while the app
  * listens (sayback#56).
  */
 private keepAwake = () => {
  // Returning to the foreground must leave the audio element quiet before microphone listening resumes.
  if (this.waiting && this.clip && !hidden()) {
   this.clip = false;
   if (this.audio) { this.audio.onended = this.audio.onerror = null; this.audio.pause(); }
  }
  const left = this.remaining - (Date.now() - this.started);
  // Rounded up to 100 ms, so the silences stay few (each is cached); the timer still ends the pause on time.
  if (this.waiting && !this.paused && !this.clip && hidden() && left > 50) this.playSilence(Math.ceil(left / 100) * 100);
 };
 private playSilence(ms: number) {
  const audio = this.element();
  audio.onended = this.elapse;
  audio.onerror = null;
  audio.removeAttribute('crossorigin');
  audio.src = silence(ms);
  audio.defaultPlaybackRate = audio.playbackRate = 1;
  this.clip = true;
  void audio.play().catch(() => {});
 }
 private async play(entry: Playable, lang: 'en' | 'zh', token: number, onSource?: (source: ClipSource) => void) {
  await this.ready();
  if (token !== this.generation) return;
  // Of the selected sources: best platform model first, then lower ones, then human, then the bundled file; a recording that is missing or unreachable falls through (sayback#25).
  for (const clip of allowedClips(clipsFor(entry.id, lang, this.takes), this.sources)) {
   // Paused while a failing recording loaded: the next one waits for Resume.
   await this.ready();
   if (token !== this.generation) return;
   onSource?.({ kind: clip.kind, label: clip.label });
   try { await this.playUrl(clip.url, entry, lang, token); return; }
   catch { this.clip = false; if (token !== this.generation) return; }
  }
  // A locked screen cannot speak with the browser voice: the item is skipped (sayback#52).
  if (typeof speechSynthesis === 'undefined' || !browserAllowed(this.sources) || hidden()) throw new Error(`Recording unavailable: ${entry.id} (${lang})`);
  await this.ready();
  if (token !== this.generation) return;
  await this.speak(lang === 'zh' ? entry.zh : entry.en, lang, token, onSource);
 }
 /** The last fallback: the browser's own voice for the language, at the step's speed. */
 private async speak(text: string, lang: Lang, token: number, onSource?: (source: ClipSource) => void) {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
  const voices = speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang.toLowerCase().replace(/_/g, '-') === utterance.lang.toLowerCase())
   ?? voices.find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === lang);
  if (voice) utterance.voice = voice;
  utterance.rate = this.rate;
  onSource?.({ kind: 'browser', label: voice ? `browser voice ${voice.name}` : 'browser voice' });
  // Locking the screen mid-utterance would leave it hanging: cancel it and go on (sayback#52).
  let release = () => {};
  const lock = () => { if (token === this.generation && hidden()) { speechSynthesis.cancel(); release(); } };
  try { await new Promise<void>((resolve, reject) => {
   release = resolve;
   utterance.onend = () => resolve();
   // stop() cancels the utterance, which is not a failure.
   utterance.onerror = (e) => (e.error === 'interrupted' || e.error === 'canceled' ? resolve() : reject(new Error(`Browser voice failed: ${e.error}`)));
   this.wake = resolve;
   this.speaking = true;
   document.addEventListener('visibilitychange', lock);
   speechSynthesis.cancel();
   // Chrome keeps a pause() across cancel(), which would leave this utterance silent (sayback#27).
   speechSynthesis.resume();
   speechSynthesis.speak(utterance);
  }); } finally {
   document.removeEventListener('visibilitychange', lock);
   if (token === this.generation) { this.speaking = false; this.wake = undefined; }
  }
 }
 private async playUrl(url: string, entry: Playable, lang: 'en' | 'zh', token: number) {
  const audio = this.element();
  await new Promise<void>((resolve, reject) => {
   audio.onended = () => resolve();
   audio.onerror = () => reject(new Error(`Recording unavailable: ${entry.id} (${lang})`));
   if (url.startsWith('http')) audio.crossOrigin = 'anonymous'; else audio.removeAttribute('crossorigin');
   audio.preservesPitch = true;
   audio.src = url;
   // Loading a source resets the rate to the default one, so set both.
   audio.defaultPlaybackRate = audio.playbackRate = this.rate;
   this.wake = resolve;
   this.clip = true;
   // A pause() or stop() while play() is still starting rejects it with AbortError: not a failure.
   void audio.play().catch((e) => { if (e?.name !== 'AbortError') reject(e); });
  });
  // The audio element's Range request gets a 206, which a cache cannot store: fetch the whole file so the service worker keeps it for offline.
  if (!url.startsWith('http') && navigator.serviceWorker?.controller) void fetch(url).catch(() => undefined);
  if (token !== this.generation) return;
  audio.onended = audio.onerror = null;
  this.clip = false;
  this.wake = undefined;
 }
 /** Plays an entry once outside any session as a session would: the selected sources in fallback order, then the browser voice (sayback#43). */
 async playBest(entry: Playable, lang: Lang, rate: number, onSource?: (source: ClipSource) => void) {
  this.stop();
  const token = this.generation;
  this.rate = rate;
  await this.play(entry, lang, token, onSource);
 }
 /** Plays one chosen recording once, outside any session (sayback#23); `clip` null is the browser voice. Rejects when it cannot play; resolves when it ends or is stopped. */
 async playOne(entry: Playable, lang: Lang, clip: Clip | null, rate: number, onSource?: (source: ClipSource) => void) {
  this.stop();
  const token = this.generation;
  this.rate = rate;
  if (!clip) return this.speak(lang === 'zh' ? entry.zh : entry.en, lang, token, onSource);
  onSource?.({ kind: clip.kind, label: clip.label });
  try { await this.playUrl(clip.url, entry, lang, token); } catch (e) { this.clip = false; throw e; }
 }
 async playSequence(entry: Playable, o: Options) {
  const token = ++this.generation;
  this.paused = false;
  this.emit('playing');
  try {
   const plan = planSteps(o.steps ?? presets[0].steps, { reverse: o.reverse, rates: o.rates ?? { source: 1, target: 1 }, thinkingMs: o.thinkingPauseMs, practiceMs: o.practicePauseMs });
   for (const [i, a] of plan.entries()) {
    if (a.kind === 'clip') {
     this.rate = a.rate;
     o.onState?.(a.side === 'source' ? 'Speaking source' : 'Speaking target');
     await this.play(entry, a.lang, token, o.onSource);
    } else {
     o.onState?.(a.label);
     await this.wait(a.ms, token);
     if (token === this.generation && a.label === 'Practice aloud') o.onPracticeEnd?.(i === plan.length - 1);
    }
    if (token !== this.generation) return;
   }
   if (o.awaitCommand?.()) {
    o.onState?.('Listening');
    this.emit('practiced');
    return;
   }
   const delay = o.delayMs?.() ?? 0;
   if (delay > 0) {
    o.onState?.('Next phrase soon');
    await this.wait(delay, token);
    if (token !== this.generation) return;
   }
   this.emit('ended');
  } catch (e) {
   if (token === this.generation) this.dispatchEvent(new CustomEvent('error', { detail: e instanceof Error ? e.message : String(e) }));
  }
 }
 /** After `practiced`: wait `ms` (pausable, cancelled by stop) and then emit `ended`, as the delay after the practice pause does. */
 async endAfter(ms: number) {
  const token = this.generation;
  if (ms > 0) { await this.wait(ms, token); if (token !== this.generation) return; }
  this.emit('ended');
 }
 pause() {
  if (this.paused) return;
  this.paused = true;
  if (this.timer) { clearTimeout(this.timer); this.timer = undefined; this.remaining = Math.max(0, this.remaining - (Date.now() - this.started)); }
  this.audio?.pause();
  if (this.speaking) speechSynthesis.pause();
  this.emit('paused');
 }
 resume() {
  if (!this.paused) return;
  this.paused = false;
  // During a pause the element only plays silence and the timer carries the wait: a failed silence is not an error (sayback#53).
  if (this.clip) void this.audio?.play().catch((e) => { if (e?.name !== 'AbortError' && !this.waiting) this.dispatchEvent(new CustomEvent('error', { detail: String(e) })); });
  if (this.speaking) speechSynthesis.resume();
  if (this.waiting) { this.startTimer(); this.keepAwake(); }
  this.gate?.();
  this.gate = undefined;
  this.emit('playing');
 }
 stop() {
  this.generation++;
  this.paused = false;
  if (this.timer) clearTimeout(this.timer);
  this.timer = undefined;
  this.waiting = false;
  if (this.audio) { this.audio.pause(); this.audio.onended = this.audio.onerror = null; }
  this.clip = false;
  if (this.speaking) { this.speaking = false; speechSynthesis.cancel(); }
  this.wake?.();
  this.wake = undefined;
  this.gate?.();
  this.gate = undefined;
 }
 /**
  * iOS Safari (and the installed app) only lets speechSynthesis speak once it has been started inside a user gesture, so
  * a browser-voice line that follows a recording, from a timer, stayed silent (sayback#38). Call from a tap or click.
  */
 unlockSpeech() {
  if (typeof speechSynthesis === 'undefined' || this.speaking) return;
  const u = new SpeechSynthesisUtterance('');
  u.volume = 0;
  speechSynthesis.speak(u);
 }
}
