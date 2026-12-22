const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pages,split,schedule,spokenTranslation}=require('../web/floating.js');
test('Chinese floating dialogue excludes a leading performance cue only',()=>{
 assert.equal(spokenTranslation('微笑着，欢迎回来，今天酒吧也热闹呢？'),'欢迎回来，今天酒吧也热闹呢？');
 assert.equal(spokenTranslation('（轻笑） 亲爱的。'),'亲爱的。');
 assert.equal(spokenTranslation('你笑着，我就开心。'),'你笑着，我就开心。');
 assert.equal(spokenTranslation('（轻笑）'),'（轻笑）');
 assert.equal(spokenTranslation('  '),'');
});
const {analyze}=require('../web/motion.js');
const chunks=(line,n,r=2)=>{
 const chars=split(line);
 return pages(chars,n,r).map(p=>p.lines.map(([a,b])=>chars.slice(a,b).join('')))
};
test('Short interjections, punctuation and small kana stay together',()=>{
 for(const n of [3,4,5,8,11]){
  assert.deepEqual(chunks('えっ！？',n),[['えっ！？']]);
  const words=chunks('わぁ、いい匂い！……いっしょに飲もう？',n).flat();
  for(const word of words)assert.doesNotMatch(word,/^[ぁぉっゃゅょ、。！？…]/);
 }
 assert.equal(split('酔い🍷か\u3099').length,4);
});
test('Each glyph appears once across pages including punctuation, emoji and spaces',()=>{
 const sample='私に淹れてくれたの？ このお茶、ゆっくり味わうね。取っちゃだめだよ。亲爱的，先陪我坐会儿吧！✨';
 for(let n=3;n<=11;n++)for(const rows of [1,2]){
  const parts=chunks(sample,n,rows);
  assert.equal(parts.flat().join(''),sample);
  assert.ok(parts.every(p=>p.length>0&&p.length<=rows));
 }
 assert.deepEqual(chunks('',4),[]);
});
const slot=(frames,offset=0)=>({env:{dt:.05,open:frames,meter:frames},offset,end:offset+.05*frames.length});
test('Letters wait for sound, skip a breath and never take an extra beat for punctuation',()=>{
 const pattern=[0,0,1,1,1,1,0,0,0,0,1,1,1,1,0];
 const times=schedule(split('おかえり、ダーリン。'),{slots:[slot(pattern)],final:true});
 assert.equal(times[0],.1);
 assert.equal(times[3],times[4]);
 assert.equal(times.at(-1),times.at(-2));
 assert.ok(times.every(t=>t<.3||t>=.5));
 assert.ok(times.some(t=>t>=.5));
 assert.ok(times.every((t,i)=>!i||times[i-1]<=t));
});
test('Streaming reserves the last syllable, then accounts for a delayed second packet',()=>{
 const timeline={slots:[slot([1,1,1,1,1])],final:false,estimate:.55};
 const text=split('おかえり。');
 const early=schedule(text,timeline);
 assert.equal(early[0],0);assert.equal(early.at(-1),Infinity);
 timeline.slots.push(slot([1,1,1,1,1,1,1,1],.9));timeline.final=true;
 const late=schedule(text,timeline);
 assert.ok(late.at(-1)>=.9&&late.at(-1)<1.3);
 assert.ok(late.every(t=>t<.25||t>=.9));
});
test('A silent mouth track has no speech cue',()=>{
 const env=analyze(new Float32Array(32000),32000);
 assert.ok(schedule(split('あのね。'),{slots:[{env,offset:0,end:1}],final:true}).every(t=>t===Infinity));
});
