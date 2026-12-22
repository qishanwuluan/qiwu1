const {analyze,faceFor}=require('../web/motion.js');
const assert=require('node:assert/strict');
for(const sr of [16000,32000,44100,48000]){
 const data=new Float32Array(sr*3);
 for(let i=0;i<data.length;i++){
  const time=i/sr;
  if(time>=.25&&time<1.45||time>=2.3&&time<2.8)data[i]=.14*Math.sin(time*2*Math.PI*230)
 }
 const out=analyze(data,sr);
 const at=t=>out.open[Math.floor(t/out.dt)];
 assert.equal(at(.1),0);
 assert.equal(at(1.2),2);
 assert.equal(at(1.7),0);
 assert.equal(at(2.65),2);
 assert.equal(at(2.95),0);
 assert.ok(out.cue*out.dt>2.1&&out.cue*out.dt<2.5);
 assert.ok(analyze(new Float32Array(sr),sr).open.every(v=>v===0));
}
assert.equal(faceFor(37),35);
assert.equal(faceFor(46),46);
