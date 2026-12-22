const test=require('node:test'),assert=require('node:assert/strict');
const {index}=require('../web/diary.js');
const L=require('../web/life.js');
const now=+new Date(2027,0,1,0,6);
const page=(n,kind='note')=>({at:L.shift(now,n,0),kind,thought:'私密内容',refs:[]});

test('本地日历合并同一天的不同随笔，每日指向最新页',()=>{
 const pages=['closing','return','sitting','note','ai','api','stamp'].map(k=>page(0,k));
 pages.push({...page(-1),at:now-9*60000},page(-1),page(-4));
 const {all,active,tabs}=index(pages,8,now);
 assert.equal(all.length,3);
 assert.deepEqual(all.map(d=>d.label),['今日','昨天','26/12/28']);
 assert.deepEqual(all.map(d=>d.count),[7,2,1]);
 assert.deepEqual(all.map(d=>d.first),[0,7,9]);
 assert.equal(active,tabs[1]);assert.equal(active.key,'2026-12-31');
 assert(!JSON.stringify(all).includes('私密内容'))
});
test('没有今天的日记时不跳到昨天，较早日期仍能定位到原页',()=>{
 const pages=[-1,-4,-5,-30,-30,-300].map(i=>page(i));
 const {tabs,active,all}=index(pages,4,now);
 assert.equal(tabs.length,3);assert.equal(tabs[0].label,'今日');
 assert.equal(tabs[0].count,0);assert.equal(tabs[0].first,undefined);
 assert.equal(tabs[1].first,0);assert.equal(tabs[2],active);assert.equal(active.first,3);
 assert.equal(all.length,5);
 for(const day of all)assert.equal(L.date(pages[day.first].at),day.key)
});
test('撕页后按新下标定位，空日记不显示任何过期日期',()=>{
 const pages=[page(0),page(-1),page(-1),page(-31)];
 assert.equal(index(pages,2,now).active.count,2);
 pages.splice(1,2);
 assert.equal(index(pages,1,now).active.first,1);
 assert.equal(index(pages,1,now).active.key,L.date(pages[1].at));
 assert.deepEqual(index([],0,now),{all:[],tabs:[],active:undefined})
});
test('打开往年同月同日不混淆，午夜重绘更新相对日期',()=>{
 const pages=[page(0),page(-365)];
 const current=index(pages,1,now);
 assert.equal(current.active.label,'26/01/01');
 assert.equal(current.all.length,2);
 const next=index(pages,0,L.shift(now,1));
 assert.equal(next.active.label,'昨天');assert.equal(next.tabs[0].count,0)
});
