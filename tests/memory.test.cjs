const m=require('../web/mind.js');
const {resolveReaction:r}=require('../web/reactions.js');
const assert=require('node:assert/strict');
const db=new Map();
const combined=m.extract('我叫秋秋，生日是3月5日，今天终于画完了第一本绘本，明天要去见编辑。').result;
assert.deepEqual(combined.map(r=>r.value),['秋秋','3月5日','今天终于画完了第一本绘本，明天要去见编辑']);
assert.equal(m.extract('我朋友的生日是9月10日').result.some(r=>r.id==='birthday'),false);
assert.equal(m.extract('我叫了外卖').result.some(r=>r.id==='name'),false);
assert.equal(m.edited({id:'no:香菜',value:'香菜'},'韭菜').rec.id,'no:韭菜');
let seq=0;
function say(text,answer=''){
 ++seq;m.merge(db,text,answer,seq,'测试',seq)
}
say('我叫小满，最喜欢喝桂花乌龙，不喜欢香菜。');
assert.equal(db.get('name').value,'小满');
assert.equal(db.get('fav:饮品').value,'桂花乌龙');
assert.equal(db.get('no:香菜').value,'香菜');
say('我现在不喜欢桂花乌龙了，改喝茉莉花茶吧。');
assert.equal(db.get('fav:饮品').value,'茉莉花茶');
assert.equal(db.get('no:桂花乌龙').value,'桂花乌龙');
say('我改名叫小云了');
assert.equal(db.get('name').value,'小云');
say('我的生日是5月6日');
say('我家的猫叫团子');
say('记住，我的梦想是开书店');
say('今天我完成了绘本，周五交给编辑。','真想看看你的书！');
say('以后叫我阿秋吧！');
for(let i=0;i<75;i++)say('今天我做了第'+i+'次散步。');
assert.equal(db.get('name').value,'阿秋');
assert.equal(db.get('birthday').value,'5月6日');
assert.equal(db.get('pet:猫').value,'团子');
assert.match(JSON.stringify(m.choose(db,'那本绘本我什么时候给编辑？')),/周五/);
assert.match(JSON.stringify(m.choose(db,'你还记得我喜欢喝什么吗？')),/茉莉花茶/);
assert.match(JSON.stringify(m.choose(db,'上次聊绘本你当时怎么说的？')),/真想看看/);
let n=db.size;
for(const x of ['我的密码是1234','别记住这件事，我叫张三','你还记得我喜欢喝什么吗？','我叫什么？','如果我叫乙乙','他喜欢喝冰美式'])say(x);
assert.equal(db.size,n);
assert.equal(db.get('name').value,'阿秋');
for(const [text,expected] of [
 ['哈哈，其实我很难过',39],['虽然拿到录取通知书了，但我还是焦虑',39],
 ['我累坏了，别劝我喝酒',39],['我已经不紧张了',35],
 ['谢谢，我好多了',35],['你又改规则！',36],['上次那个生日你还记得吗？',34],
 ['不是不开心，我只是想静一静',35],['没通过考试，哈哈',39],
 ['你这个酒魔也会害羞啊',46],['今天很难过，不过现在好多了',35],
 ['今天不想举杯',35],['别问我了',34]
])assert.equal(r(text),expected,text);
assert.equal(r('嗯','微笑','',39),39);
assert.equal(r('干杯','微笑','',0,[],true),35);
console.log('OK · 资料更新、往事召回、敏感内容过滤与多轮情绪');
