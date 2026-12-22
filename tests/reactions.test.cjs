const assert=require('node:assert/strict');
const {resolveReaction}=require('../web/reactions.js');
const items=Object.values(require('../web/catalog.json'));
assert.equal(items.length,56);
for(const {id,face,name,kind,ms,hint} of items){
 assert.equal(resolveReaction(hint),id,name);
 assert.ok(face>=33&&face<=48&&ms>0);
}
for(const [text,mood,answer,expected] of [
 ['今天不想喝酒','开心','干杯吧',35],
 ['我不想喝酒，有点委屈','开心','恭喜',39],
 ['你还记得我上一条的好消息吗','开心','恭喜',34],
 ['我被录取啦，干杯！','温柔','为你庆祝',3],
 ['今天要开车，别碰杯','开心','好的',35],
 ['我没生气','生气','',35],
 ['能陪我聊聊吗','温柔','',35],
 ['听听看','认真','我心疼你',39],
 ['今天去海边','害羞','',46],
 ['这个时候我只想安静陪着你','狂喜','哈哈哈',34],
 ['下雨了','惊讶','',40],
 ['今天遇到一件事','疑惑','',14]
])assert.equal(resolveReaction(text,mood,answer),expected,text);
console.log('OK · 56 种动图及 12 组情绪与语境检查');
