const assert=require('node:assert/strict');
const {test}=require('node:test');
const {Detector}=require('../web/call.js');
const {ready}=require('../web/stream.js');
const rate=32000;
const frame=(i,fn)=>Float32Array.from({length:1024},(_,k)=>fn(k+1024*i));
const speaker=i=>i<0?0:.13*Math.sin(.041*i+.00000037*i*i)+.052*Math.sin(.087*i+.00000013*i*i);
const rms=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
test('延迟、变响度和反相的回声不触发打断',()=>{
 for(const [delay,gain] of [[0,.25],[2403,.4],[7651,-.8],[16111,.48]]){
  const d=new Detector(rate);
  for(let n=0;n<52;n++){
   const sent=frame(n,speaker);
   const mic=frame(n,i=>speaker(i-delay)*gain*(1+.1*Math.sin(i/16384)));
   assert.equal(d.push(mic,sent),null,'回采不应触发说话，延迟采样数 '+delay)
  }
 }
});
test('同一帧中外放更响，保留用户语音并能插话',()=>{
 const clean=new Detector(rate),vad=new Detector(rate);
 let start=-1;
 const human=i=>.052*Math.sin(.187*i)+.025*Math.sin(.201*i);
 let before=0,after=0;
 for(let n=0;n<32;n++){
  const ref=frame(n,speaker);
  const user=frame(n,i=>n>=12?human(i):0);
  const mic=frame(n,i=>.71*speaker(i-2413)+(n>=12?human(i):0));
  const out=clean.filter(mic,ref);
  const step=vad.push(mic,ref);
  if(step?.start){assert.equal(start,-1);start=n}
  if(n>=12){
   before+=rms(mic.map((x,k)=>x-user[k]));
   after+=rms(out.map((x,k)=>x-user[k]))
  }
 }
 assert.ok(start>=12&&start<=17);
 assert.ok(after<before*.27,'残余回声幅度比 '+after/before)
});
test('稳定缓冲避免低估持续生成和单次卡顿',()=>{
 const meta={ratio:.92,next:.19,estimate:5.8};
 assert.equal(ready('steady',[.71],[.74],false,meta),false);
 assert.equal(ready('steady',[.71,.94],[.74,1.25],false,meta),true);
 assert.equal(ready('call',[.71,.94],[.74,1.25],false,meta),false);
 assert.equal(ready('steady',[.71,.94,.96],[.74,1.25,3.36],false,meta),false);
 assert.equal(ready('steady',[.71,.94,.96],[.74,1.25,3.36],true,meta),true)
});
test('高负载下首段慢、第二段快，第三段延迟时不冒险开播',()=>{
 for(const mode of ['steady','call']){
  assert.equal(ready(mode,[.78,.92],[1.967,2.60],false,{estimate:4.5}),false);
  assert.equal(ready(mode,[.78,.92,.92],[1.967,2.60,4.29],false,{estimate:4.5}),false);
  assert.equal(ready(mode,[.783,.94],[1.94,2.45],false,{estimate:2.4}),false);
  assert.equal(ready(mode,[.783,.94,.74],[1.94,2.45,4.3],true,{estimate:2.4}),true);
  assert.equal(ready(mode,[.77,.94,.94,.94],[1.21,1.75,2.3,2.89],false,{estimate:7}),true)
 }
});
