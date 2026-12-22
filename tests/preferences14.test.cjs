'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Mind=require('../web/mind.js');

function conversation(){
 const db=new Map();let t=0;
 function say(text){return Mind.merge(db,text,'','u'+(++t),'对话',t)}
 return {db,say}
}

test('改称呼在生成前屏蔽旧值，预览不写入，重复称呼不算纠正',()=>{
 const {db,say}=conversation();
 say('我叫阿满，生日是5月8日，我的猫叫栗子。');
 const before=structuredClone(db);
 assert.deepEqual(Mind.revision(db,'以后叫我阿满就好'),new Set());
 assert.deepEqual(say('以后叫我阿满就好').saved,[]);
 for(const q of ['叫我阿秋吧','名字不是阿满，是阿秋','以后别叫我阿满了改叫我阿秋吧']){
  assert.deepEqual(Mind.revision(db,q),new Set(['name']));
  assert.doesNotMatch(JSON.stringify(Mind.choose(db,q)),/阿满/);
  assert.deepEqual(db,before)
 }
 say('别再叫我阿满了，改叫我阿秋');
 assert.equal(db.get('name').value,'阿秋');
 assert.equal(db.get('ban').value,'阿满');
 assert.deepEqual(Mind.revision(db,'叫我阿满吧'),new Set(['name','ban']));
 say('以后叫我阿满吧');
 assert.equal(db.has('ban'),false);assert.equal(db.get('pet:猫').value,'栗子');
 assert.equal(db.get('birthday').value,'5月8日');
 say('我不叫阿满，是阿澈');
 assert.equal(db.get('name').value,'阿澈');
 say('我想让你以后叫我小云好了');
 assert.equal(db.get('name').value,'小云');
 for(const q of ['我不叫车','别叫我起床','我叫了外卖'])assert.deepEqual(Mind.revision(db,q),new Set(),q)
});

test('同类最爱、明确否定与恢复各自改写，不影响其他口味或兴趣',()=>{
 const {db,say}=conversation();
 say('我最爱喝的饮料是拿铁，喜欢爵士乐，最喜欢吃火锅');
 assert.equal(db.get('fav:饮品').value,'拿铁');
 assert.deepEqual(Mind.revision(db,'我最喜欢喝拿铁'),new Set());
 assert.deepEqual(say('我喜欢喝拿铁').saved,[]);
 const change='我不再喝拿铁了，改喝茉莉花茶吧';
 assert.deepEqual(Mind.revision(db,change),new Set(['fav:饮品']));
 const used=[];
 assert.doesNotMatch(JSON.stringify(Mind.choose(db,change,[],new Map([['fav:饮品',99]]),used)),/拿铁/);
 assert(!used.some(r=>r.value==='拿铁'));
 say(change);
 assert.equal(db.get('fav:饮品').value,'茉莉花茶');
 assert.equal(db.get('no:拿铁').value,'拿铁');
 assert.deepEqual(Mind.revision(db,'我也喜欢喝拿铁'),new Set(['no:拿铁']));
 say('我也喜欢喝拿铁');
 assert.equal(db.has('no:拿铁'),false);assert.equal(db.get('like:拿铁').value,'拿铁');
 say('我最喜欢的饮品不是茉莉花茶，而是可乐。');
 assert.equal(db.get('fav:饮品').value,'可乐');
 assert.equal(db.get('fav:食物').value,'火锅');
 assert.equal(db.get('like:爵士乐').value,'爵士乐');
 say('我不爱喝可乐了改喝乌龙茶');
 assert.equal(db.get('no:可乐').value,'可乐');
 assert.equal(db.get('fav:饮品').value,'乌龙茶');
 say('我喜欢的不是乌龙茶，是桂花茶');
 assert.equal(db.get('fav:饮品').value,'桂花茶')
});

test('临时愿望和短句心情只作当时的记录',()=>{
 const {db,say}=conversation();say('我叫阿澈，我最喜欢咖啡。');
 for(const q of ['我好累','我好难过','我好多了','今天很开心','今天我很难过','好多了','今晚不喝酒','我今天只喝红茶','我现在只想喝茶','记住，今天只想喝茶','这次叫我小星就好','今天，别再叫我阿澈','暂时不吃辣']){
  assert.deepEqual(Mind.revision(db,q),new Set(),q);
  const {saved}=say(q);
  assert.equal(saved.length,1,q);assert.equal(saved[0].kind,'episode',q);assert(saved[0].transient,q)
 }
 assert.equal(db.has('sober'),false);
 assert.equal(db.get('name').value,'阿澈');assert.equal(db.get('fav:饮品').value,'咖啡');
 say('我平时不喝酒。');assert(db.has('sober'));
 assert.deepEqual(Mind.revision(db,'我不再戒酒了'),new Set(['sober']))
});

test('不把假设、问题、敏感输入和他人陈述记到用户身上',()=>{
 const {db,say}=conversation();say('我叫小满，我最喜欢红茶。');
 const before=structuredClone(db);
 for(const text of ['我喜欢咖啡？','我改名叫小枝吗？','如果我叫阿羽，你喜欢吗','假设我不喝酒','你猜，我叫阿语','我妹妹喜欢茶','朋友明天要去面试','我朋友叫小秋，喜欢绿茶','我的同事考试通过了','妈妈改到周五了','最近我朋友不爱喝咖啡了','她的生日是5月5号','这是秘密，叫我阿夏','别记，明天我要去面试']){
  assert.deepEqual(Mind.revision(db,text),new Set(),text);say(text);assert.deepEqual(db,before,text)
 }
 say('我朋友喜欢奶茶，我喜欢吃香菜');
 assert.equal(db.has('like:奶茶'),false);assert.equal(db.get('like:香菜').value,'香菜')
});

test('短约定及其改期与结束仍能被日历引用',()=>{
 for(const text of ['明晚一起看电影','你记得提醒我明天下午三点去交稿','说好了明晚一起散步','考试改到后天','改到明晚','面试结束了','面试过了','考完了','取消了','推迟了','交完稿了','不用再问面试了']){
  const {result}=Mind.extract(text);
  assert.equal(result.length,1,text);assert.equal(result[0].kind,'episode',text)
 }
});

test('选择结果与本机溯源逐项对应，兼容旧标题且不把溯源字段发给模型',()=>{
 const db=new Map([['name',{id:'name',kind:'profile',label:'称呼',value:'夏夏',at:11,vec:[1]}]]);
 const used=[];
 const out=Mind.choose(db,'你还记得我叫什么吗',[],new Map(),used);
 assert.deepEqual(out,[{label:'称呼',value:'夏夏'}]);
 assert.equal(used.length,1);assert.equal(used[0],db.get('name'));
 delete used[0].label;
 assert.equal(Mind.choose(db,'我叫什么')[0].label,'往事')
});

test('昨天按传入时钟的本地日历判定，可跨年且不受真实日期干扰',()=>{
 const db=new Map(),past=+new Date(2024,11,31,23,59),now=+new Date(2025,0,1,0,2);
 Mind.merge(db,'今天我画了山茶花','','t1','对话',past);
 Mind.merge(db,'今天我画了满天星','','t2','对话',now);
 const used=[];
 Mind.choose(db,'昨天我画了什么？',[],new Map(),used,now);
 assert.deepEqual(used.map(r=>r.turn),['t1'])
});
