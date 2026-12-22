'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const L=require('../web/life.js');
const t=+new Date(2026,11,21,17,30); // Monday
function setup(){
 const soul=L.blank(),rows=new Map();
 function say(text,at=t){
  const id=String(rows.size+1);
  const row={id:'event:'+id,value:text,at,turn:id,kind:'episode',title:'聊过的事'};
  rows.set(row.id,row);
  return L.entry(soul,[row],text,33,id,at)
 }
 return {soul,rows,say}
}

test('约定按本地日历计算，能处理星期、跨年、明晚、分和半点',()=>{
 for(const [input,expected] of [
  ['明天下午三点半','2026-12-22 15:30'],['明晚8点','2026-12-22 20:00'],
  ['后天10:15','2026-12-23 10:15'],['周日','2026-12-27 11:00'],
  ['下星期天上午九点','2027-01-03 09:00'],['下下周二','2027-01-05 11:00'],
  ['1月2号晚上七点一刻','2027-01-02 19:15'],['明天下午两点十分','2026-12-22 14:10']
 ]){
  const due=new Date(L.dueTime(input,t));
  assert.equal(L.date(due)+' '+due.toTimeString().slice(0,5),expected,input)
 }
 for(const input of ['2月30日','2027年2月29日','明天25点','明天9:75','以后'])assert.equal(L.dueTime(input,t),0);
 assert.equal(L.date(L.dueTime('2028年2月29日',t)),'2028-02-29')
});

test('用户明确要求提醒，到了合适的时候问一次，重复提起不会重置',()=>{
 const {soul,say}=setup();
 say('记得提醒我明天下午三点去交稿');
 const p=soul.plans[0];
 assert.equal(p.name,'交稿');assert(p.reminder);
 assert.equal(L.planDate(p),'2026-12-22 15:00');
 assert.equal(L.readyPlan(soul,p.due-1),undefined);
 const c=L.proposal(soul,p.due);
 assert.equal(c.plan,p.id);assert.match(c.line,/交稿/);
 L.mark(soul,c,p.due);
 say('嗯，我今天的交稿还得再等等。',p.due+L.minute);
 assert.equal(L.readyPlan(soul,p.due+L.hour),undefined);
 assert.match(L.describe(p,p.due+L.hour),/已问过/);
 say('我交完稿了。',p.due+L.hour);
 assert.equal(p.state,'done');assert.equal(L.readyPlan(soul,t+48*L.hour),undefined)
});

test('过了一晚仍能改期，只有换了新日子才重新开放提醒',()=>{
 const {soul,say}=setup();
 say('约好了明天一起散步。');
 const p=soul.plans[0],original=p.due;
 assert.equal(p.name,'散步');assert(p.promise);
 say('散步改到下午四点。',t+L.minute);
 assert.equal(L.planDate(p),'2026-12-22 16:00');
 say('改到明晚了。',t+14*L.hour);
 assert.equal(L.date(p.due),'2026-12-23');
 assert.equal(L.planDate(p),'2026-12-23');
 assert.equal(L.readyPlan(soul,original),undefined);
 const at=p.due;L.mark(soul,L.proposal(soul,at),at);
 say('散步推迟了。',at+L.minute);
 assert.equal(p.state,'later');assert.equal(p.due,0);
 say('散步从周三改到周五下午三点。',at+2*L.minute);
 assert.equal(L.date(p.due),'2026-12-25');assert.equal(new Date(p.due).getHours(),15);
 assert.equal(L.readyPlan(soul,p.due),p);
 say('散步取消了。',at+3*L.minute);
 assert.equal(p.state,'cancel');assert(!L.currentPlan(p,at))
});

test('同时有两个约定时不猜测指代，明确的活动和刚问过的事可以更新',()=>{
 const {soul,say}=setup();
 say('明天上午考试');say('后天去面试');
 const [interview,exam]=soul.plans;
 say('取消了。');say('我的电影票取消了。');say('比赛通过了。');
 assert.equal(exam.state,'open');assert.equal(interview.state,'open');
 assert.equal(L.planFor(soul,'之前说的考试还记得吗？',t),exam);
 const at=exam.due;L.mark(soul,L.proposal(soul,at),at);
 say('嗯，已经结束了。',at+2*L.minute);
 assert.equal(exam.state,'done');assert.equal(interview.state,'open');
 say('面试不用再问我了。',at+3*L.minute);
 assert(interview.muted);assert.match(L.describe(interview,at),/不再提醒/);
 say('明天还有面试啊。',at+4*L.minute);
 assert.equal(soul.plans.length,2);
 assert.equal(L.readyPlan(soul,at+24*L.hour),undefined)
});

