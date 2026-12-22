'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path'),vm=require('node:vm');
const read=name=>readFileSync(path.join(__dirname,'../web',name),'utf8');

// Exercise the real F7 and F8 input paths with artificial PCM, no device I/O.
function fixture(){
 const poses=[],requests=[],classes=new Set(),elements=new Map();
 const inert=()=>{};
 function element(id){
  if(!elements.has(id))elements.set(id,{
   value:'',style:{},dataset:{},classList:{add:n=>classes.add(n),remove:n=>classes.delete(n),toggle:inert},
   setAttribute:inert,prepend:inert,append:inert,addEventListener:inert
  });
  return elements.get(id)
 }
 let node,ended;
 const track={stop:inert,addEventListener:(k,h)=>{if(k==='ended')ended=h}};
 const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};
 const channel={connect:inert,disconnect:inert};
 const sandbox={
  $:element,all:()=>[],addEventListener:inert,
  document:{createElement:element,addEventListener:inert},
  prefs:{language:'ja',volume:78,speak:true,flow:'whole',mode:'bar',motion:true,autoEnd:false},
  alive:true,stage:'ready',active:null,lastClip:35,faceId:35,catalog:JSON.parse(read('catalog.json')),
  pose:(id,play)=>{assert.equal(play,false);poses.push(id);sandbox.faceId=id},
  Sound:{setup:inert,duck:inert,call:inert},Floating:{end:inert},touch:inert,interruptAside:inert,say:inert,
  navigator:{mediaDevices:{getUserMedia:async()=>stream}},
  AudioContext:class{
   state='running';sampleRate=32000;audioWorklet={addModule:async()=>{}};
   createGain(){return channel}
   createMediaStreamSource(){return channel}
  },
  AudioWorkletNode:class{
   constructor(){node=this;this.port={}}
   connect(){} disconnect(){}
  },
  post:async name=>{requests.push(name);return {ok:true,json:async()=>({})}},
  fetch:async()=>({json:async()=>[]}),
  clearInterval:inert,setInterval:inert,cancelAnimationFrame:inert,AbortController,performance,
  crypto:{randomUUID:()=>'synthetic'},btoa:()=>'',console
 };
 vm.createContext(sandbox);
 vm.runInContext(read('call.js')+'\nthis.hands=HandsFree;',sandbox);
 vm.runInContext(read('voice.js')+'\nthis.voice=Voice; Voice.setup()',sandbox);
 function feed(call,n,loud=true){
  const mic=new Float32Array(call?1024:2048);
  if(loud)for(let i=0;i<mic.length;i++)mic[i]=.1*Math.sin(2*Math.PI*240*i/32000);
  const data=call?{mic,reference:new Float32Array(1024)}:mic;
  for(let i=0;i<n;i++)node.port.onmessage({data})
 }
 return {sandbox,poses,classes,requests,mic:element('#mic'),feed,disconnect:()=>ended()}
}
test('F7 waits for sustained input, restores silently on pause and mic disconnect',async()=>{
 const {sandbox,mic,feed,poses,classes,requests,disconnect}=fixture();
 await mic.onclick();
 feed(false,1);feed(false,2,false);
 assert.equal(sandbox.voice.listening(),false);
 feed(false,7);assert.deepEqual(poses,[34]);assert.ok(classes.has('listening'));
 feed(false,7,false);assert.deepEqual(poses,[34,35]);
 feed(false,3);disconnect();
 assert.deepEqual(poses,[34,35,34,35]);assert.equal(sandbox.voice.listening(),false);
 assert.ok(!classes.has('listening'));assert.ok(!requests.includes('speak'));
 assert.equal(sandbox.voice.busy(),false)
});
test('F8 detector controls the listening face and restores on interruption and hangup',async()=>{
 const {sandbox,feed,poses,requests}=fixture();
 await sandbox.hands.toggle();
 feed(true,1);feed(true,4,false);assert.deepEqual(poses,[]);
 sandbox.active={committed:true};sandbox.faceId=39;
 feed(true,10);
 assert.equal(sandbox.active.barged,true);
 assert.deepEqual(poses,[34]);feed(true,17,false);
 assert.deepEqual(poses,[34,35]);assert.ok(requests.includes('listen'));
 feed(true,7);sandbox.hands.end();
 assert.deepEqual(poses,[34,35,34,35]);assert.equal(sandbox.voice.listening(),false);
 assert.ok(!requests.includes('speak'))
});
test('Fixed image, disabled reactions and newer poses take precedence',async()=>{
 for(const opt of [{still:true},{motion:false}]){
  const {sandbox,feed,poses}=fixture();
  Object.assign(sandbox.prefs,opt);
  await sandbox.hands.toggle();feed(true,10);sandbox.hands.end();assert.deepEqual(poses,[]);
 }
 const {sandbox,mic,feed,poses}=fixture();
 await mic.onclick();feed(false,4);sandbox.faceId=46;sandbox.voice.stop();
 assert.deepEqual(poses,[34]);assert.equal(sandbox.faceId,46);
 assert.equal(sandbox.voice.listening(),false)
});
test('Fallbacks use existing voice profiles while preserving explicit mood and comfort',()=>{
 const {sandbox:{voice}}=fixture();
 assert.equal(voice.tone('',36),'坏笑');
 assert.equal(voice.tone('',37),'微醺');
 assert.equal(voice.tone('',49),'惊讶');
 assert.equal(voice.tone('',52),'失落');
 assert.equal(voice.tone('撒娇',36),'撒娇');
 assert.equal(voice.tone('坏笑',39),'心疼');
 assert.equal(voice.tone('气声',39),'气声')
});
