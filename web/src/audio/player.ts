import type { Entry } from '../data/packLoader'; import { bundledUrl, resolveClip, type ClipSource, type Takes } from './clips';
export type Options = { reverse: boolean; thinkingPauseMs: number; practicePauseMs: number; onState?: (state: string) => void; onSource?: (source: ClipSource) => void };
export class Player extends EventTarget {
 takes: Takes = new Map(); private generation=0; private timer: ReturnType<typeof setTimeout> | undefined; private remaining=0; private started=0; private wake?:()=>void; private paused=false; private gate?:()=>void; private audio?:HTMLAudioElement; private waiting=false;
 private emit(name:string) { this.dispatchEvent(new Event(name)); }
 private async ready(){if(this.paused) await new Promise<void>(r=>{this.gate=r;});}
 private startTimer(){this.started=Date.now();this.timer=setTimeout(()=>{this.timer=undefined;this.waiting=false;this.wake?.();this.wake=undefined;},this.remaining);}
 private async wait(ms:number,token:number){this.remaining=ms; await this.ready(); if(token!==this.generation)return; await new Promise<void>(resolve=>{this.wake=resolve;this.waiting=true;this.startTimer();});}
 private async play(entry:Entry,lang:'en'|'zh',token:number,onSource?:(source:ClipSource)=>void){
  await this.ready(); if(token!==this.generation)return;
  const clip=resolveClip(entry.id,lang,this.takes);
  onSource?.(clip.source);
  try { await this.playUrl(clip.url,entry,lang); }
  catch(e) {
   if(clip.source!=='community'||token!==this.generation)throw e;
   // The platform file is not reachable (offline and never cached): play the bundled recording.
   onSource?.('bundled');
   await this.playUrl(bundledUrl(entry.id,lang),entry,lang);
  }
 }
 private async playUrl(url:string,entry:Entry,lang:'en'|'zh'){await new Promise<void>((resolve,reject)=>{const audio=new Audio();if(url.startsWith('http'))audio.crossOrigin='anonymous';audio.src=url;this.audio=audio;this.wake=resolve;audio.onended=()=>resolve();audio.onerror=()=>reject(new Error(`Recording unavailable: ${entry.id} (${lang})`));void audio.play().catch(reject);});this.audio=undefined;this.wake=undefined;}
 async playSequence(entry:Entry,o:Options){const token=++this.generation;this.paused=false;this.emit('playing');try{o.onState?.('Speaking source');await this.play(entry,o.reverse?'zh':'en',token,o.onSource);if(token!==this.generation)return;o.onState?.('Think');await this.wait(o.thinkingPauseMs,token);if(token!==this.generation)return;o.onState?.('Speaking target');await this.play(entry,o.reverse?'en':'zh',token,o.onSource);if(token!==this.generation)return;o.onState?.('Practice aloud');await this.wait(o.practicePauseMs,token);if(token===this.generation)this.emit('ended');}catch(e){if(token===this.generation)this.dispatchEvent(new CustomEvent('error',{detail:e instanceof Error?e.message:String(e)}));}}
 pause(){if(this.paused)return;this.paused=true;if(this.timer){clearTimeout(this.timer);this.timer=undefined;this.remaining=Math.max(0,this.remaining-(Date.now()-this.started));}this.audio?.pause();this.emit('paused');}
 resume(){if(!this.paused)return;this.paused=false;if(this.audio)void this.audio.play().catch(e=>this.dispatchEvent(new CustomEvent('error',{detail:String(e)})));if(this.waiting)this.startTimer();this.gate?.();this.gate=undefined;this.emit('playing');}
 stop(){this.generation++;this.paused=false;if(this.timer)clearTimeout(this.timer);this.timer=undefined;this.waiting=false;this.audio?.pause();this.audio=undefined;this.wake?.();this.wake=undefined;this.gate?.();this.gate=undefined;}
 skip(){this.stop();}
}
