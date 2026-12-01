import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { clipsFor, coreKeys, loadTakes, matchesAudio, warmTakes, type Clip, type ClipSource, type Lang, type SetTakes } from './audio/clips'; import { findPlayable, loadPack, type Entry, type Playable } from './data/packLoader'; import { CONVERSATION, filterConversations, filterEntries } from './ui/filters'; import { IconButton } from './ui/IconButton'; import { FilterSheet, activeFilters } from './ui/FilterSheet'; import { usePhone } from './ui/phone'; import { StatusBar } from '@freeappstore/sdk/ui'; import { FilterIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, ReplayIcon, StopIcon } from './ui/icons'; import { Player } from './audio/player';
import { listenForCommand, listenForPhrase, type PhraseListener } from './speech/listener'; import type { CheckResult, Level } from './speech/compare'; import { addSession } from './history'; import { commandWords, type Command } from './speech/commands'; import { isRecognitionSupported } from './speech/recognizer';
import { stepsFor } from './audio/pattern';
import { buildOrder, formatClock, stopMessages, stopReason, type Settings } from './session';
const pack = loadPack();
const TICK_MS = 250;
/** How long after the practice pause the check keeps listening for the end of the phrase. */
const CHECK_GRACE_MS = 2500;
type CheckView = CheckResult & { id: string; replayed: boolean };
type Summary = { matched: number; close: number; missed: number; practise: string[] };
const levelLabel: Record<Level, string> = { match: 'Match', close: 'Close', missed: 'Missed' };
/** Where the learner is in the queue. App owns it, so it survives a visit to Profile. */
export type Position = { /** The Audio filter (sayback#30). */ audio: string; /** With the `conversation` type (sayback#28): the chosen conversation's id; the first one that passes the filters when empty or filtered out. */ conversation: string; topic: string; difficulty: string; type: string; index: number };

