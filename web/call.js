'use strict';
// The second worklet input is a reference, never mixed into the recorded signal.
const HandsFree=(()=>{
 const simple=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function repeated(a,b){
  a=simple(a);b=simple(b);
  if(a.length<3||b.length<3)return false;
  if(b.includes(a))return true;
  let count=0;
  for(let i=1;i<a.length;i++)if(b.includes(a.slice(i-1,i+1)))count++;
  return count/Math.max(1,a.length-1)>.76
 }
 function reduced(src,stride){
  const data=new Float32Array(Math.floor(src.length/stride));
  for(let i=0;i<data.length;i++){
   let s=0;
   for(let k=0;k<stride;k++)s+=src[i*stride+k];
   data[i]=s/stride
  }
  return data
 }
 class Detector{
  constructor(rate){
   this.rate=rate;this.stride=rate>=64000?16:rate>=28000?8:4;
   this.history=new Float32Array(Math.ceil(.59*rate/this.stride));
   this.raw=new Float32Array(this.history.length*this.stride);
   this.noise=.002;this.quiet=this.voiced=this.streak=this.hold=0;
   this.frames=[];this.preroll=[]
  }
  subtract(data,second=false){
   // Match at low resolution, then fit the delay and amplitude in original
   // samples. A reflected signal may be quieter or have inverted polarity.
   const x=reduced(data,this.stride),h=this.history;
   let power=0;
   for(const v of x)power+=v*v;
   if(power<.0001)return data;
   let best=0,match=0;
   for(let j=h.length-x.length;j>=0;j--){
    let dot=0,norm=0;
    for(let i=0;i<x.length;i++){dot+=x[i]*h[i+j];norm+=h[i+j]*h[i+j]}
    if(norm>.00001&&dot*dot>best*norm){best=dot*dot/norm;match=j}
   }
   if(best<power*(second?.32:.15))return data;
   const y=this.raw,at=match*this.stride;
   let sum=0,score=0,offset=0,scale=0;
   for(const sample of data)sum+=sample*sample;
   for(let k=Math.max(0,at-this.stride);k<=Math.min(at+this.stride,y.length-data.length);k++){
    let dot=0,norm=0;
    for(let i=0;i<data.length;i++){const v=y[k+i];dot+=v*data[i];norm+=v*v}
    if(norm>.0001&&dot*dot>score*norm){
     offset=k;scale=dot/norm;score=dot*scale
    }
   }
   if(score<sum*(second?.38:.18)||Math.abs(scale)>2.5)return data;
   const clean=new Float32Array(data.length);
   if(score>sum*.965)return clean;
   // Retain the independent voice during double talk instead of blanking
   // the entire frame when playback is louder than the person speaking.
   for(let i=0;i<clean.length;i++)clean[i]=data[i]-scale*y[offset+i];
   return second?clean:this.subtract(clean,true)
  }
  filter(data,ref){
   const y=reduced(ref,this.stride),h=this.history,r=this.raw;
   h.copyWithin(0,y.length);h.set(y,h.length-y.length);
   r.copyWithin(0,ref.length);r.set(ref,r.length-ref.length);
   let level=0;
   for(const v of y)level+=v*v;
   if(level>y.length*.000001)this.hold=590;
   if(!this.hold)return data;
   return this.subtract(data)
  }
  push(data,ref){
   const step=1000*data.length/this.rate;
   this.hold=Math.max(0,this.hold-step);
   const input=data;
   data=this.filter(input,ref);
   let power=0,crossing=0;
   for(let i=0;i<data.length;i++){
    power+=data[i]*data[i];
    if(i&&data[i]*data[i-1]<0)crossing++
   }
   const rms=Math.sqrt(power/data.length);
   let original=0;
   if(input!==data)for(const v of input)original+=v*v;
   const echo=original>0&&power<original*.085;
   const threshold=Math.max(this.hold>0?.016:.008,this.noise*3.2);
   const speech=!echo&&rms>threshold&&crossing/data.length<.36;
   if(!speech&&!this.frames.length&&!this.hold)this.noise=.967*this.noise+.033*Math.min(.012,rms);
   if(!this.frames.length){
    this.preroll.push(echo?new Float32Array(data.length):data);
    while(this.preroll.length*step>260)this.preroll.shift();
    this.streak=speech?this.streak+step:Math.max(0,this.streak-2*step);
    if(this.streak<(this.hold?115:86))return null;
    this.voiced=this.streak;this.streak=this.quiet=0;
    this.frames=this.hold?this.preroll.slice(-Math.ceil(160/step)):this.preroll;
    this.preroll=[];
    return {start:true}
   }
   this.frames.push(echo?new Float32Array(data.length):data);
   if(speech){this.voiced+=step;this.quiet=0}else this.quiet+=step;
   if(this.quiet<(this.voiced>600?395:470)&&this.frames.length*step<24800)return null;
   const frames=this.voiced>=155?this.frames.slice(0,Math.max(1,this.frames.length-Math.max(0,Math.floor((this.quiet-140)/step)))):[];
   this.frames=[];this.quiet=this.voiced=0;
   return {frames}
  }
 }
 let live=null,api,lastVoice='',lastEnd=0;
 function paint(session,text,phase){
  if(live!==session)return;
  $('#callBar').dataset.phase=phase;$('#callLabel').textContent=text
 }
 function release(s){
  s.unlock?.();s.unlock=null;
  s.stream?.getTracks().forEach(track=>track.stop());
  if(s.node){
   s.node.port.onmessage=null;
   s.input?.disconnect();s.node.disconnect();
   try{s.reference.disconnect(s.node)}catch{}
  }
  s.ctrl?.abort();s.gate=null
 }
 async function acquire(s){
  if(!navigator.locks)return true;
  // Keep only one hands-free loop per browser profile, including pop-outs.
  return new Promise((done,fail)=>{
   navigator.locks.request('nighttalk-hands-free',{ifAvailable:true},lock=>{
    if(!lock||live!==s){done(false);return}
    return new Promise(unlock=>{s.unlock=unlock;done(true)})
   }).catch(fail)
  })
 }
 function end(message='',keepReply=false){
  const s=live;if(!s)return;
  live=null;
  api.attend(s,false);
  release(s);
  $('#callBar').hidden=true;$('#call').setAttribute('aria-pressed','false');
  $('#call').title='开始连续通话 · 自动发送 F8';$('#callToggle').textContent='开始连续通话';
  Sound.call(false);
  if(s.started&&!keepReply)api.interrupt();
  if(message)say(message)
 }
 async function utterance(s,frames){
  if(!frames.length){paint(s,'正在听','listen');return}
  const ctrl=s.ctrl=new AbortController();
  paint(s,'识别中 · 可继续说','asr');
  try{
   const res=await post('listen',{id:crypto.randomUUID(),pcm:api.pcm(frames,s.ctx.sampleRate)},ctrl.signal);
   if(!res.ok)throw Error();
   const text=(await res.json()).text?.trim();
   if(live!==s||s.ctrl!==ctrl)return;
   if(!text||s.overlap&&repeated(text,lastVoice)){paint(s,'正在听','listen');return}
   if($('#draft').value.trim()){say('草稿已保留，本句没有自动发送。');return}
   if(active||stage!=='ready'){say('模型尚未就绪，本句没有发送。');return}
   paint(s,'正在回复 · 说话即可打断','wait');
   await submit(text)
  }catch(err){
   if(live===s&&!ctrl.signal.aborted)say('没听清，请再说一次。')
  }finally{
   if(live===s&&s.ctrl===ctrl){
    s.ctrl=null;
    if(!api.busy()&&!s.talking)paint(s,'正在听','listen')
   }
  }
 }
 function frame(s,{mic,reference}){
  if(live!==s)return;
  const event=s.gate.push(mic,reference);
  if(!event)return;
  if(event.start){
   s.overlap=s.output||performance.now()-lastEnd<620;
   s.ctrl?.abort();s.ctrl=null;s.talking=true;
   api.interrupt();
   api.attend(s,true);
   paint(s,'正在听你说…','speaking')
  }else{
   s.talking=false;
   api.attend(s,false);
   utterance(s,event.frames)
  }
 }
 async function toggle(){
  if(live){end();return}
  if(!alive||stage!=='ready')return say('请等对话模型就绪后再开始通话。');
  if($('#draft').value.trim())return say('请先发送或清空草稿，再开始连续通话。');
  if(!api.enabled())return say('请开启日语自动朗读和声音，再开始连续通话。');
  if($('#drawer').open)$('#drawer').close();
  const s=live={};
  $('#callBar').hidden=false;$('#call').setAttribute('aria-pressed','true');
  $('#call').title='结束连续通话 F8';$('#callToggle').textContent='结束连续通话';
  paint(s,'正在请求麦克风权限…','wait');
  try{
   s.ctx=api.audio();
   const available=await acquire(s);
   if(live!==s){release(s);return}
   if(!available){end('另一个窗口正在通话。请先在那里挂断。');return}
   lastVoice='';lastEnd=0;
   s.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}});
   if(live!==s){release(s);return}
   const track=s.stream.getAudioTracks()[0];
   track.addEventListener('ended',()=>{if(live===s)end('麦克风已断开。')});
   await api.load();
   if(live!==s){release(s);return}
   if(s.ctx.state!=='running')await s.ctx.resume();
   if(live!==s){release(s);return}
   api.interrupt();Sound.call(true);s.started=true;
   api.warmMic();
   s.gate=new Detector(s.ctx.sampleRate);
   s.node=new AudioWorkletNode(s.ctx,'night-recorder',{numberOfInputs:2,processorOptions:{call:true}});
   s.input=s.ctx.createMediaStreamSource(s.stream);
   s.reference=api.bus();s.reference.connect(s.node,0,1);
   s.input.connect(s.node,0,0);
   s.node.port.onmessage=e=>frame(s,e.data);
   s.node.onprocessorerror=()=>{if(live===s)end('采音中断，请重新开启通话。')};
   s.node.connect(s.ctx.destination);
   paint(s,'正在听 · 停顿后自动发送','listen')
  }catch{if(live===s)end('连续通话未开启，请检查麦克风权限。');else release(s)}
 }
 function output(on,text){
  if(!live)return;
  if(on)lastVoice=text;else if(live.output)lastEnd=performance.now();
  live.output=on;
  if(!live.talking)paint(live,on?'她在说话 · 直接开口可打断':'正在听',on?'answer':'listen')
 }
 function setup(hooks){
  api=hooks;
  $('#call').onclick=toggle;$('#callToggle').onclick=toggle;$('#hangup').onclick=()=>end();
  addEventListener('keydown',e=>{
   if(e.isComposing||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
   if(e.key==='F8'){e.preventDefault();toggle()}
   else if(live&&e.key==='Escape'){e.preventDefault();end()}
  });
  addEventListener('pagehide',()=>end());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)end()});
  $('#exit').addEventListener('click',()=>end());
  for(const el of all('[name=model],#language,#speak,#still,#flow'))el.addEventListener('change',()=>end())
 }
 return {Detector,repeated,setup,toggle,end,output,on:()=>!!live}
})();
if(typeof module!=='undefined')module.exports=HandsFree;
