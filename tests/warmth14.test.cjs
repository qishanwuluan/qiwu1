const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../web/mind.js'),L=require('../web/life.js'),W=require('../web/warmth.js');
const now=+new Date(2027,0,1,10,20),eve=L.shift(now,-1,19);
function setup(){
 const db=new Map(),s=L.blank();let id=0;
 function say(line,t=eve,origin='对话'){
  const turn='turn'+(++id);
  const rows=M.merge(db,line,'',turn,origin,t).saved;
  if(origin==='对话'){
   L.speak(s,line,33,t);L.prune(s,db);L.entry(s,rows,line,33,turn,t)
  }
  return rows[0]
 }
 return {db,s,say,ask:(q,t=now)=>W.select(db,s,q,[],undefined,t)}
}
test('跨年回访只在问候时延续语气，不反复使用，也尊重安静请求',()=>{
 const {db,s,say}=setup();
 say('今天工作好累，我有点难过。');
 assert.equal(W.days(eve,now),1);
 for(const q of ['我回来了','ただいま。我回来啦','早上好！'])assert.equal(W.carry(s,db,q,now),'care');
 assert.equal(W.carry(s,db,'今天我很开心！',now),'');
 assert.equal(W.carry(s,db,'你好',L.shift(now,1)),'');
 s.silence=true;assert.equal(W.carry(s,db,'你好',now),'');
 s.silence=false;s.welcomed=L.date(now);assert.equal(W.carry(s,db,'你好',now),'');
 s.welcomed='';say('好多了',eve+1000);assert.equal(W.carry(s,db,'你好',now),'soft');
 db.clear();assert.equal(W.carry(s,db,'你好',now),'')
});
test('熟客由保留的真实对话日期判定，反复聊天和导入不增加相处天数',()=>{
 const {db,s,say}=setup();
 say('我最喜欢喝乌龙茶',L.shift(eve,-4));say('我喜欢听爵士乐',L.shift(eve,-3),'文本导入');
 say('我昨天画了一幅水彩画',L.shift(eve,-2));say('我叫小雨',eve);say('我喜欢画画',eve);
 assert.equal(W.visits(db,now),3);assert.equal(W.carry(s,db,'我回来啦',now),'familiar')
});
test('临时饮品和情绪只用于明确回顾，检索日期排除无日期导入',()=>{
 const {say,ask}=setup();
 say('我最喜欢喝乌龙茶');say('今天只想喝咖啡');say('今天我有点难过');
 say('今天我好开心',now-10);say('今天我有点紧张',eve,'文本导入');
 const pref=JSON.stringify(ask('还记得我最喜欢喝什么吗？').memory);
 assert.match(pref,/乌龙茶/);assert.doesNotMatch(pref,/咖啡|难过/);
 const yesterday=JSON.stringify(ask('昨天我的心情怎么样？').memory);
 assert.match(yesterday,/昨天说过.*当时的心情.*难过/);
 assert.doesNotMatch(yesterday,/开心|紧张|咖啡/);
 assert.doesNotMatch(JSON.stringify(ask('我需要一杯咖啡').memory),/今天只想喝咖啡/);
 assert.deepEqual(ask('别记住我的名字，我的密码是1234567').memory,[])
});
test('旧事降低重复频率，用户明确提起时仍可回顾',()=>{
 const {s,say,ask}=setup();
 say('今天我画了一本绘本。');
 const found=ask('绘本的封面用什么颜色好？');
 assert.equal(found.chosen.length,1);
 W.mark(s,found.chosen,now);
 assert.equal(ask('这本绘本要用什么标题？').chosen.length,0);
 assert.equal(ask('记得上次那本绘本吗？').chosen.length,1);
 assert.equal(ask('这个绘本的标题呢？',now+7*L.hour).chosen.length,1);
 assert.equal(ask('这个绘本的标题呢？',now+8*24*L.hour).chosen.length,0)
});
test('改期预览不落库，昨天的相对时间和无关约定不会被当作本轮资料',()=>{
 const {db,s,say}=setup();
 say('明天我要参加面试');
 assert.equal(W.plan(s,'昨天我的心情怎么样？',now),undefined);
 assert.equal(W.plan(s,'今天天气怎么样？',now),undefined);
 const q='面试改到下周三了。',before=JSON.stringify(s),draft=L.preview(s,q,now);
 assert.equal(L.preview(s,'我的面试改到哪天了',now),null);
 assert.deepEqual(M.extract('我的面试改到哪一天了').result,[]);
 assert.equal(L.date(draft.due),'2027-01-06');assert.equal(JSON.stringify(s),before);
 assert.deepEqual(W.select(db,s,q,[],null,now,draft).memory,[]);
 say(q,now);assert.equal(L.date(W.plan(s,'面试改到哪天了？',now).due),'2027-01-06');
 assert.equal(W.matches(db,s,'面试').length,2);
 s.plans[0].muted=true;assert.equal(W.plan(s,'面试改到哪天了？',now),undefined);
 assert.deepEqual(W.select(db,s,'我以前的面试安排呢？',[],null,now).memory,[])
});
test('遗忘只匹配明确指令，排除疑问，保留未匹配的事实',()=>{
 const {db,s,say}=setup();
 say('我叫小禾，最喜欢喝桂花乌龙。');
 for(const [text,key] of [['请忘掉桂花乌龙','桂花乌龙'],['把我的名字忘掉','名字'],['桂花乌龙を忘れて','桂花乌龙']]){
  assert.equal(W.forgetQuery(text),key);assert.equal(W.matches(db,s,key).length,1)
 }
 for(const q of ['你是不是忘记了？','不要忘掉我的名字','忘记吃饭了','你忘掉我了吗'])assert.equal(W.forgetQuery(q),null);
 assert.deepEqual(W.matches(db,s,'全部'),[])
});
test('短期聊天截断保留问答配对、不中断午夜附近连续聊天、排除过期旁白',()=>{
 const user={role:'user',content:'现在呢？'},pair=(at,extras)=>[{role:'user',content:'旧',at},{role:'assistant',content:'好',at,...extras}];
 assert.deepEqual(W.context([...pair(eve),user],'',false,now),[user]);
 const midnight=+new Date(2027,0,1,0,5),near=[...pair(midnight-10*60000),user];
 assert.deepEqual(W.context(near,'',false,midnight),near);
 assert.deepEqual(W.context(near,'',true,midnight),[user]);
 const changed=pair(now-4000,{correction:true});
 assert.deepEqual(W.context([...pair(now-6000),...changed,user],'',false,now),[...changed,user]);
 assert.deepEqual(W.context([...pair(now,{retired:true}),user],'',false,now),[user]);
 assert.equal(W.freshAside({aside:'a',at:eve,content:'x'},now),'')
});
