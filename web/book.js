'use strict';
// UI and privacy controls for independent long-term notes.
let memoryOK=false,bookFilter='all',memoryInfo='',lastUsed=[],lastPlan='';
function canRemember(){return memoryOK&&prefs.longTerm}
function shareNotes(){return canRemember()&&(!ModelLink.selected()||ModelLink.selected().shareMemory)}
function notesStatus(){
 const enabled=canRemember();
 $('#longTerm').checked=enabled;$('#longTerm').disabled=!memoryOK||!!active;
 $('#bookCount').textContent=enabled?'记忆簿 · '+Mind.rows.size:'记忆簿';
 $('#bookSummary').textContent=!memoryOK?'当前浏览器无法使用记忆存储。':enabled?ModelLink.selected()?(shareNotes()?'已允许接口使用相关记忆和约定。':'只在本机记下，当前接口不附带记忆。'):'保存在本机。换模型、开新对话都能接着聊。':'记忆已暂停。聊天不再读写，已有条目保留。';
 $('#bookInfo').textContent=memoryInfo;
 $('#clearBook').disabled=!memoryOK||!Mind.rows.size||!!active;
 $('#addNote').disabled=!enabled||!!active;
 $('#fromFile').disabled=!enabled||!!active;
}
async function bootBook(){
 try{
  if(!memoryOK)await Mind.open();
  memoryOK=true;
  const first=!localStorage.getItem('pandemonium.v16.migrated');
  const old=first&&prefs.longTerm?await Mind.inherit(priorVersion):null;
  if(first&&prefs.longTerm&&localStorage.getItem(lifeKey)===null){
   const prior=localStorage.getItem(priorPrefix+'evenings');
   if(prior)localStorage.setItem(lifeKey,prior)
  }
  const legacy=first&&prefs.longTerm&&old===null?load('pandemonium.v5.conversation',[]):[];
  if(old!==null){memoryInfo='从 '+(priorVersion==='v15'?'V15':priorVersion==='v14'?'V14':priorVersion==='v13'?'V13':priorVersion==='v12_1'?'V12.1':'V12')+' 延续了 '+old+' 条记忆，旧版原件保留。';say(memoryInfo)}
  if(first&&old===null&&!localStorage.getItem(priorPrefix+'migrated')&&!localStorage.getItem('pandemonium.v6.migrated')&&Array.isArray(legacy)&&legacy.length&&prefs.longTerm){
   const turns=[];
   for(let i=0;i+1<legacy.length;i+=2){
    if(legacy[i]?.role==='user'&&legacy[i+1]?.role==='assistant'&&typeof legacy[i].content==='string'&&typeof legacy[i+1].content==='string')
      turns.push([legacy[i].content,legacy[i+1].content,'legacy'+i]);
   }
   const oldCount=Mind.rows.size;
   await Mind.learn(turns,'V5');
   const n=Mind.rows.size-oldCount;
   memoryInfo='从 V5 的 '+turns.length+' 轮对话中整理了 '+n+' 条记忆。';
   say(memoryInfo);
  }
  if(prefs.longTerm)localStorage.setItem('pandemonium.v16.migrated','1')
 }catch(e){memoryOK=false;memoryInfo='记忆存储暂不可用。';say(memoryInfo)}
 notesStatus()
}
function freshGreeting(){
 hello.reaction=33;delete hello.welcome;
 const v=canRemember()?Mind.rows.get('name')?.value:'';
 const nick=v||(canRemember()&&Mind.rows.has('ban')?'你呀':'亲爱的');
 hello.content=Mind.rows.size&&canRemember()?nick+'，这边。……哼，我只是没收走你的杯子，才没有一直盯着门口呢。':'亲爱的，那晚选杯子的时候，你是不是故意让我紧张呀？……哼，反正你留下了。';
 greetSalon(nick);Voice.greeting(hello)
}
function cues(body,recent=[],vector,revisedPlan=null){
 const result=shareNotes()?Warmth.select(Mind.rows,soul,body,recent.slice(0,-1).map(m=>m.content),vector,Date.now(),revisedPlan):{memory:[],chosen:[]};
 const noDrink=canRemember()&&Mind.rows.has('sober');
 return {...result,noDrink};
}
function clearRecall(){
 lastUsed=[];lastPlan='';$('#traceRows').replaceChildren();$('#traceRows').hidden=true;
 $('#traceOpen').setAttribute('aria-expanded','false');$('#bookTrace').hidden=true
}
function commitRecall(situation){
 clearRecall();
 if(!shareNotes())return;
 lastUsed=situation.chosen.map(r=>({id:r.id,at:r.at}));
 lastPlan=situation.thread;
 Warmth.mark(soul,situation.chosen)
}
async function learnTurn(text,reply,id){
 if(!canRemember())return;
 try{
  const changes=await Mind.learn([[text,reply,id]]);
  if(changes.length){
   const count=new Set(changes.map(c=>c.id)).size;
   memoryInfo='最近记下了「'+changes.at(-1).title+'」'+(count>1?'等 '+count+' 条':'');
  }
  notesStatus();
  if(!$('#journal').hidden)showBook();
  return changes
 }catch{memoryInfo='刚才的记忆保存失败，请检查浏览器空间。';say(memoryInfo);notesStatus()}
}
function afterChange(){
 clearRecall();
 syncSalon();
 // Exclude pre-edit turns from short context so erased facts can't leak back.
 prefs.since=messages.at(-1)?.turn||'';
 for(const m of messages)m.retired=true;
 prefs.bookRevision=crypto.randomUUID();
 save();notesStatus();showBook();freshGreeting();redraw()
}
function confirmForget(rows,input=null){
 const preview=rows.map(r=>r.title+' · '+r.value.slice(0,45)+(r.value.length>45?'…':'')).join('\n');
 ask('忘掉这 '+rows.length+' 条记忆？',preview+'\n\n关联的日记和约定会一起移除。已保存的聊天记录仍可查阅，之前的对话不再用于回答。',async()=>{
  if(active)return;
  try{
   await Mind.forget(rows);
   if(input){input.value='';fit();failed=false;controls()}
   memoryInfo='已忘记所选的 '+rows.length+' 条记忆。';
   afterChange();say(memoryInfo)
  }catch{say('条目已变动或无法删除。请重新打开记忆簿核对。')}
 })
}
function forgetInChat(keyword,input){
 if(!canRemember()){say('记忆已暂停。请在记忆簿中管理条目。');return}
 const rows=Warmth.matches(Mind.rows,soul,keyword);
 if(!rows.length||rows.length>5){
  bookFilter='all';$('#searchNote').value=rows.length?keyword:'';
  memoryInfo=rows.length?'匹配较多，请核对并逐条遗忘。':'没找到明确的条目。可以在这里搜索后遗忘。';
  panel('journal');return
 }
 confirmForget(rows,input)
}
function editor(row){
 const dialog=$('#noteEditor'),text=$('#noteText');
 $('#noteTitle').textContent=row?'修改 · '+row.title:'特意叮嘱';
 text.value=row?.value||'';
 $('#noteError').textContent=row&&Warmth.category(row,soul)==='plan'?'修改原话会移除关联的日记和约定。要保留约定并改期，请直接在对话中告诉她。':'';
 $('#saveNote').onclick=async()=>{
  const val=text.value.trim();
  if(!val||Mind.avoid.test(val)){ $('#noteError').textContent='请输入简短内容，避免密码、证件或私密信息。';return }
  try{
   if(row){
    await Mind.edit(row,val);
   }else{
    const learned=await Mind.learn([['请记住'+val,'',crypto.randomUUID()]],'手动');
    if(!learned.length)await Mind.change({id:'manual:'+crypto.randomUUID(),title:'特意叮嘱',kind:'pin',value:val,at:Date.now(),origin:'手动'});
   }
   dialog.close();memoryInfo='已更新。';lastUsed=[];afterChange()
  }catch{$('#noteError').textContent='保存失败，请检查浏览器存储空间。'}
 };
 dialog.showModal();text.focus()
}
function showBook(){
 notesStatus();
 const list=$('#notes');list.replaceChildren();
 all('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===bookFilter));
 const q=$('#searchNote').value.trim().toLowerCase();
 const allRows=Array.from(Mind.rows.values()),now=Date.now();
 const findPlan=r=>soul.plans.find(p=>p.refs.some(a=>a.id===r.id&&a.at===r.at));
 const rows=allRows.filter(r=>(bookFilter==='all'||Warmth.category(r,soul)===bookFilter)&&
  (r.value+r.title+(r.answer||'')+(findPlan(r)?.name||'')).toLowerCase().includes(q)).sort((a,b)=>b.at-a.at);
 $('#bookNumber').textContent=String(Mind.rows.size).padStart(2,'0');
 const days=Warmth.visits(Mind.rows,now);
 const plans=soul.plans.filter(p=>Life.currentPlan(p,now)).length;
 $('#bookDays').textContent=canRemember()&&days?'有记忆的 '+days+' 天　·　'+soul.pages.length+' 页日记　·　'+plans+' 个约定':'那一杯，是你自己选的哦。';
 const used=lastUsed.map(x=>Mind.rows.get(x.id)).filter((r,i)=>r&&r.at===lastUsed[i].at);
 const count=used.length+(lastPlan?1:0);
 $('#bookTrace').hidden=!canRemember()||!count;
 $('#traceOpen').textContent='上轮附带了 '+count+' 条记忆';
 const trace=$('#traceRows');trace.replaceChildren();
 if(lastPlan){
  const b=document.createElement('button');b.textContent=lastPlan;
  b.onclick=()=>{bookFilter='plan';$('#searchNote').value='';showBook();$('#notes').scrollTop=0};trace.append(b)
 }
 for(const r of used){
  const b=document.createElement('button');b.textContent=r.title+'　'+r.value;
  b.onclick=()=>{bookFilter='all';$('#searchNote').value=r.value;showBook();$('#notes').scrollTop=0};
  trace.append(b)
 }
 if(!rows.length){
  const el=document.createElement('div');el.className='memEmpty';
  el.textContent=q||bookFilter!=='all'?'没有找到相符的记忆。':'以后想让我怎么叫你？告诉我，或在这里亲手记一笔。';
  list.append(el)
 }
 for(const row of rows){
  const box=document.createElement('article');box.className='memCard';
  const head=document.createElement('header'),title=document.createElement('b'),when=document.createElement('small');
  const kind=Warmth.category(row,soul),age=Warmth.days(row.at,now),plan=findPlan(row);
  box.dataset.kind=kind;
  title.textContent=plan?'约定 · '+plan.name:kind==='feeling'?'那时的心情':row.transient?'当时的想法':row.title||row.label||'往事';
  const date=age===0?'今天':age===1?'昨天':age===2?'前天':Life.date(row.at);
  when.textContent=(row.origin==='V5'?'V5 · 导入':row.origin||'旧版')+'　'+date;
  head.append(title,when);
  const value=document.createElement('p');value.textContent=row.value;
  box.append(head,value);
  if(plan||row.transient||kind==='feeling'){
   const note=document.createElement('small');note.className='noteState';
   note.textContent=plan?Life.describe(plan,now).split(' · ').slice(1).join(' · ')+(plan.refs.at(-1).id!==row.id?' · 早期记录':''):
    kind==='feeling'?'只代表当时的心情':'不算作长期偏好';
   box.append(note)
  }
  if(row.answer){
   const t=document.createElement('details'),summary=document.createElement('summary'),p=document.createElement('p');
   summary.textContent='她当时的回复';p.textContent=row.answer;
   t.append(summary,p);box.append(t)
  }
  const actions=document.createElement('div'),edit=document.createElement('button'),forget=document.createElement('button');
  edit.textContent='修改';forget.textContent='遗忘';edit.disabled=forget.disabled=!!active;
  edit.onclick=()=>editor(row);
  forget.onclick=()=>confirmForget([row]);
  if(plan&&Life.currentPlan(plan,now)){
   const mute=document.createElement('button');mute.textContent='不再问';mute.disabled=!!active;
   mute.onclick=()=>{plan.muted=true;interruptAside();persistLife();showBook()};
   actions.append(mute)
  }
  actions.append(edit,forget);box.append(actions);list.append(box)
 }
}
function setupBook(){
 $('#longTerm').onchange=async e=>{prefs.longTerm=e.target.checked;lastUsed=[];memoryInfo='';if(prefs.longTerm&&!localStorage.getItem('pandemonium.v16.migrated'))await bootBook();afterChange()};
 $('#traceOpen').onclick=()=>{
  const box=$('#traceRows');box.hidden=!box.hidden;$('#traceOpen').setAttribute('aria-expanded',!box.hidden)
 };
 $('#searchNote').oninput=()=>{showBook();$('#notes').scrollTop=0};
 all('[data-filter]').forEach(b=>b.onclick=()=>{bookFilter=b.dataset.filter;showBook();$('#notes').scrollTop=0});
 $('#addNote').onclick=()=>editor();
 $('#discardNote').onclick=()=>$('#noteEditor').close();
 $('#clearBook').onclick=()=>ask('清空整本记忆簿？','记忆、日记、约定和杯垫都会删除，旧记录不会再次自动导入。当前聊天记录仍在。',async()=>{
   await Mind.change(null);localStorage.setItem('pandemonium.v16.migrated','1');clearSalon();lastUsed=[];memoryInfo='记忆簿已清空。';afterChange()
 });
 $('#fromFile').onclick=()=>$('#legacyFile').click();
 $('#legacyFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  if(f.size>1500000){memoryInfo='文件过大，请使用 V5 或 V6 导出的文本。';showBook();return}
  const list=(await f.text()).replace(/^\uFEFF/,'').split(/\r?\n\r?\n(?=(?:我|梵·醺儿)　)/);
  const rows=[];
  for(let i=0;i<list.length-1;i++)if(list[i].startsWith('我　')&&list[i+1].startsWith('梵·醺儿　'))
    rows.push([list[i].slice(2).trim(),list[i+1].split('　').slice(1).join('　').trim(),crypto.randomUUID()]);
  if(!rows.length){memoryInfo='未识别出对话，请使用 V5 或 V6 导出的文本。';showBook();return}
  ask('导入 '+rows.length+' 轮对话？','从你的消息提取资料和往事。同名偏好以导入内容为准。',async()=>{
   await Mind.learn(rows,'文本导入');lastUsed=[];memoryInfo='已整理 '+rows.length+' 轮对话。';afterChange()
  })
 }
}