/** `controls` is the slot in the Shell top bar that the filters (and, above phone width, the playback buttons) are rendered into. */
export default function Practice({settings,mine,position,setPosition,controls}:{settings:Settings;mine:Entry[];position:Position;setPosition:Dispatch<SetStateAction<Position>>;controls:HTMLElement|null}) {
 const {conversation,topic,difficulty,type,audio,index}=position; const talking=type===CONVERSATION;
 const [sheet,setSheet]=useState(false);
 const setIndex=(v:number)=>setPosition(p=>({...p,index:v}));
 const [targetSpoken,setTargetSpoken]=useState(false);
 const [status,setStatus]=useState('Ready'), [running,setRunning]=useState(false), [paused,setPaused]=useState(false), [source,setSource]=useState<ClipSource|null>(null);
 const [listening,setListening]=useState<null|'command'|'phrase'>(null);
 const [result,setResult]=useState<CheckView|null>(null), [summary,setSummary]=useState<Summary|null>(null), [checkNote,setCheckNote]=useState<string|null>(null);
 const [progress,setProgress]=useState({completed:0,leftMs:null as number|null});
 const [showMore,setShowMore]=useState(0); const [player]=useState(()=>new Player()); const [takes,setTakes]=useState<SetTakes>(new Map()), [playingChip,setPlayingChip]=useState<string|null>(null), chipToken=useRef(0); const heard=(id:string)=>matchesAudio(id,audio,takes); const talkHeard=(c:{lines:{id:string}[]},a=audio)=>c.lines.every(l=>matchesAudio(l.id,a,takes)); const entries=[...pack.entries,...mine]; const talks=filterConversations(pack.conversations,topic,difficulty).filter(c=>talkHeard(c)), talk=talking?talks.find(c=>c.id===conversation)??talks[0]:undefined; const queue:Playable[]=talking?talk?.lines??[]:filterEntries(entries,topic,difficulty,type).filter(e=>heard(e.id)); const current=queue[index];
 const lookup=(id:string):Playable|undefined=>entries.find(e=>e.id===id)??findPlayable(id);
 const { reverse, maxPhrases, showPinyin, hideTarget } = settings;
 // Size is per-device inline; the typeface is a `.card-font-<id>` class from index.css.
 const text=(k:'original'|'translation'|'pinyin',cls:string)=>({className:`${cls} card-font-${settings[`${k}Font`]}`,style:{fontSize:`${settings[`${k}Size`]}px`}});
 const enRole=reverse?'translation':'original', zhRole=reverse?'original':'translation';
 // Everything the player's event handlers read lives in refs, so they never see a stale render.
 const live=useRef(settings); live.current=settings; const inTalk=useRef(false); inTalk.current=talking; const items=useRef(queue); items.current=queue;
 const active=useRef(false), pausedRef=useRef(false);
 // The running session: play order (queue indices), position in it, phrases finished, time left.
 // Hands-free: the running command listener, whether the session is waiting for a command, and the latest handlers.
 const listener=useRef<{cancel:()=>void}|null>(null), awaiting=useRef(false), advance=useRef(()=>{}), latest=useRef({command:(_c:Command)=>{},timeout:()=>{},failed:()=>{}});
 // The pronunciation check (sayback#8) for the phrase being practised, and the phrases checked so far this session.
 const check=useRef({evaluation:null as Promise<CheckView>|null,state:'idle' as 'idle'|'listening'|'done'|'failed',listener:null as PhraseListener|null,alts:[] as string[],atEnd:false,grace:undefined as ReturnType<typeof setTimeout>|undefined,token:0,replayed:false,records:new Map<string,Level>()});
 const session=useRef({order:[] as number[],cursor:0,completed:0,plays:0,leftMs:null as number|null,expired:false});

 // The position outlives this screen (App owns it): a queue that got shorter meanwhile, such as deleted own phrases, starts again at the top (sayback#27).
 useEffect(()=>{ if(index>0&&index>=queue.length)setIndex(0); },[index,queue.length]);

 useEffect(()=>{ let on=true; void loadTakes().then(t=>{if(on){player.takes=t;setTakes(t);void warmTakes(t,coreKeys);}}); return ()=>{on=false;}; },[player]);

 useEffect(()=>{
  const ended=()=>{
   // A tapped queue item (sayback#20) plays once outside a session.
   if(!active.current){ setStatus('Ready'); return; }
   const s=session.current;
   // Repeat the phrase before moving on, unless the session is stopping or the time is up.
   if(active.current&&!s.expired&&s.plays+1<live.current.repeatCount){ s.plays++; run(s.order[s.cursor]); return; }
   s.completed++; s.plays=0;
   const atEnd=s.cursor+1>=s.order.length;
   const reason=stopReason({completed:s.completed,maxPhrases:live.current.maxPhrases,expired:s.expired,atEnd,loop:live.current.loop});
   if(!active.current||reason){ finish(reason?stopMessages[reason]:'Stopped'); return; }
   if(atEnd){ s.order=buildOrder(items.current.length,0,shuffled()); s.cursor=0; } else s.cursor++;
   setProgress(p=>({...p,completed:s.completed}));
   go(s.order[s.cursor]);
  };
  advance.current=ended;
  const practiced=()=>{
   if(!active.current)return; const c=check.current;
   // The check comes first; the command (hands-free) is listened for after it.
   if(c.state==='listening'){ c.atEnd=true; setStatus('Checking your phrase'); c.grace=setTimeout(settleCheck,CHECK_GRACE_MS); }
   else if(c.state==='done'){ const t=c.token; void c.evaluation?.then(v=>{ if(t===c.token&&active.current)decide(v); }); }
   // A pattern without a practice pause: the check listens after the last step.
   else if(c.state==='idle'&&checkOn()){ startCheck(); c.atEnd=true; setStatus('Checking your phrase'); c.grace=setTimeout(settleCheck,Math.max(CHECK_GRACE_MS,live.current.practiceSec*1000)); }
   else afterCheck();
  };
  const error=(e:Event)=>{resetCheck();stopListening(); awaiting.current=false; active.current=false; setRunning(false); setPaused(false); setStatus((e as CustomEvent<string>).detail);};
  player.addEventListener('ended',ended); player.addEventListener('practiced',practiced); player.addEventListener('error',error);
  return ()=>{ player.removeEventListener('ended',ended); player.removeEventListener('practiced',practiced); player.removeEventListener('error',error); stopListening(); player.stop(); };
 },[player]);

 // Session timer: counts down only while playing, not while paused. When it reaches zero the
 // current phrase finishes and the session stops (see `ended`).
 useEffect(()=>{
  let last=Date.now();
  const id=setInterval(()=>{
   const now=Date.now(), dt=now-last; last=now;
   const s=session.current;
   if(!active.current||pausedRef.current||s.leftMs===null||s.expired)return;
   s.leftMs=Math.max(0,s.leftMs-dt); if(s.leftMs===0)s.expired=true;
   setProgress(p=>({...p,leftMs:s.leftMs}));
  },TICK_MS);
  return ()=>clearInterval(id);
 },[]);

 // A hidden page (tab switch, screen lock) pauses playback; the user resumes it.
 useEffect(()=>{
  const hidden=()=>{ if(document.visibilityState==='hidden'&&active.current&&!pausedRef.current)pause(); };
  document.addEventListener('visibilitychange',hidden);
  return ()=>document.removeEventListener('visibilitychange',hidden);
 },[player]);

 /** Plays entry `i`; a `preview` (a tapped queue item, sayback#20) plays the pattern once, without listening or the delay. */
 function run(i:number,preview=false){
  const e=items.current[i]; if(!e)return; const s=live.current; setTargetSpoken(false); stopListening(); awaiting.current=false; resetCheck();
  void player.playSequence(e,{reverse:s.reverse,steps:stepsFor(s.patternId,s.customSteps),rates:{source:s.sourceRate,target:s.targetRate},thinkingPauseMs:s.thinkingSec*1000,practicePauseMs:s.practiceSec*1000,
   // No wait after the phrase that ends the session.
   delayMs:preview?()=>0:delayMs,
   // After the last repeat the app takes over: it checks the pronunciation and/or waits for a spoken command. Not while audio plays: listening starts with the practice pause.
   awaitCommand:()=>!preview&&session.current.plays+1>=live.current.repeatCount&&(checkOn()||wantsCommand()),
   onState:(state)=>{setStatus(state);if(state==='Speaking target')setTargetSpoken(true);if(!preview&&state==='Practice aloud'&&check.current.state==='idle'&&checkOn()&&session.current.plays+1>=live.current.repeatCount)startCheck();},
   // A pattern with more steps after its first practice pause: the check ends there, so it never listens while Sayback audio plays.
   onPracticeEnd:(last)=>{ if(!last&&check.current.state==='listening')settleCheck(); },onSource:setSource});
 }
 // No wait after the phrase that ends the session.
 // Lines of a conversation always play in order.
 function shuffled(){ return live.current.shuffle&&!inTalk.current; }
 function delayMs(){ return session.current.expired||(live.current.maxPhrases>0&&session.current.completed+1>=live.current.maxPhrases)?0:live.current.delaySec*1000; }
 function checkOn(){ return live.current.checkPronunciation&&isRecognitionSupported(); }
 function wantsCommand(){ return live.current.handsFree&&isRecognitionSupported()&&!session.current.expired&&!(live.current.maxPhrases>0&&session.current.completed+1>=live.current.maxPhrases); }
 function go(i:number){ session.current.plays=0; check.current.replayed=false; setIndex(i); run(i); }
 function stopCheckListener(){ const c=check.current; if(c.listener){ if(!c.alts.length)c.alts=c.listener.heard(); c.listener.cancel(); c.listener=null; } setListening(l=>l==='phrase'?null:l); }
 function resetCheck(){ const c=check.current; clearTimeout(c.grace); c.grace=undefined; stopCheckListener(); c.state='idle'; c.alts=[]; c.atEnd=false; c.evaluation=null; c.token++; }
 function openCheckListener(){
  const c=check.current; setListening('phrase');
  c.listener=listenForPhrase({lang:live.current.reverse?'en-US':'zh-CN',
   onFinal:alts=>{ c.listener=null; c.alts=alts; if(c.atEnd){ clearTimeout(c.grace); } settleCheck(); },
   onError:()=>{ const atEnd=c.atEnd; clearTimeout(c.grace); stopCheckListener(); c.state='failed'; setCheckNote('Microphone unavailable: pronunciation check skipped'); if(atEnd&&active.current)afterCheck(); }});
 }
 function startCheck(){ const c=check.current; c.state='listening'; c.alts=[]; c.atEnd=false; openCheckListener(); }
 // Compares what was heard with the phrase and shows the badge at once; the decision (replay, next) waits for the end of the practice pause.
 function settleCheck(){
  const c=check.current, t=c.token; clearTimeout(c.grace); stopCheckListener(); c.state='done';
  const e=items.current[session.current.order[session.current.cursor]], zh=!live.current.reverse, alts=c.alts, replayed=c.replayed;
  if(!e)return;
  c.evaluation=import('./speech/compare').then(m=>({id:e.id,replayed,...m.checkPhrase(zh?'zh':'en',{text:zh?e.zh:e.en,pinyin:e.pinyin},alts)}));
  void c.evaluation.then(v=>{ if(t!==c.token)return; setResult(v); c.records.set(v.id,v.level); if(c.atEnd&&active.current)decide(v); });
 }
 function decide(v:CheckView){
  const c=check.current; c.atEnd=false;
  // A missed phrase is replayed once before moving on, when asked for.
  if(v.level==='missed'&&live.current.replayMissed&&!c.replayed&&!session.current.expired){ c.replayed=true; setStatus('Replaying the phrase'); run(session.current.order[session.current.cursor]); return; }
  afterCheck();
 }
 // Then the spoken command (hands-free), or on to the next phrase after the usual delay.
 function afterCheck(){ if(wantsCommand())beginListening(); else { setStatus('Next phrase soon'); void player.endAfter(delayMs()); } }
 function stopListening(){ listener.current?.cancel(); listener.current=null; setListening(l=>l==='command'?null:l); }
 function beginListening(){
  stopListening(); awaiting.current=true; setListening('command'); setStatus('Listening');
  const s=live.current;
  listener.current=listenForCommand({langs:s.commandLangs,timeoutMs:s.commandTimeoutSec*1000,onCommand:c=>latest.current.command(c),onTimeout:()=>latest.current.timeout(),onError:()=>latest.current.failed()});
 }
 function finish(message:string){
  resetCheck(); const records=[...check.current.records]; check.current.records=new Map();
  if(records.length){
   const count=(l:Level)=>records.filter(([,v])=>v===l).length, practise=records.filter(([,v])=>v==='missed').map(([id])=>id), s={matched:count('match'),close:count('close'),missed:count('missed'),practise};
   setSummary(s); if(live.current.keepHistory)addSession({at:new Date().toISOString(),...s});
  }
  stopListening(); awaiting.current=false; active.current=false; pausedRef.current=false; setRunning(false); setPaused(false); setStatus(message); }
 function stop(){ player.stop(); finish('Stopped'); }
 function pause(){ stopListening(); const c=check.current; if(c.state==='listening'){ clearTimeout(c.grace); stopCheckListener(); } player.pause(); pausedRef.current=true; setPaused(true); }
 function resume(){ player.resume(); const c=check.current; if(c.state==='listening'){ if(c.atEnd)settleCheck(); else openCheckListener(); } if(awaiting.current&&active.current)beginListening(); pausedRef.current=false; setPaused(false); }
 // Plays one recording of the current phrase once (sayback#23), outside a session; `clip` null is the browser voice.
 function playChip(e:Playable,lang:Lang,clip:Clip|null){
  if(active.current)stop(); const key=`${e.id}:${lang}:${clip?.url??'browser'}`, token=++chipToken.current, s=live.current;
  setPlayingChip(key); setStatus('Playing one recording');
  player.playOne(e,lang,clip,(lang==='zh')===s.reverse?s.sourceRate:s.targetRate,setSource)
   .catch(()=>{ if(token===chipToken.current)setStatus(`Recording unavailable: ${clip?.chip}`); })
   .finally(()=>{ if(token===chipToken.current){ setPlayingChip(null); if(!active.current)setStatus(st=>st==='Playing one recording'?'Ready':st); } });
 }
 function change(fn:()=>void){ stop(); setIndex(0); fn(); }
 function start(){
  if(!current)return;
  const minutes=live.current.sessionMinutes;
  session.current={order:buildOrder(items.current.length,index,shuffled()),cursor:0,completed:0,plays:0,leftMs:minutes>0?minutes*60000:null,expired:false};
  setProgress({completed:0,leftMs:session.current.leftMs}); setSummary(null); setResult(null); setCheckNote(null); check.current.records=new Map(); check.current.replayed=false;
  if(live.current.checkPronunciation)void import('./speech/compare');
  active.current=true; pausedRef.current=false; setRunning(true); setPaused(false); run(index);
 }
 // Jump within the running session by `delta` places in play order (0 replays the phrase).
 function move(delta:number){
  player.skip(); pausedRef.current=false; setPaused(false);
  if(!active.current){ setIndex(Math.max(0,Math.min(queue.length-1,index+delta))); return; }
  const s=session.current; let c=s.cursor+delta;
  if(c>=s.order.length){ if(live.current.loop){ s.order=buildOrder(items.current.length,0,shuffled()); c=0; } else c=s.order.length-1; }
  s.cursor=Math.max(0,c); go(s.order[s.cursor]);
 }
 function choose(i:number){
  player.skip(); pausedRef.current=false; setPaused(false);
  if(active.current){ session.current.order=buildOrder(items.current.length,i,shuffled()); session.current.cursor=0; go(i); } else { setIndex(i); run(i,true); }
 }
 latest.current={
  command:(c)=>{ stopListening(); awaiting.current=false; if(c==='next')advance.current(); else if(c==='repeat')move(0); else if(c==='back')move(-1); else stop(); },
  timeout:()=>{ stopListening(); awaiting.current=false; if(live.current.onNoCommand==='stop'){ player.stop(); finish('No command heard: stopped'); } else advance.current(); },
  failed:()=>{ player.stop(); finish('Microphone unavailable: hands-free stopped'); },
 };
 const shown=progress.completed+1;
 // A large pack is listed 50 entries at a time (more on request), always including the current one.
 const shownCount=Math.max(50+showMore,index+1);
 // Hidden only while a phrase is playing and its target has not been spoken yet.
 const veiled=hideTarget&&running&&!targetSpoken;
 const filtersOn=activeFilters({conversation,topic,difficulty,type,audio});
 const phone=usePhone();
 const playback=<div className="playback" role="group" aria-label="Playback">
  <IconButton label="Previous" icon={<PreviousIcon/>} onClick={()=>move(-1)} disabled={!current}/>
  <IconButton primary label={!running?'Play':paused?'Resume':'Pause'} icon={running&&!paused?<PauseIcon/>:<PlayIcon/>} onClick={!running?start:paused?resume:pause} disabled={!running&&!current}/>
  <IconButton label="Next" icon={<NextIcon/>} onClick={()=>move(1)} disabled={!current}/>
  <IconButton label="Replay" icon={<ReplayIcon/>} onClick={()=>{if(active.current)move(0);else start();}} disabled={!current}/>
  <IconButton label="Stop" icon={<StopIcon/>} onClick={stop} disabled={!running}/>
  <span className="topbar-progress" data-testid="topbar-progress" title={progress.leftMs!==null&&running?`${formatClock(progress.leftMs)} left`:undefined}>{queue.length?index+1:0}/{queue.length}{running&&progress.leftMs!==null?` · ${formatClock(progress.leftMs)}`:''}</span>
 </div>;
 const recordings=current&&(['en','zh'] as const).filter(l=>!(veiled&&l===(reverse?'en':'zh'))).map(l=>({lang:l,clips:clipsFor(current.id,l,takes)}));
 const credits=(recordings??[]).flatMap(r=>r.clips.flatMap(c=>c.human?[{lang:r.lang,url:c.url,human:c.human}]:[]));
 const filters=<IconButton label={filtersOn?`Filters, ${filtersOn} active`:'Filters'} icon={<FilterIcon/>} badge={filtersOn} onClick={()=>setSheet(true)}/>;
 return <div className="practice">{controls&&createPortal(phone?filters:<div className="topbar-controls">{playback}{filters}</div>,controls)}{phone&&<div className="bottom-bar">{playback}<StatusBar/></div>}
  {sheet&&<FilterSheet initial={{conversation:talk?.id??conversation,topic,difficulty,type,audio}} keep={(id,a)=>talkHeard(pack.conversations.find(c=>c.id===id)!,a)} onClose={()=>setSheet(false)} onApply={f=>{setSheet(false);if(f.topic!==topic||f.difficulty!==difficulty||f.type!==type||f.audio!==audio||f.conversation!==(talk?.id??conversation))change(()=>setPosition(p=>({...p,...f})));}}/>}
  <section className="card" aria-live="polite">{current ? <>{current.speaker&&<p className="speaker" data-testid="speaker">Speaker {current.speaker}</p>}{(!reverse||!veiled)&&<p lang="en" {...text(enRole,'english')}>{current.en}</p>}{(reverse||!veiled)&&<><p lang="zh-Hans" {...text(zhRole,'chinese')}>{current.zh}</p>{showPinyin&&<p lang="zh-Latn-pinyin" {...text('pinyin','pinyin')}>{current.pinyin}</p>}</>}{veiled&&<p>Target hidden until it has been spoken.</p>}</> : <p>No {talking?'conversations':'entries'} match these filters.</p>}
   {recordings&&<div aria-label="Recordings" role="group">{recordings.map(r=><div key={r.lang} className="recordings" role="group" aria-label={r.lang==='en'?'English recordings':'Mandarin recordings'}><span className="rec-lang" aria-hidden="true">{r.lang==='en'?'EN':'中文'}</span>{r.clips.map(c=>{const key=`${current.id}:${r.lang}:${c.url}`;return <button key={c.url} type="button" className="chip" aria-pressed={playingChip===key} aria-label={`Play ${r.lang==='en'?'English':'Mandarin'} recording: ${c.chip}`} onClick={()=>playChip(current,r.lang,c)}>{c.chip}</button>;})}{typeof speechSynthesis!=='undefined'&&<button type="button" className="chip" aria-pressed={playingChip===`${current.id}:${r.lang}:browser`} aria-label={`Play ${r.lang==='en'?'English':'Mandarin'} recording: Browser voice`} onClick={()=>playChip(current,r.lang,null)}>Browser voice</button>}</div>)}
    {credits.length>0&&<ul className="credits" aria-label="Recording credits">{credits.map(({lang,url,human:h})=><li key={url}>{lang==='en'?'EN':'中文'} human recording by {h.speaker}, <a href={h.licenceUrl||h.sourceUrl} target="_blank" rel="noreferrer">{h.licence}</a>, <a href={h.sourceUrl} target="_blank" rel="noreferrer">{h.source}</a></li>)}</ul>}</div>}
   {running&&<p className="progress">{talking?'Line':'Phrase'} {shown}{maxPhrases>0?` of ${maxPhrases}`:''}{progress.leftMs!==null?` - ${formatClock(progress.leftMs)} left`:''}</p>}
   {listening&&<p className="listening" data-testid="listening"><span className="dot" aria-hidden="true"/>{listening==='phrase'?'Listening. Say the phrase aloud':`Listening. Say: ${commandWords(settings.commandLangs).join(', ')}`}</p>}
   {result&&<div className="check-result" data-testid="check-result" data-level={result.level}><strong>{lookup(result.id)?.[settings.reverse?'en':'zh']}</strong> <span className="badge">{result.heard?levelLabel[result.level]:'Nothing heard'}</span>{result.replayed&&<span> (after a replay)</span>}{result.heard&&<p>Heard: {result.heard}</p>}{result.diffs.length>0&&<p>Differs: {result.diffs.map(d=>`${d.text}${d.kind==='tone'?' (tone)':d.kind==='missing'?' (missing)':''}`).join(', ')}</p>}<p className="hint">A guide only: speech recognition can mishear you.</p></div>}
   {checkNote&&<p role="status" className="hint">{checkNote}</p>}
   <p className="status">{status}</p>{source&&<p className="source" data-source={source.kind}>Audio: {source.label}</p>}</section>
  {summary&&<section className="card summary" aria-label="Pronunciation summary" data-testid="check-summary"><h2>Pronunciation check</h2><p>{summary.matched} matched, {summary.close} close, {summary.missed} missed. A guide, not a grade.</p>{summary.practise.length>0&&<p>Practise again: {summary.practise.map(id=>lookup(id)?.en).join(', ')}</p>}</section>}
  <section><h2>{talk?.title??'Queue'}</h2><ol>{queue.slice(0,shownCount).map((e,i)=><li key={e.id}><button className={i===index?'selected':''} onClick={()=>choose(i)}><span>{e.speaker&&`${e.speaker}: `}{reverse?e.zh:e.en}</span>{!hideTarget&&<span>{reverse?e.en:e.zh}</span>}</button></li>)}{queue.length>shownCount&&<li><button type="button" className="show-more" onClick={()=>setShowMore(n=>n+100)}>Show more ({queue.length-shownCount} more)</button></li>}</ol></section><footer>Phrase pack v{pack.version} - <a href="https://freeappstore.online">FreeAppStore</a></footer></div>;
}