test('没有确定安排的情绪、猜想、第三方与问题不生成待办，也不修改已有约定',()=>{
 const {soul,say}=setup();
 for(const text of ['明天我还会有点紧张','明天要去散步吗？','我朋友后天要去考试','如果明天我要开会','明天下午同事要去交稿','明天可能去看电影','我周五不去面试','我明天没有考试','3月32号面试','今天早上面试'])say(text);
 assert.equal(soul.plans.length,0);
 say('明晚面试。');
 const before=JSON.stringify(soul.plans);
 for(const text of ['我妹妹面试取消了','面试推迟了吗？','面试没有取消','面试还没结束。','我今天刚刚画完了一张画。','我已经洗完澡了。','换个话题。'])say(text);
 assert.equal(JSON.stringify(soul.plans),before)
});

test('过期安排不能自动追问或错误关联，无日期的延期也有期限',()=>{
 const {soul,say}=setup();
 say('明天约好看电影');say('后天要去面试');say('面试改期了');
 const [later,open]=soul.plans,far=t+90*24*L.hour;
 assert(L.currentPlan(later,t+L.hour));assert(!L.currentPlan(later,far));
 assert(L.currentPlan(open,open.due+72*L.hour));assert(!L.currentPlan(open,open.due+72*L.hour+1));
 assert.equal(L.readyPlan(soul,far),undefined);
 assert.equal(L.planFor(soul,'面试',far),undefined);assert.match(L.describe(open,far),/旧安排/);
 say('之前说的那件事取消了。',far);
 assert.equal(later.state,'later');assert.equal(open.state,'open');
 say('我明天去面试。',far);
 assert.equal(soul.plans.length,3);assert.notEqual(soul.plans[0],later)
});

test('删除约定来源后关联改期记录也失效',()=>{
 const {soul,rows,say}=setup();
 const original=say('下周日提醒我还书');
 say('还书改到下周五。');
 assert.equal(soul.plans[0].name,'还书');assert.equal(soul.plans[0].refs.length,2);
 rows.delete(original.refs[0].id);L.prune(soul,rows);
 assert.equal(soul.plans.length,0);assert.equal(soul.pages.length,0)
});

test('真实记忆提取、改期、取消和进展在同一条对话链路上生效',()=>{
 const M=require('../web/mind.js'),s=L.blank(),db=new Map();
 let turn=0;
 function talk(text){
  const at=t+ ++turn,id='turn'+turn;
  const {saved}=M.merge(db,text,'好。',id,'对话',at);
  L.prune(s,db);
  return L.entry(s,saved,text,33,id,at)
 }
 talk('我明天下午三点有面试。');
 talk('明晚提醒我交稿。');
 const [draft,interview]=s.plans;
 assert.equal(draft.name,'交稿');assert.equal(interview.name,'面试');
 talk('面试改到下周三。');
 assert.equal(L.date(interview.due),'2026-12-30');
 talk('我明天不去面试了。');
 assert.equal(interview.state,'cancel');assert.equal(draft.state,'open');
 talk('我已经交完稿了。');
 assert.equal(draft.state,'done');
 talk('约好了明天一起散步。');
 assert.equal(s.plans[0].name,'散步');
 s.plans[0].muted=true;
 talk('约好了明天一起散步。');
 assert(s.plans[0].muted);
 talk('别记住这件事，明天我要去考试。');
 assert.equal(s.plans.length,3);
 talk('我明天要去考试，有一点紧张。');
 assert.equal(L.planDate(s.plans[0]),'2026-12-22');
});

test('明确应允有具体行动时可追溯，笼统的情绪保证不建立约定',()=>{
 const {soul,say}=setup();
 say('我答应你明天不生气。');assert.equal(soul.plans.length,0);
 say('我答应你明天还书。');
 const p=L.planFor(soul,'我答应你的事你还记得吗？',t);
 assert(p.promise);assert.equal(p.name,'还书');
 assert.equal(L.planDate(p),'2026-12-22')
});
