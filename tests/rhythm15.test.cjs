const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../web/life.js'),M=require('../web/mind.js'),R=require('../web/rhythm.js');
const at=(day,hour=12,min=0)=>+new Date(2026,11,day,hour,min);
const settings={proactive:true,quietHours:true,quietFrom:'23:00',quietTo:'08:00'};
test('安静时间在开始时生效，在终点解除，支持白天、跨午夜和全天',()=>{
 for(const [h,m,quiet] of [[22,59,false],[23,0,true],[23,59,true],[0,0,true],[7,59,true],[8,0,false]])
  assert.equal(R.quiet(settings,at(31,h,m)),quiet);
 const noon={...settings,quietFrom:'12:30',quietTo:'13:30'};
 assert.equal(R.quiet(noon,at(31,13)),true);
 assert.equal(R.quiet(noon,at(31,17)),false);
 assert.equal(R.quiet({...noon,quietTo:'12:30'},at(31,19)),true);
 assert.equal(R.quiet({...noon,quietHours:false},at(31,13)),false);
 for(const k of [null,'','23:65','24:00','-2:00'])assert.equal(R.minutes(k),null)
});
test('按日历区分短暂离开、隔日再见、久别和午夜附近的连续交谈',()=>{
 const s=L.blank();s.talk=at(31,23,50);
 assert.equal(R.distance(s,at(32,0,5)),'');
 assert.equal(R.distance(s,at(32,0,15)),'back');
 assert.equal(R.distance(s,at(32,9)),'next');
 assert.equal(R.distance(s,at(35,15)),'long');
 assert.equal(R.distance(s,at(29)),'');
 assert.equal(R.distance(L.blank(),at(31)),'')
});
test('打烊收沙漏，跨午夜不重复记日记，撕页后不重新生成',()=>{
 const s=L.blank();s.paused=500;s.until=at(32);
 assert(R.close(s,at(31,23),true));
 assert(s.bedtime&&s.silence&&!s.paused&&!s.until);
 assert.equal(s.pages[0].kind,'closing');s.pages.length=0;
 assert.equal(R.close(s,at(32,0,1),true),false);assert.equal(s.pages.length,0);
 assert(R.close(s,at(32,20),true));assert.equal(s.pages.length,1)
});
test('杯垫隔日归还一次，单纯查询不改变状态，关掉日记仍可重逢',()=>{
 const s=L.blank(),now=at(30,22);
 s.stamped={at:now,label:'辛苦了',seen:false};R.close(s,now,true);
 const db=new Map();
 assert.equal(R.arrival(s,db,now+1000).stamp,false);
 const visit=R.arrival(s,db,at(31,10));
 assert.equal(visit.key,'rest');assert(!s.stamped.seen);
 R.arrive(s,visit,at(31,10),false);
 assert(s.stamped.seen&&!s.bedtime&&!s.silence);
 assert.equal(s.pages.length,1);assert(!R.arrival(s,db,at(31,10)));
 assert.equal(R.arrival(s,db,at(32)).stamp,false)
});
test('隔日语气以昨日恢复前后的真实状态为准，久别不追问原因',()=>{
 const s=L.blank(),db=new Map();s.talk=at(28,20);
 M.merge(db,'今天真的很难过。','','a','对话',s.talk);
 assert.equal(R.arrival(s,db,at(29)).key,'care');
 M.merge(db,'我好多了','','b','对话',s.talk+1);
 assert.notEqual(R.arrival(s,db,at(29)).key,'care');
 const far=R.arrival(s,db,at(33));assert.equal(far.key,'long');assert.doesNotMatch(far.line,/去哪|为什么|难过/)
});
test('打烊和回访只识别明确表达，不把反问与否定当作离开',()=>{
 for(const q of ['我回来了','梵，我回来啦！','ただいま！','久しぶり'])assert(R.returning(q),q);
 for(const q of ['我回来了，但有件事想说','如果我回来了','上次我说我回来了'])assert(!R.returning(q),q);
 for(const q of ['梵，晚安。','我去睡了','晚安，明天见','今天打烊吧','おやすみなさい。'])assert(R.goodnight(q),q);
 for(const q of ['我还不想睡','晚安是什么意思？','不要打烊','今天别说晚安','おやすみって言わないで'])assert(!R.goodnight(q),q)
});
test('暂停、手动静默、未回复和关闭主动聊天各自阻止自动问候',()=>{
 const s=L.blank(),t=at(31,15);
 assert.equal(R.status(s,settings,t),'open');assert.equal(R.status(s,settings,at(31,23)),'hours');
 for(const flag of ['unanswered','paused','silence','hold','bedtime'])assert.notEqual(R.status({...s,[flag]:true},settings,t),'open');
 assert.equal(R.status(s,{...settings,proactive:false},t),'off')
});
test('不同时间的短句有日语和中文对照，连续搭话不复读同一句',()=>{
 const s=L.blank();const phases=new Set();
 for(const h of [2,8,13,18,21]){
  const t=at(31,h),a=R.line(s,t);phases.add(R.slot(t));
  assert(a.ja&&a.line);L.mark(s,a,t);
  assert.notEqual(R.line(s,t).line,a.line)
 }
 assert.equal(phases.size,5)
});
