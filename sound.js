'use strict';

class PondSound {
  constructor(onError) {
    this.onError=onError;
    this.enabled=false;
    this.voices=new Set();
    this.dropIndex=0;
    this.sloshIndex=0;
    this.lastAccent=-10;
    this.lastLanding=-10;
    this.generation=0;
  }
  async toggle() {
    const generation=++this.generation;
    this.enabled=!this.enabled;
    if(!this.enabled){this.silence();return;}
    try {
      if(!this.ctx){
        this.ctx=new (window.AudioContext || window.webkitAudioContext)();
        this.master=this.ctx.createGain();
        this.master.gain.value=.80;
        this.master.connect(this.ctx.destination);
      }
      const resume=this.ctx.resume();
      this.loading??=this.loadBank().catch(error=>{this.loading=null;throw error;});
      await Promise.all([resume,this.loading]);
      if(generation===this.generation && this.enabled && !document.hidden)this.drop(.25,.5);
    } catch {
      if(generation!==this.generation)return;
      this.enabled=false;this.silence();this.onError();
    }
  }
  async loadBank() {
    if(!window.pondFoleyBank){
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='assets/audio/water-bank.js';
        script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Water recording unavailable'));};
        document.head.append(script);
      });
    }
    const {audio,cues}=window.pondFoleyBank;
    const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0));
    this.buffer=await this.ctx.decodeAudioData(bytes.buffer);this.cues=cues;
  }
  ready() {return this.enabled && this.buffer && this.ctx.state==='running' && !document.hidden;}
  makeVoice(pan) {
    const c=this.ctx,s=c.createBufferSource(),gain=c.createGain();
    s.buffer=this.buffer;gain.gain.value=0;
    const stereo=c.createStereoPanner?.();
    if(stereo){stereo.pan.value=(pan-.5)*1.05;s.connect(stereo).connect(gain);}
    else s.connect(gain);
    gain.connect(this.master);
    const voice={s,gain,stereo};
    s.onended=()=>{this.voices.delete(voice);s.disconnect();stereo?.disconnect();gain.disconnect();};
    this.voices.add(voice);return voice;
  }
  fade(voice,seconds=.085) {
    if(!voice || voice.stopping)return;
    voice.stopping=true;
    const t=this.ctx.currentTime,g=voice.gain.gain;
    const level=g.value;
    if(g.cancelAndHoldAtTime)g.cancelAndHoldAtTime(t);
    else{g.cancelScheduledValues(t);g.setValueAtTime(level,t);}
    g.linearRampToValueAtTime(0,t+seconds);
    try{voice.s.stop(t+seconds+.015);}catch{}
  }
  one(name,volume,pan=.5,rate=1) {
    if(!this.ready())return;
    if(this.voices.size>=8){
      const oldest=[...this.voices].find(v=>v!==this.flow && !v.stopping);
      if(oldest)this.fade(oldest,.025);
      if(this.voices.size>=12)return;
    }
    const v=this.makeVoice(pan),[start,duration]=this.cues[name];
    v.s.playbackRate.value=rate;v.gain.gain.value=volume;
    v.s.start(0,start,duration);return v;
  }
  drop(volume=.54,pan=.5) {
    const variants=[0,2,1,3];
    this.one('tap'+variants[this.dropIndex++%variants.length],volume,pan,.97+.055*Math.random());
  }
  landing(pan) {
    if(!this.ready()||this.ctx.currentTime-this.lastLanding<.24)return;
    this.lastLanding=this.ctx.currentTime;this.drop(.19,pan);
  }
  movement(energy,pan,pen=false) {
    if(!this.ready())return;
    const t=this.ctx.currentTime,power=Math.max(0,Math.min(1.35,energy));
    if(!this.flow){
      const v=this.makeVoice(pan),[start,len]=this.cues.current;
      this.flow=v;v.s.loop=true;v.s.loopStart=start;v.s.loopEnd=start+len;
      v.s.start(0,start+Math.random()*(len-.3));
    }
    const v=this.flow,g=v.gain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime((pen?.10:.21)+power*(pen?.12:.38),t,.045);
    g.setTargetAtTime(0,t+.085,.11);
    v.stereo?.pan.setTargetAtTime((pan-.5)*1.05,t,.065);
    v.s.playbackRate.setTargetAtTime(.90+Math.min(.18,power*.13),t,.12);
    if(!pen && power>.82 && (this.previousEnergy??0)<.82 && t-this.lastAccent>.48){
      this.one('slosh'+(this.sloshIndex++%2),.23+power*.22,pan);
      this.lastAccent=t;
    }
    this.previousEnergy=power;
    clearTimeout(this.flowTimer);this.flowTimer=setTimeout(()=>this.release(),320);
  }
  release() {
    clearTimeout(this.flowTimer);this.previousEnergy=0;
    if(this.flow){this.fade(this.flow,.16);this.flow=null;}
  }
  turn(outward) {
    if(this.turnVoice)this.fade(this.turnVoice,.13);
    this.turnVoice=this.one(outward?'outward':'inward',outward?.57:.49);
  }
  silence() {
    this.release();
    for(const v of this.voices)this.fade(v,.035);
    this.turnVoice=null;
  }
}
