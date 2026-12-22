'use strict';
// Captions follow the same audio timestamp and 16 ms envelope as the mouth.
const Floating=(()=>{
 const punctuation=/^[、。！？!?…〜～・，,.：；:;」』）”’】》)\s]$/u;
 const small=/^[ぁぃぅぇぉゃゅょっァィゥェォャュョッー]$/u;
 const split=s=>typeof Intl.Segmenter==='function'
   ?Array.from(new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(s),p=>p.segment)
   :Array.from(s);
 // A translation can include a performance cue that is absent from the audio.
 // Only omit a bounded leading cue in the floating copy. Keep the transcript intact.
 function spokenTranslation(text){
  const line=(text||'').trim();
  return line.replace(/^(?:[（(【](?:微笑|轻笑|坏笑|害羞|撒娇|轻声|低声|叹气|打哈欠|脸红)(?:着)?[)）】]|(?:微笑着|轻笑着|坏笑着|撒娇地|轻声说道|小声说道)[，,：:])\s*/u,'')||line
 }
 function pages(chars,columns,rows=2){
  const list=[],stops=[];
  const hard=/[。！？!?\n]/,soft=/[、，…,；;]/;
  // Group the end of a word with its small kana, closing marks and spaces.
  for(let i=1;i<=chars.length;i++){
   if(i<chars.length&&(punctuation.test(chars[i])||small.test(chars[i])||/[「『（“‘【《(]/.test(chars[i-1])))continue;
   const group=chars.slice(stops.at(-1)?.end||0,i).join('');
   stops.push({end:i,hard:hard.test(group),soft:soft.test(group)})
  }
  for(let start=0;start<chars.length;){
   const lines=[],from=start;
   while(lines.length<rows&&start<chars.length){
    const options=stops.filter(b=>b.end>start);
    const terminal=options.find(b=>b.hard)||options.at(-1);
    let next=terminal;
    if(terminal.end>start+columns){
     const fit=options.filter(b=>b.end<=start+columns);
     // Balance the last two lines. Favor a breath break in a longer phrase.
     const remaining=terminal.end-start;
     const target=remaining<=2*columns?Math.ceil(remaining/2):columns;
     const score=b=>Math.abs(b.end-start-target)-(b.soft?1.7:0)
       +(remaining<=2*columns&&terminal.end-b.end>columns?columns:0);
     next=fit.sort((a,b)=>score(a)-score(b)||b.end-a.end)[0]||options[0]
    }
    lines.push([start,next.end]);start=next.end;
    if(next.hard&&start-from>=4)break
   }
   list.push({from,end:start,lines})
  }
  return list
 }
 function schedule(chars,timeline){
  const frames=[];
  let mass=0;
  for(const slot of timeline.slots){
   const {meter,open,dt}=slot.env;
   for(let i=0;i<open.length;i++){
    const time=slot.offset+i*dt;
    if(time>=slot.end)break;
    if(!open[i]&&meter[i]<.085)continue;
    mass+=dt*(.75+.25*Math.min(1,meter[i]||0));
    frames.push({time,mass})
   }
  }
  const total=timeline.slots.at(-1)?.end||0;
  if(!frames.length)return chars.map(()=>Infinity);
  const weights=chars.map(c=>punctuation.test(c)?0:small.test(c)?.48:/[\u3400-\u9fff]/u.test(c)?1.35:1);
  const weight=weights.reduce((a,b)=>a+b,0)||1;
  const future=timeline.final?0:Math.max(.45,(timeline.estimate||weight*.25)-total)*.65;
  let run=0,bin=0;
  const at=[];
  for(let i=0;i<chars.length;i++){
   const share=run/weight;
   const target=share*(mass+future);
   while(bin<frames.length-1&&frames[bin].mass<target)bin++;
   // Keep a punctuation mark on the preceding syllable. Reserve the final
   // character until the terminal packet has actually been scheduled.
   const time=target>mass||(!timeline.final&&run+weights[i]>=weight)?Infinity:frames[bin].time;
   at.push(i&&!weights[i]?at[i-1]:time);
   run+=weights[i]
  }
  return at
 }
 let current=null,node,timer,dirty=true;
 const layout=()=>{dirty=true};
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 function place(){
  const rect=$('#room').getBoundingClientRect(),actor=$('#portrait').getBoundingClientRect();
  const w=rect.width,h=rect.height;
  if(!w||!h)return null;
  const cx=w/2,top=actor.top-rect.top,fh=actor.height||h*.84;
  const desk=prefs.mode==='desk';
  const margin=Math.ceil(desk?w*.085:Math.max(12,w*.036));
  const floor=desk?h*.76:Math.min(h*.76,$('#caption').getBoundingClientRect().top-rect.top-20);
  const y0=desk?h*.09:Math.max(8,$('.top').getBoundingClientRect().bottom-rect.top+16);
  let font=clamp(Math.min(w*.031,h*.048),desk?15:18,desk?26:40);
  let leftSide=!$('#aside').hidden||($('#drawer').open&&!desk);
  const centerEdge=cx+fh*.302+5;
  let available=w-centerEdge-margin;
  let y=Math.max(y0,top+fh*.143);
  let above=false;
  let xMin=margin;
  if(available<font*4&&top+.075*fh-y0>font*2.55){
   // In portrait orientation keep a free strip just over the horns.
   above=true;leftSide=false;
   available=Math.min(w*.67,13*font);
   y=Math.max(y0,top+.054*fh-font*2.76);
   if(!desk){
    const cafe=$('#cafe').getBoundingClientRect(),eye=$('#hide').getBoundingClientRect();
    if(y<cafe.bottom-rect.top+8)xMin=Math.max(xMin,cafe.right-rect.left+12);
    const edge=y<eye.bottom-rect.top+14?eye.left-rect.left-10:w-margin;
    available=Math.min(available,edge-xMin-6)
   }
  }
  if(!desk&&!above&&!leftSide){
   const eye=$('#hide').getBoundingClientRect();
   if(y<eye.bottom-rect.top+font)available=Math.min(available,eye.left-rect.left-centerEdge-10)
  }
  if(!desk&&leftSide&&centerEdge>cx){
   const cafe=$('#cafe').getBoundingClientRect();
   if(cafe.width&&w-centerEdge-cafe.right+rect.left<font*4)leftSide=false;
   else if(cafe.width)available=Math.min(available,w-centerEdge-cafe.right+rect.left-20)
  }
  // Small camera windows may only have space for a few characters per line.
  font=Math.floor(clamp(Math.min(font,available/4.65),desk?13:15,font));
  const cols=clamp(Math.floor((available-4)/(font*1.09)),3,11);
  const width=cols*font*1.09+4;
  let x=above?cx-width*.41:leftSide?w-centerEdge-width:centerEdge;
  x=clamp(x,xMin,w-margin-width);
  const rows=clamp(Math.floor((floor-y)/(font*1.45)),1,2);
  if(y+rows*font*1.42>floor)y=Math.max(y0,floor-rows*font*1.42);
  node.style.cssText='left:'+x+'px;top:'+y+'px;width:'+width+'px;font-size:'+font+'px';
  node.dataset.side=above?'above':leftSide?'left':'right';
  return {cols,rows}
 }
 function build(s){
  const tr=s.item.subtitle||(s.item.turn&&last()?.turn===s.item.turn?last().subtitle:'');
  const chinese=prefs.floatLanguage==='zh'&&spokenTranslation(tr);
  const text=(chinese||s.spoken).trim().replace(/\s+/g,' ');
  s.chars=split(text);s.seen=0;s.version=-1;s.page=null;
  node.lang=chinese?'zh-CN':'ja';
  node.dataset.tone=({轻笑:'joy',开心:'joy',坏笑:'joy',庆祝:'joy',撒娇:'soft',气声:'soft',心疼:'soft',害羞:'soft'})[s.item.mood]||'normal';
  layout();
 }
 function tick(at,gesture=false){
  const s=current;
  if(!s||at<0||!prefs.floating)return;
  if(!s.chars)build(s);
  if(dirty||gesture!==s.gesture){
   const box=place();
   if(!box)return;
   if(s.cols!==box.cols||s.rows!==box.rows||!s.page){
    s.cols=box.cols;s.rows=box.rows;
    s.pages=pages(s.chars,box.cols,box.rows);s.page=null
   }
   s.gesture=gesture;dirty=false;
  }
  if(s.version!==s.timeline.slots.length){
   s.times=schedule(s.chars,s.timeline);s.version=s.timeline.slots.length
  }
  let count=s.seen;
  while(count<s.times.length&&s.times[count]<=at+.028)count++;
  if(!count||count===s.seen&&s.page)return;
  s.seen=count;
  const page=s.pages.find(p=>p.end>=count);
  if(!page)return;
  if(page!==s.page){
   s.page=page;s.glyphs=[];node.replaceChildren();
   for(const [a,b] of page.lines){
    const row=document.createElement('div');
    if(b-a>s.cols)row.style.transform='scaleX('+(s.cols/(b-a))+')';
    for(let i=a;i<b;i++){
     const glyph=document.createElement('span');
     glyph.textContent=s.chars[i];glyph.style.setProperty('--n',String([0,-.055,.025,-.025,.045][i%5]));
     glyph.hidden=true;s.glyphs[i]=glyph;row.append(glyph)
    }
    node.append(row)
   }
  }
  const until=matchMedia('(prefers-reduced-motion: reduce)').matches||prefs.still?page.end:count;
  for(let i=page.from;i<until;i++)s.glyphs[i].hidden=false;
  node.hidden=false;
 }
 function clear(){
  clearTimeout(timer);
  if(!node)return;
  node.hidden=true;node.replaceChildren();node.classList.remove('leaving');
 }
 function end(natural=false){
  current=null;
  if(!node||node.hidden||!natural){clear();return}
  node.classList.add('leaving');
  timer=setTimeout(clear,490)
 }
 function begin(item,spoken,timeline){
  clear();current={item,spoken,timeline};layout()
 }
 function init(){
  node=$('#floatSpeech');
  const check=$('#floating'),select=$('#floatLanguage'),toggle=$('#floatToggle');
  function apply(){
   check.checked=!!prefs.floating;
   select.disabled=!check.checked;select.value=prefs.floatLanguage;
   toggle.setAttribute('aria-pressed',String(check.checked));
   toggle.title=check.checked?'关闭头边浮字':'开启头边浮字';
   clear();if(current)current.chars=null;layout()
  }
  check.onchange=()=>{prefs.floating=check.checked;apply();save()};
  select.onchange=()=>{prefs.floatLanguage=select.value;apply();save()};
  toggle.onclick=()=>{prefs.floating=!prefs.floating;apply();save()};
  const ro=new ResizeObserver(layout);
  for(const el of [$('#room'),$('#caption'),$('.top')])ro.observe(el);
  new MutationObserver(layout).observe($('#drawer'),{attributes:true,attributeFilter:['open']});
  apply()
 }
 return {init,begin,end,tick,layout,pages,schedule,split,spokenTranslation}
})();
if(typeof module!=='undefined')module.exports=Floating;
