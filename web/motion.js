'use strict';
// Work in the original portrait coordinates. Time is read from the audio output clock.
const LipPlayer=(()=>{
 const maps={
  33:['01',641,288,30,9],34:['01',641,288,30,9],35:['02',640,283,41,12],36:['03',640,280,49,14],
  38:['05',640,285,40,13],39:['06',640,287,21,8],40:['10',640,286,21,22],41:['09',640,290,20,9],
  42:['09',640,291,22,9],43:['09',640,291,22,9],44:['08',640,291,14,9],46:['01',640,282,36,9]
 };
 const faceFor=n=>({37:35,45:34,47:40,48:38})[n]||n;
 function analyze(samples,rate,previous){
  const step=Math.round(rate*.016),bins=Math.ceil(samples.length/step);
  const rms=[],hiss=[],open=[],meter=[];
  for(let i=0;i<bins;i++){
   const a=i*step,b=Math.min(samples.length,a+step);
   let power=0,changes=0;
   for(let k=a;k<b;k++){
    power+=samples[k]*samples[k];
    if(k&&samples[k]*samples[k-1]<0)changes++
   }
   rms.push(Math.sqrt(power/(b-a)));hiss.push(changes*rate/(b-a)>3800)
  }
  const voiced=rms.filter(v=>v>.004).sort((a,b)=>a-b);
  const peakRef=Math.max(.026,voiced[Math.floor(voiced.length*.8)]||0);
  const ref=previous?.ref ? .42*previous.ref+.58*peakRef : peakRef;
  const floor=Math.max(.003,ref*.065);
  let level=previous?.meter.at(-1)||0,lastChange=-8,quiet=0,hold=previous?.open.at(-1)||0;
  for(let i=0;i<bins;i++){
   const power=.2*(rms[i-1]||0)+.5*rms[i]+.3*(rms[i+1]||0);
   const target=power<floor?0:Math.min(1,power/ref)*(hiss[i]?.48:1);
   level+= (target-level)*(target>level?.73:.43);
   quiet=target===0?quiet+1:0;
   const next=quiet>=3?0:level>(hold===2?.41:.62)?2:level>.075?1:0;
   if(hold!==next&&(i-lastChange>=3||quiet>=3)){lastChange=i;hold=next}
   meter.push(level);open.push(hold)
  }
  // Find the onset of the last phrase. Cue the gesture just ahead of its accent.
  let last=bins-1;while(last>0&&!open[last])last--;
  let peak=last,best=-1,silence=0,breakAt=-1;
  for(let i=last;i>=Math.max(Math.floor(last*.56),last-62);i--){
   if(meter[i]>best){peak=i;best=meter[i]}
   if(open[i]===0)silence++;else silence=0;
   if(silence>=6&&last-i>=13){breakAt=i+5;break}
  }
  const cue=Math.max(Math.round(last*.57),breakAt>=0?breakAt:peak-12);
  return {open,meter,cue,last,ref,dt:step/rate}
 }
 async function frames(id,live){
  if(!window.ImageDecoder)return null;
  let decoder;
  const list=[];
  try{
   const r=await fetch(path(id));if(!r.ok||!live())return null;
   decoder=new ImageDecoder({type:'image/gif',data:await r.arrayBuffer()});
   await decoder.tracks.ready;
   const count=decoder.tracks.selectedTrack.frameCount;
   if(count<1||count>12)return null;
   const probe=document.createElement('canvas');probe.width=30;probe.height=30;
   const g=probe.getContext('2d',{willReadFrequently:true});
   const [,x,y]=maps[id];let total=0;
   for(let i=0;i<count;i++){
    const {image}=await decoder.decode({frameIndex:i});
    if(!live()||image.displayWidth!==1280){image.close();throw Error()}
    g.drawImage(image,x-15,y-15,30,30,0,0,30,30);
    const pixels=g.getImageData(0,0,30,30).data;
    let min=30,max=-1;
    for(let j=0;j<900;j++)if(pixels[j*4]<65&&pixels[j*4+3]>125){
     const row=Math.floor(j/30);min=Math.min(row,min);max=Math.max(row,max)
    }
    const dy=max<0?0:Math.max(-4,Math.min(4,Math.round((min+max)/2)-15));
    total+=(image.duration||100000)/1e6;
    list.push({image,dy,until:total})
   }
   return {list,total}
  }catch{list.forEach(f=>f.image.close());return null}
  finally{decoder?.close()}
 }
 function run(t,ctx,timeline,cels,face,reaction,isLive){
  let surface=null,brush,cycle,last,previous=-1,turned=false,under=null;
  const canSync=maps[face]&&!prefs.still;
  if(canSync){
   surface=document.createElement('canvas');surface.className='figure';surface.id='talking';
   surface.width=1280;surface.height=720;surface.setAttribute('aria-hidden','true');
   $('#anchor').append(surface);brush=surface.getContext('2d');
   frames(face,isLive).then(value=>{
    if(!value)return;
    if(!isLive())value.list.forEach(f=>f.image.close());
    else cycle=value
   })
  }
  function hide(){
   if(under)under.classList.remove('underlay');
   under=null;
   surface?.remove();surface=null;
   cycle?.list.forEach(f=>f.image.close());cycle=null
  }
  const bars=Array.from(all('#audioInfo .levels b'));
  t.release=hide;
  const tick=()=>{
   if(!isLive())return;
   t.raf=requestAnimationFrame(tick);
   let now=ctx.getOutputTimestamp?.().contextTime;
   if(!now||Math.abs(ctx.currentTime-now)>.3)now=ctx.currentTime;
   const at=now-t.when;
   const acting=!!t.acted&&catalog[displayId]?.kind!=='face';
   if(typeof Floating!=='undefined')Floating.tick(at,acting);
   const slot=timeline.slots.find(s=>at>=s.offset&&at<s.end);
   const env=slot?.env,i=slot?Math.floor((at-slot.offset)/env.dt):-1;
   const level=env?.open[i]||0;
   bars.forEach((b,k)=>b.style.transform='scaleY('+(.14+.86*(env?.meter[i-k*2]||0))+')');
   const gesture=t.reaction||reaction;
   if(!turned&&at>=timeline.cue&&prefs.motion&&!prefs.still&&catalog[gesture]?.kind!=='face'){
    turned=true;t.acted=true;
    pose(gesture,true,{rest:face});return
   }
   if(!surface)return;
   // Brief full-body actions own the frame. Resume from the live audio clock.
   const base=$('#portrait');
   if(prefs.still||!base.src.endsWith(path(face))){
    under?.classList.remove('underlay');under=null;previous=-1;surface.hidden=true;
    return
   }
   surface.hidden=false;
   if(!base.complete||base.naturalWidth!==1280)return;
   const f=cycle?.list.find(f=>Math.max(0,at)%cycle.total<f.until);
   if(f===last&&previous===level&&(!f||under===base))return;
   previous=level;last=f;surface.dataset.level=String(level);
   brush.clearRect(0,0,1280,720);
   const source=f?.image||base;
   if(f){
    under=base;under.classList.add('underlay');surface.classList.add('origin');
    brush.drawImage(source,0,0)
   }
   if(!level)return;
   const [key,x,y0,w,h]=maps[face],y=y0+(f?.dy||0);
   const cel=cels[key+'_A'+level];
   brush.save();brush.beginPath();brush.ellipse(x,y,w*.57,h*.76,0,0,2*Math.PI);brush.clip();
   brush.drawImage(source,x-4,y-Math.ceil(h*.55)-5,8,3,x-w*.6,y-h,w*1.2,h*2);brush.restore();
   if(!cel){
    // A small ink line and two levels of opening when game cels are unavailable.
    const rx=w*(level===2?.39:.33),ry=Math.max(2,Math.min(9,h*(level===2?.61:.31)));
    brush.save();brush.translate(x,y);
    brush.beginPath();brush.moveTo(-rx,-1);
    brush.quadraticCurveTo(0,key==='06'||key==='09'?-ry*.8:1,rx,-1);
    brush.bezierCurveTo(rx*.6,ry*1.44,-rx*.6,ry*1.44,-rx,-1);
    brush.fillStyle='#6b2738';brush.fill();brush.strokeStyle='#361d27';brush.lineWidth=1.4;brush.stroke();
    if(level===2){brush.clip();brush.fillStyle='#cf7679';brush.beginPath();brush.ellipse(0,ry,rx*.72,ry*.48,0,0,2*Math.PI);brush.fill()}
    brush.restore();return
   }
   const width=Math.max(w-1,cel.width*.235),height=width*cel.height/cel.width;
   brush.drawImage(cel,x-width/2,y-height*.41,width,height)
  };
  tick()
 }
 return {run,analyze,faceFor}
})();
if(typeof module!=='undefined')module.exports=LipPlayer;
