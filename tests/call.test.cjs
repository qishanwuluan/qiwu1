'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Detector,repeated}=require('../web/call.js');
const rate=32000, silence=new Float32Array(1024);
const tone=(i,hz)=>.11*Math.sin(2*Math.PI*hz*i/rate);
const frame=(i,fn)=>Float32Array.from(silence,(_,j)=>fn(i*1024+j));
test('two hands-free utterances, brief noise ignored, silence retained around voice',()=>{
 const detector=new Detector(rate),events=[];
 for(let i=0;i<110;i++){
  const speaking=i===10||i>=20&&i<40||i>=70&&i<89;
  const hit=detector.push(speaking?frame(i,j=>tone(j,365)):silence,silence);
  if(hit)events.push(hit)
 }
 assert.equal(events.length,4);
 for(const i of [0,2]){
  assert.equal(events[i].start,true);
  assert.ok(events[i+1].frames.length>23);
  assert.deepEqual(events[i+1].frames[0],silence)
 }
});
test('delayed speaker feedback ignored, user can interrupt',()=>{
 const detector=new Detector(rate);
 const y=i=>i<0?0:tone(i,217)+.7*tone(i,424);
 let start=-1;
 for(let i=0;i<50;i++){
  const event=detector.push(frame(i,j=>.29*y(j-2400)+(i>=40?tone(j,720):0)),frame(i,y));
  if(event?.start){start=i;break}
 }
 assert.ok(start>=40&&start<=45);
 assert.ok(repeated('そばに、いるよ。','うん、そばにいるよ。'));
 assert.ok(!repeated('そばにいてほしい','うん、そばにいるよ。'));
 assert.ok(!repeated('うん','うん、そうだね。'))
});
