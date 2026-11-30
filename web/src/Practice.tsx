import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { loadTakes, warmTakes, type ClipSource } from './audio/clips'; import { loadPack } from './data/packLoader'; import { difficulties, filterEntries, topics, types } from './ui/filters'; import { Player } from './audio/player';
import { listenForCommand } from './speech/listener'; import { commandWords, type Command } from './speech/commands'; import { isRecognitionSupported } from './speech/recognizer';
import { buildOrder, formatClock, stopMessages, stopReason, type Settings } from './session';
const pack = loadPack();
const TICK_MS = 250;
/** Where the learner is in the queue. App owns it, so it survives a visit to Profile. */
export type Position = { topic: string; difficulty: string; type: string; index: number };

export default function Practice({settings,position,setPosition}:{settings:Settings;position:Position;setPosition:Dispatch<SetStateAction<Position>>}) {
 const {topic,difficulty,type,index}=position;
 const setTopic=(v:string)=>setPosition(p=>({...p,topic:v})), setDifficulty=(v:string)=>setPosition(p=>({...p,difficulty:v})), setType=(v:string)=>setPosition(p=>({...p,type:v})), setIndex=(v:number)=>setPosition(p=>({...p,index:v}));
 const [targetSpoken,setTargetSpoken]=useState(false);
 const [status,setStatus]=useState('Ready'), [running,setRunning]=useState(false), [paused,setPaused]=useState(false), [source,setSource]=useState<ClipSource|null>(null);
 const [listening,setListening]=useState(false);
 const [progress,setProgress]=useState({completed:0,leftMs:null as number|null});
 const player=useRef(new Player()).current; const queue=filterEntries(pack.entries,topic,difficulty,type); const current=queue[index];
 const { reverse, maxPhrases, showPinyin, hideTarget } = settings;
 // Everything the player's event handlers read lives in refs, so they never see a stale render.
 const live=useRef(settings); live.current=settings; const items=useRef(queue); items.current=queue;
 const active=useRef(false), pausedRef=useRef(false);
 // The running session: play order (queue indices), position in it, phrases finished, time left.
 // Hands-free: the running command listener, whether the session is waiting for a command, and the latest handlers.
 const listener=useRef<{cancel:()=>void}|null>(null), awaiting=useRef(false), advance=useRef(()=>{}), latest=useRef({command:(_c:Command)=>{},timeout:()=>{},failed:()=>{}});
 const session=useRef({order:[] as number[],cursor:0,completed:0,plays:0,leftMs:null as number|null,expired:false});

 useEffect(()=>{ let on=true; void loadTakes().then(t=>{if(on){player.takes=t;void warmTakes(t);}}); return ()=>{on=false;}; },[player]);

 useEffect(()=>{
  const ended=()=>{
   const s=session.current;
   // Repeat the phrase before moving on, unless the session is stopping or the time is up.
   if(active.current&&!s.expired&&s.plays+1<live.current.repeatCount){ s.plays++; run(s.order[s.cursor]); return; }
   s.completed++; s.plays=0;
   const atEnd=s.cursor+1>=s.order.length;
   const reason=stopReason({completed:s.completed,maxPhrases:live.current.maxPhrases,expired:s.expired,atEnd,loop:live.current.loop});
   if(!active.current||reason){ finish(reason?stopMessages[reason]:'Stopped'); return; }
   if(atEnd){ s.order=buildOrder(items.current.length,0,live.current.shuffle); s.cursor=0; } else s.cursor++;
   setProgress(p=>({...p,completed:s.completed}));
   go(s.order[s.cursor]);
  };
  advance.current=ended;
  const practiced=()=>{ if(active.current)beginListening(); };
  const error=(e:Event)=>{stopListening(); awaiting.current=false; active.current=false; setRunning(false); setPaused(false); setStatus((e as CustomEvent<string>).detail);};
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

 function run(i:number){
  const e=items.current[i]; if(!e)return; const s=live.current; setTargetSpoken(false); stopListening(); awaiting.current=false;
  void player.playSequence(e,{reverse:s.reverse,rate:s.playbackRate,thinkingPauseMs:s.thinkingSec*1000,practicePauseMs:s.practiceSec*1000,
   // No wait after the phrase that ends the session.
   delayMs:()=>session.current.expired||(s.maxPhrases>0&&session.current.completed+1>=s.maxPhrases)?0:live.current.delaySec*1000,
   // Wait for a spoken command after the last repeat, unless this phrase ends the session. Not while audio plays: listening starts only after the practice pause.
   awaitCommand:()=>live.current.handsFree&&isRecognitionSupported()&&session.current.plays+1>=live.current.repeatCount&&!session.current.expired&&!(live.current.maxPhrases>0&&session.current.completed+1>=live.current.maxPhrases),
   onState:(state)=>{setStatus(state);if(state==='Practice aloud')setTargetSpoken(true);},onSource:setSource});
 }
 function go(i:number){ session.current.plays=0; setIndex(i); run(i); }
 function stopListening(){ listener.current?.cancel(); listener.current=null; setListening(false); }
 function beginListening(){
  stopListening(); awaiting.current=true; setListening(true);
  const s=live.current;
  listener.current=listenForCommand({langs:s.commandLangs,timeoutMs:s.commandTimeoutSec*1000,onCommand:c=>latest.current.command(c),onTimeout:()=>latest.current.timeout(),onError:()=>latest.current.failed()});
 }
 function finish(message:string){ stopListening(); awaiting.current=false; active.current=false; pausedRef.current=false; setRunning(false); setPaused(false); setStatus(message); }
 function stop(){ player.stop(); finish('Stopped'); }
 function pause(){ stopListening(); player.pause(); pausedRef.current=true; setPaused(true); }
 function resume(){ player.resume(); if(awaiting.current&&active.current)beginListening(); pausedRef.current=false; setPaused(false); }
 function change(fn:()=>void){ stop(); setIndex(0); fn(); }
 function start(){
  if(!current)return;
  const minutes=live.current.sessionMinutes;
  session.current={order:buildOrder(items.current.length,index,live.current.shuffle),cursor:0,completed:0,plays:0,leftMs:minutes>0?minutes*60000:null,expired:false};
  setProgress({completed:0,leftMs:session.current.leftMs});
  active.current=true; pausedRef.current=false; setRunning(true); setPaused(false); run(index);
 }
 // Jump within the running session by `delta` places in play order (0 replays the phrase).
 function move(delta:number){
  player.skip(); pausedRef.current=false; setPaused(false);
  if(!active.current){ setIndex(Math.max(0,Math.min(queue.length-1,index+delta))); return; }
  const s=session.current; let c=s.cursor+delta;
  if(c>=s.order.length){ if(live.current.loop){ s.order=buildOrder(items.current.length,0,live.current.shuffle); c=0; } else c=s.order.length-1; }
  s.cursor=Math.max(0,c); go(s.order[s.cursor]);
 }
 function choose(i:number){
  player.skip(); pausedRef.current=false; setPaused(false);
  if(active.current){ session.current.order=buildOrder(items.current.length,i,live.current.shuffle); session.current.cursor=0; go(i); } else setIndex(i);
 }
 latest.current={
  command:(c)=>{ stopListening(); awaiting.current=false; if(c==='next')advance.current(); else if(c==='repeat')move(0); else if(c==='back')move(-1); else stop(); },
  timeout:()=>{ stopListening(); awaiting.current=false; if(live.current.onNoCommand==='stop'){ player.stop(); finish('No command heard: stopped'); } else advance.current(); },
  failed:()=>{ player.stop(); finish('Microphone unavailable: hands-free stopped'); },
 };
 const shown=progress.completed+1;
 // Hidden only while a phrase is playing and its target has not been spoken yet.
 const veiled=hideTarget&&running&&!targetSpoken;
 return <div className="practice"><header><p className="eyebrow">OFFLINE PHRASE PRACTICE</p><h1>Sayback</h1><p>Listen, think, and say it back.</p></header><div className="notice" role="note">RECORDED AUDIO - pronunciation has not yet been reviewed.</div>
  <section aria-label="Filters"><div className="row"><label>Difficulty <select value={difficulty} onChange={e=>change(()=>setDifficulty(e.target.value))}>{difficulties.map(d=><option key={d} value={d}>{d==='all'?'All':d}</option>)}</select></label><label>Type <select value={type} onChange={e=>change(()=>setType(e.target.value))}>{types.map(t=><option key={t} value={t}>{t==='all'?'All':t}</option>)}</select></label></div><div className="chips" aria-label="Topic">{topics.map(t=><button key={t} aria-pressed={topic===t} onClick={()=>change(()=>setTopic(t))}>{t}</button>)}</div></section>
  <section className="card" aria-live="polite"><div className="row"><strong>NOW PLAYING</strong><span>{queue.length ? index+1 : 0} / {queue.length}</span></div>{current ? <>{(!reverse||!veiled)&&<p className="english">{current.en}</p>}{(reverse||!veiled)&&<><p className="chinese">{current.zh}</p>{showPinyin&&<p>{current.pinyin}</p>}</>}{veiled&&<p>Target hidden until it has been spoken.</p>}</> : <p>No entries match these filters.</p>}
   {running&&<p className="progress">Phrase {shown}{maxPhrases>0?` of ${maxPhrases}`:''}{progress.leftMs!==null?` - ${formatClock(progress.leftMs)} left`:''}</p>}
   {listening&&<p className="listening" data-testid="listening"><span className="dot" aria-hidden="true"/>Listening. Say: {commandWords(settings.commandLangs).join(', ')}</p>}
   <p className="status">{status}</p>{source&&<p className="source" data-source={source}>Audio: {source==='community'?'platform recording':'bundled recording'}</p>}</section>
  <section aria-label="Playback"><div className="controls"><button onClick={()=>move(-1)} disabled={!current} aria-label="Previous">Previous</button>{!running?<button className="primary" onClick={start} disabled={!current}>Play</button>:<button className="primary" onClick={paused?resume:pause}>{paused?'Resume':'Pause'}</button>}<button onClick={()=>{if(active.current)move(0);else start();}} disabled={!current}>Replay</button><button onClick={()=>move(1)} disabled={!current} aria-label="Next">Next</button><button onClick={stop}>Stop</button></div>
  </section>
  <section><h2>Queue</h2><ol>{queue.map((e,i)=><li key={e.id}><button className={i===index?'selected':''} onClick={()=>choose(i)}><span>{reverse?e.zh:e.en}</span>{!hideTarget&&<span>{reverse?e.en:e.zh}</span>}</button></li>)}</ol></section><footer>Phrase pack v{pack.version} - <a href="https://freeappstore.online">FreeAppStore</a></footer></div>;
}
