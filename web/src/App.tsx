import { useEffect, useRef, useState } from 'react';
import { loadTakes, warmTakes, type ClipSource } from './audio/clips'; import { loadPack } from './data/packLoader'; import { filterEntries } from './ui/filters'; import { Player } from './audio/player';
import { buildOrder, defaultSettings, formatClock, stopMessages, stopReason, type Settings } from './session';
const pack = loadPack();
const TICK_MS = 250;

export default function App() {
 const [topic,setTopic]=useState('all'), [difficulty,setDifficulty]=useState('all'), [type,setType]=useState('all'), [index,setIndex]=useState(0), [status,setStatus]=useState('Ready'), [running,setRunning]=useState(false), [paused,setPaused]=useState(false), [source,setSource]=useState<ClipSource|null>(null);
 const [settings,setSettings]=useState<Settings>(defaultSettings);
 const [progress,setProgress]=useState({completed:0,leftMs:null as number|null});
 const player=useRef(new Player()).current; const queue=filterEntries(pack.entries,topic,difficulty,type); const current=queue[index];
 const { reverse, thinkingSec, practiceSec, delaySec, sessionMinutes, maxPhrases, loop, shuffle } = settings;
 const set=<K extends keyof Settings>(key:K,value:Settings[K])=>setSettings(s=>({...s,[key]:value}));
 // Everything the player's event handlers read lives in refs, so they never see a stale render.
 const live=useRef(settings); live.current=settings; const items=useRef(queue); items.current=queue;
 const active=useRef(false), pausedRef=useRef(false);
 // The running session: play order (queue indices), position in it, phrases finished, time left.
 const session=useRef({order:[] as number[],cursor:0,completed:0,leftMs:null as number|null,expired:false});

 useEffect(()=>{ let on=true; void loadTakes().then(t=>{if(on){player.takes=t;void warmTakes(t);}}); return ()=>{on=false;}; },[player]);

 useEffect(()=>{
  const ended=()=>{
   const s=session.current; s.completed++;
   const atEnd=s.cursor+1>=s.order.length;
   const reason=stopReason({completed:s.completed,maxPhrases:live.current.maxPhrases,expired:s.expired,atEnd,loop:live.current.loop});
   if(!active.current||reason){ finish(reason?stopMessages[reason]:'Stopped'); return; }
   if(atEnd){ s.order=buildOrder(items.current.length,0,live.current.shuffle); s.cursor=0; } else s.cursor++;
   setProgress(p=>({...p,completed:s.completed}));
   go(s.order[s.cursor]);
  };
  const error=(e:Event)=>{active.current=false; setRunning(false); setPaused(false); setStatus((e as CustomEvent<string>).detail);};
  player.addEventListener('ended',ended); player.addEventListener('error',error);
  return ()=>{ player.removeEventListener('ended',ended); player.removeEventListener('error',error); player.stop(); };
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
  const e=items.current[i]; if(!e)return; const s=live.current;
  void player.playSequence(e,{reverse:s.reverse,thinkingPauseMs:s.thinkingSec*1000,practicePauseMs:s.practiceSec*1000,
   // No wait after the phrase that ends the session.
   delayMs:()=>session.current.expired||(s.maxPhrases>0&&session.current.completed+1>=s.maxPhrases)?0:live.current.delaySec*1000,
   onState:setStatus,onSource:setSource});
 }
 function go(i:number){ setIndex(i); run(i); }
 function finish(message:string){ active.current=false; pausedRef.current=false; setRunning(false); setPaused(false); setStatus(message); }
 function stop(){ player.stop(); finish('Stopped'); }
 function pause(){ player.pause(); pausedRef.current=true; setPaused(true); }
 function resume(){ player.resume(); pausedRef.current=false; setPaused(false); }
 function change(fn:()=>void){ stop(); setIndex(0); fn(); }
 function start(){
  if(!current)return;
  const minutes=live.current.sessionMinutes;
  session.current={order:buildOrder(items.current.length,index,live.current.shuffle),cursor:0,completed:0,leftMs:minutes>0?minutes*60000:null,expired:false};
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
 const shown=progress.completed+1;
 return <main><header><p className="eyebrow">OFFLINE PHRASE PRACTICE</p><h1>Sayback</h1><p>Listen, think, and say it back.</p></header><div className="notice" role="note">RECORDED AUDIO - pronunciation has not yet been reviewed.</div>
  <section aria-label="Filters"><div className="row"><button onClick={()=>change(()=>set('reverse',!reverse))} aria-label="Reverse languages">{reverse?'Mandarin to English':'English to Mandarin'}</button><label>Difficulty <select value={difficulty} onChange={e=>change(()=>setDifficulty(e.target.value))}><option value="all">All</option><option>beginner</option><option>intermediate</option></select></label><label>Type <select value={type} onChange={e=>change(()=>setType(e.target.value))}><option value="all">All</option><option>phrase</option><option>word</option></select></label></div><div className="chips" aria-label="Topic">{['all','greetings','travel','food','numbers','emergency'].map(t=><button key={t} aria-pressed={topic===t} onClick={()=>change(()=>setTopic(t))}>{t}</button>)}</div></section>
  <section className="card" aria-live="polite"><div className="row"><strong>NOW PLAYING</strong><span>{queue.length ? index+1 : 0} / {queue.length}</span></div>{current ? <><p className="english">{current.en}</p><p className="chinese">{current.zh}</p><p>{current.pinyin}</p></> : <p>No entries match these filters.</p>}
   {running&&<p className="progress">Phrase {shown}{maxPhrases>0?` of ${maxPhrases}`:''}{progress.leftMs!==null?` - ${formatClock(progress.leftMs)} left`:''}</p>}
   <p className="status">{status}</p>{source&&<p className="source" data-source={source}>Audio: {source==='community'?'platform recording':'bundled recording'}</p>}</section>
  <section aria-label="Playback"><div className="controls"><button onClick={()=>move(-1)} disabled={!current} aria-label="Previous">Previous</button>{!running?<button className="primary" onClick={start} disabled={!current}>Play</button>:<button className="primary" onClick={paused?resume:pause}>{paused?'Resume':'Pause'}</button>}<button onClick={()=>{if(active.current)move(0);else start();}} disabled={!current}>Replay</button><button onClick={()=>move(1)} disabled={!current} aria-label="Next">Next</button><button onClick={stop}>Stop</button></div>
   <label className="slider">Thinking pause: {thinkingSec}s<input type="range" min="0" max="5" value={thinkingSec} onChange={e=>set('thinkingSec',Number(e.target.value))}/></label>
   <label className="slider">Practice pause: {practiceSec}s<input type="range" min="0" max="10" value={practiceSec} onChange={e=>set('practiceSec',Number(e.target.value))}/></label>
   <label className="slider">Delay between phrases: {delaySec}s<input type="range" min="0" max="10" value={delaySec} onChange={e=>set('delaySec',Number(e.target.value))}/></label>
   <div className="row session"><label>Session timer (minutes, 0 = off) <input type="number" min="0" max="120" step="0.5" value={sessionMinutes} onChange={e=>set('sessionMinutes',Math.max(0,Number(e.target.value)))}/></label><label>Maximum phrases (0 = no limit) <input type="number" min="0" max="999" step="1" value={maxPhrases} onChange={e=>set('maxPhrases',Math.max(0,Math.floor(Number(e.target.value))))}/></label></div>
   <div className="row session"><label><input type="checkbox" checked={loop} onChange={e=>set('loop',e.target.checked)}/> Loop the queue</label><label><input type="checkbox" checked={shuffle} onChange={e=>set('shuffle',e.target.checked)}/> Shuffle</label></div></section>
  <section><h2>Queue</h2><ol>{queue.map((e,i)=><li key={e.id}><button className={i===index?'selected':''} onClick={()=>choose(i)}><span>{reverse?e.zh:e.en}</span><span>{reverse?e.en:e.zh}</span></button></li>)}</ol></section><footer>Phrase pack v{pack.version} - <a href="https://freeappstore.online">FreeAppStore</a></footer></main>;
}
