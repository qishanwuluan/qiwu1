const assert=require('node:assert/strict');
const {test}=require('node:test');
global.LipPlayer=require('../web/motion.js');
const {read,ready,queue}=require('../web/stream.js');
test('首段计入解码争用，后续慢于实时则增加缓冲',()=>{
 const stats={ratio:2.72,next:.385,estimate:4.2};
 assert.equal(ready('auto',[.445],[1.69],false,stats),false);
 assert.equal(ready('fast',[.445],[1.69],false,stats),false);
 assert.equal(ready('auto',[.445,.615],[1.69,2.50],false,stats),false);
 assert.equal(ready('auto',[.445],[.665],false,{ratio:1.02,next:.19}),true);
 assert.equal(ready('auto',[.445,.615],[1.69,2.11],false,stats),true)
});
const frame=(seq,last=false)=>JSON.stringify({seq,last,pcm:Buffer.from([0,128,0,0,255,127]).toString('base64')})+'\n';
const done='{"done":true,"blocks":2}\n';
test('分片粘连、半行读取和 16 位有符号 PCM',async()=>{
 const text=frame(0)+frame(1,true)+done;
 const bytes=new TextEncoder().encode(text),got=[];
 const res=new Response(new ReadableStream({start(c){
  for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));
  c.close()
 }}));
 await read(res,(s,end)=>got.push([Array.from(s),end]));
 assert.deepEqual(got,[[[-1,0,32767/32768],false],[[-1,0,32767/32768],true]])
});
test('拒绝错序、损坏或提前截断的语音',async()=>{
 for(const text of [frame(0)+frame(0,true)+done,frame(0)+done,frame(0)+frame(1,true),frame(1),frame(0)+'{"error":"stop"}\n']){
  await assert.rejects(read(new Response(text),()=>{}))
 }
});
test('自适应等待与首段优先',()=>{
 assert.equal(ready('fast',[1],[3],false),true);
 assert.equal(ready('auto',[1],[1.2],false),true);
 assert.equal(ready('auto',[1],[3],false),false);
 assert.equal(ready('auto',[1,1],[3,5],false),false);
 assert.equal(ready('auto',[1,1],[3,5],true),true)
});
test('播放时间连续，仅在最后一段触发动作与完成回调',()=>{
 const ctx={
  currentTime:.2,
  createBuffer:(_,n,r)=>{const v=new Float32Array(n);return {length:n,duration:n/r,sampleRate:r,copyToChannel:(a,b,p)=>v.set(a,p),getChannelData:()=>v}},
  createBufferSource:()=>({connect(){},disconnect(){},start(when){this.when=when}})
 };
 const task={};let line,ended=0;
 const player=queue(ctx,task,'fast',v=>line=v,()=>ended++);
 const pcm=new Float32Array(32000).fill(.15);
 player.push(pcm,false,1);
 assert.equal(line.cue,Infinity);
 const [first]=task.nodes;
 // Regression: the next packet is late but still precedes the boundary
 // by 8 ms. Scheduling it with an extra 12 ms would insert silence.
 ctx.currentTime=first.when+1-.008;
 player.push(pcm,true,1.55);
 const second=Array.from(task.nodes)[1];
 assert.equal(first.when+1,second.when);
 assert.equal(task.gaps,0);
 assert.ok(line.cue>=1&&line.cue<=2);
 first.onended();assert.equal(ended,0);
 const joined=player.complete();
 assert.equal(joined.length,64000);
 second.onended();assert.equal(ended,1);assert.equal(task.nodes.size,0)
});
