'use strict';
const DiaryIndex=(()=>{
 const calendar=typeof module!=='undefined'?require('./life.js'):Life;
 function index(pages,leaf,now=Date.now()){
  const today=calendar.date(now),yesterday=calendar.date(calendar.shift(now,-1));
  const days=new Map();
  for(let i=0;i<pages.length;i++){
   const at=pages[i].at;
   if(!Number.isFinite(at))continue;
   const key=calendar.date(at);
   if(!days.has(key)){
    const [y,m,d]=key.split('-');
    const short=(y===today.slice(0,4)?'':y.slice(-2)+'/')+m+'/'+d;
    days.set(key,{key,first:i,count:0,label:key===today?'今日':key===yesterday?'昨天':short})
   }
   days.get(key).count++
  }
  const all=[...days.values()],active=days.get(calendar.date(pages[leaf]?.at));
  const tabs=all.slice(0,3);
  if(all.length&&!days.has(today))tabs.unshift({key:today,count:0,label:'今日'});
  tabs.length=Math.min(3,tabs.length);
  if(active&&!tabs.includes(active))tabs[2]=active;
  return {all,tabs,active}
 }
 function render(pages,leaf){
  const root=document.getElementById('diaryIndex');
  const {all,tabs,active}=index(pages,leaf);
  const focused=root.contains(document.activeElement)?document.activeElement.tagName:'';
  root.replaceChildren();root.hidden=!all.length;
  if(!all.length)return;
  root.setAttribute('role','group');root.setAttribute('aria-label','日记日期');
  const pick=day=>{
   // A removal or a midnight update can move the original page index.
   const current=pages.findIndex(page=>calendar.date(page.at)===day.key);
   if(current>=0)openDiary(current)
  };
  for(const day of tabs){
   const button=document.createElement('button'),count=document.createElement('small');
   button.type='button';button.disabled=!day.count;
   button.setAttribute('aria-pressed',String(day===active));
   button.setAttribute('aria-label',day.key+'，'+(day.count?day.count+' 篇':'还未写'));
   button.title=day.key+(day.count?' · 翻到当天最新一篇':' · 还未写');
   button.textContent=day.label;count.textContent=day.count?day.count+' 篇':'未写';
   button.append(count);button.onclick=()=>pick(day);root.append(button)
  }
  const holder=document.createElement('label');
  holder.textContent='按日翻阅';
  const select=document.createElement('select');
  select.setAttribute('aria-label','选择日记日期');
  for(const day of all){
   const [y,m,d]=day.key.split('-');
   const option=new Option(y+'年'+m+'月'+d+'日　'+day.count+' 篇',day.key);
   option.selected=day===active;select.add(option)
  }
  select.disabled=all.length===1;
  select.onchange=()=>{const day=all[select.selectedIndex];if(day)pick(day)};
  holder.append(select);root.append(holder);
  if(focused){
   const next=focused==='SELECT'&&!select.disabled?select:root.querySelector('[aria-pressed=true]');
   next?.focus({preventScroll:true})
  }
 }
 return {index,render}
})();
if(typeof module!=='undefined')module.exports=DiaryIndex;
