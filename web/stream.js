'use strict';
// A single audio clock for queued PCM, portrait animation and the closing gesture.
const VoiceStream=(()=>{
 async function read(response,accept){
  const reader=response.body.getReader(),dec=new TextDecoder();
  let rest='',seq=0,last=false,done=false;
  try{
   for(;;){
    const {done:end,value}=await reader.read();
    if(end)break;
    rest+=dec.decode(value,{stream:true});
    if(rest.length>1000000)throw Error('oversize voice packet');
    const lines=rest.split('\n');rest=lines.pop();
    for(const line of lines){
     if(!line.trim())continue;
     const msg=JSON.parse(line);
     if(done||msg.error)throw Error('voice interrupted');
     if(msg.done){
      if(!last||msg.blocks!==seq)throw Error('incomplete voice');
      done=true;continue
     }
     if(last||msg.seq!==seq++||seq>36||!msg.pcm)throw Error('wrong voice sequence');
     const bytes=atob(msg.pcm);
     if(bytes.length%2||bytes.length>256000)throw Error('invalid PCM');
     const pcm=new Float32Array(bytes.length/2);
     for(let i=0;i<pcm.length;i++){
      const s=bytes.charCodeAt(i*2)|(bytes.charCodeAt(i*2+1)<<8);
      pcm[i]=(s<<16>>16)/32768
     }
     last=msg.last===true;
     accept(pcm,last,msg.elapsed,{estimate:msg.estimate,ratio:msg.ratio,ahead:msg.ahead,next:msg.next,device:msg.device})
    }
   }
   if(!done||rest.trim())throw Error('short voice stream')
  }finally{reader.releaseLock()}
 }
 function ready(mode,durations,times,final,stats){
  if(final)return true;
  if(mode==='steady'||mode==='call'){
   if(durations.length<2)return false;
   const buffer=durations.reduce((sum,d)=>sum+d,0);
   const costs=durations.slice(1).map((d,i)=>(times[i+1]-times[i])/Math.max(d,.01));
   const average=(times.at(-1)-times[0])/Math.max(.01,buffer-durations[0]);
   const rate=Math.max(average,...costs.slice(-3));
   // Don't start near the underrun point just because one packet was fast.
   const initialRate=times[0]/Math.max(.01,durations[0]);
   const averageWithStart=times.at(-1)/buffer;
   // An expensive prompt can be followed by one deceptively fast packet.
   // Require evidence that the producer has caught up before committing.
   if(initialRate>1.5&&(durations.length<3||averageWithStart>1))return false;
   if(rate>1.05||averageWithStart>1.12)return false;
   const long=initialRate>1.2||rate>.72||averageWithStart>.92;
   const reserve=mode==='call'?2.15:1.58;
   return buffer>=reserve+(long?1.04:0)
  }
  if(stats?.ratio>0){
   const n=durations.length,buffer=durations.reduce((s,v)=>s+v,0);
   const lastCost=n>1?(times[n-1]-times[n-2])/durations[n-1]:0;
   if(n===1){
    // The first tokens run alone. Budget for contention with the vocoder
    // and animated portrait before choosing a one-packet start.
    if(stats.next>0){
     const lead=mode==='fast'?.105:.21;
     return buffer>.27&&stats.next<Math.min(mode==='fast'?.30:.24,(buffer+lead-.06)/2.1)
    }
    return durations[0]>.29 && stats.ratio<(mode==='fast'?1.52:1.25)
   }
   const recent=(times[n-1]-times[0])/Math.max(.01,buffer-durations[0]);
   const cost=Math.max(.4,recent,.6*recent+.4*lastCost);
   const length=Math.max(stats.estimate||4,buffer+.45);
   if(cost>=1.4&&buffer<length*.8)return false;
   const need=Math.max(0,(cost-1)/cost*length);
   return buffer>=need+(mode==='fast'?.72:cost<.79?.84:1.15)
  }
  if(mode==='fast')return true;
  // The first packet includes prompt and decoder startup. Estimate sustained
  // throughput from later packets and retain a little headroom on a loaded CPU.
  if(times.length===1)return times[0]<Math.max(1.22,1.53*durations[0]);
  const produced=durations.slice(1).reduce((x,y)=>x+y,0);
  const cost=(times.at(-1)-times[0])/produced;
  const reserve=durations[0]+produced;
  // A slow first packet followed by a fast one can hide the decoder's periodic
  // CPU spikes. Hold one extra packet if the warm model is already behind.
  const floor=times[0]>1.7&&cost>.76?2.35:1.2;
  return reserve>=Math.max(floor,Math.min(5.6,(cost-1)*3.1+1.55))
 }
 function queue(ctx,t,mode,begin,finish){
  let next=0,scheduled=0,committed=false,ended=false;
  const packets=[],times=[],durations=[],timeline={slots:[],cue:Infinity};
  t.nodes=new Set();t.gaps=0;
  function schedule(b,last){
   const node=ctx.createBufferSource();
   node.buffer=b;node.connect(t.gain);t.nodes.add(node);
   const initial=!timeline.slots.length;
   const lead=initial&&!last&&packets.length===1 ? (mode==='fast'?.105:.21) : .035;
   // Preserve a contiguous sample clock when the next packet arrived just
   // in time. Adding a fresh lead here can itself insert an audible gap.
   const earliest=ctx.currentTime+(initial ? lead : 0);
   if(!initial&&next<earliest)t.gaps+=earliest-next;
   const at=Math.max(earliest,next);
   if(initial)t.when=at;
   const offset=at-t.when;
   next=at+b.duration;
   const env=LipPlayer.analyze(b.getChannelData(0),b.sampleRate,timeline.slots.at(-1)?.env);
   timeline.slots.push({offset,end:next-t.when,env});
   timeline.final=last;
   if(last){
    // For a short terminal tail the last accent can be in the preceding packet.
    const prior=timeline.slots.at(-2);
    timeline.cue=prior&&b.duration<.38
      ? Math.max(ctx.currentTime-t.when,prior.offset+prior.env.cue*prior.env.dt)
      : offset+env.cue*env.dt
   }
   node.onended=()=>{
    node.disconnect();t.nodes.delete(node);
    if(last){ended=true;if(committed)finish()}
   };
   node.start(at);
   if(initial)begin(timeline);
  }
  function push(data,last,elapsed,stats){
   if(stats?.estimate)timeline.estimate=stats.estimate;
   const b=ctx.createBuffer(1,data.length,32000);
   b.copyToChannel(data,0);
   packets.push(b);durations.push(b.duration);times.push(elapsed);
   // On an underrun, collect a reserve again instead of restarting
   // at every packet and producing a series of clicks and gaps.
   const flowing=scheduled&&next>=ctx.currentTime;
   if(flowing||ready(mode,durations.slice(scheduled),times.slice(scheduled),last,
                     scheduled?{...stats,next:Infinity,ratio:2}:stats)){
    while(scheduled<packets.length&&!t.ctrl?.signal.aborted){
     const index=scheduled++;
     schedule(packets[index],last&&index===packets.length-1)
    }
   }
  }
  function complete(){
   committed=true;
   if(ended)finish();
   const buffer=ctx.createBuffer(1,packets.reduce((s,b)=>s+b.length,0),32000);
   let at=0;
   for(const b of packets){buffer.copyToChannel(b.getChannelData(0),0,at);at+=b.length}
   return buffer
  }
  function whole(buffer){committed=true;schedule(buffer,true)}
  return {push,complete,whole}
 }
 return {read,ready,queue}
})();
if(typeof module!=='undefined')module.exports=VoiceStream;
