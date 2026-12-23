'use strict';
const $=s=>document.querySelector(s),all=s=>document.querySelectorAll(s);
const token=$('meta[name=session]').content;
const prefsKey='pandemonium.v16.prefs', historyKey='pandemonium.v16.conversation';
const load=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const priorVersion=['v15','v14','v13','v12_1','v12'].find(v=>['prefs','conversation','evenings','migrated'].some(k=>localStorage.getItem('pandemonium.'+v+'.'+k)!==null))||'v15';
const priorPrefix='pandemonium.'+priorVersion+'.';
const previous=load(priorPrefix+'prefs',{});
const migrating=localStorage.getItem(prefsKey)===null;
const prefs=Object.assign({longTerm:previous.remember!==false,mode:'bar',motion:true,still:false,light:100,remember:true,semantic:true,proactive:true,diary:true,wait:3,autoEnd:true,musicLevel:15,track:2,language:'ja',speak:true,volume:78,autosend:true,subtitles:true,since:'',model:'4b',flow:'whole',floating:true,floatLanguage:'ja',quietHours:false,quietFrom:'23:00',quietTo:'08:00'},previous,load(prefsKey,{}));
const hello={role:'assistant',content:'亲爱的，那晚的事……你还记得吧？',reaction:33};
prefs.ambient??=true;
let messages=prefs.remember?load(historyKey,migrating?load(priorPrefix+'conversation',[]):[]):[];
if(!Array.isArray(messages)||!messages.every(m=>m&&['assistant','user'].includes(m.role)&&typeof m.content==='string'))messages=[];
if(messages.at(-1)?.role==='user')messages.pop();
function completed(){return messages.at(-1)?.role==='user'?messages.slice(0,-1):messages}
function limitHistory(list){
 let out=list.slice(-300);
 if(out[0]?.role==='assistant'&&!out[0].aside)out.shift();
 return out
}
let catalog,active=null,stage='loading',alive=true,lastClip=33,displayId=33,faceId=33,stamp=0;
let autoReturn,toastTimer,statusTimer,partial='',failed=false,notice='',warmUntil=0,pollEpoch=0;
const path=n=>'/gif/'+String(n).padStart(2,'0')+'.gif';
const post=(url,body={},signal)=>fetch('/api/'+url,{method:'POST',headers:{'Content-Type':'application/json','X-Session':token},body:JSON.stringify(url==='chat'?ModelLink.route(body):body),signal});
const last=()=>messages.at(-1)||hello;
const tick=()=>$('#desk time').textContent=new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const bottom=e=>{e.scrollTop=e.scrollHeight};
function say(text){clearTimeout(toastTimer);$('#toast').hidden=false;$('#toast').textContent=text;toastTimer=setTimeout(()=>$('#toast').hidden=true,3500)}
function save(){
 try{
  localStorage.setItem(prefsKey,JSON.stringify(prefs));
  if(prefs.remember)localStorage.setItem(historyKey,JSON.stringify(limitHistory(completed())));
  else localStorage.removeItem(historyKey);
 }catch{say('浏览器无法写入记录，本次对话仅在当前页面保留。')}
}
function decorate(n){
 const t=catalog[n];
 $('#emotion').textContent=t.name;$('#lensTag').textContent=t.name;
 $('#room').classList.toggle('wide',n===29||n===12);
 Floating.layout();
 $('#room').classList.toggle('holding',!prefs.still&&[3,4,6,7,8,10,12].includes(n));
 Acting.layout();
}
function showImage(id,after){
 const version=++stamp;
 const pic=new Image();pic.className='figure';pic.alt='梵·醺儿';pic.id='portrait';
 const meta=catalog[id],tiny=meta.kind==='sticker'&&!prefs.still;
 pic.onload=()=>{
  if(version!==stamp)return;
  $('#portrait').replaceWith(pic);displayId=id;
  $('#aside').hidden=!tiny;
  if(tiny){
   const a=$('#aside img');
   a.alt=meta.name;a.onerror=()=>$('#aside').hidden=true;a.src=path(id);
   $('#aside small').textContent=meta.name;
  }else $('#aside img').removeAttribute('src');
  decorate(id);
  after?.();
 };
 pic.onerror=()=>{
  if(version!==stamp)return;
  pic.onerror=null;pic.src='/art/base.png';say('该动图不可用，已显示备用立绘。');
 };
 pic.src=prefs.still?'/art/base.png':path(tiny?meta.face:id);
}
function pose(id,play=true,options={}){
 if(!catalog)return;
 clearTimeout(autoReturn);
 const meta=catalog[id]||catalog[33];faceId=meta.face;
 if(play&&!prefs.still&&prefs.motion&&(meta.kind!=='face'||options.hold)){
  const rest=catalog[options.rest]?.face||faceId;
  const duration=meta.kind==='face'?options.hold:meta.ms*meta.loops;
  showImage(meta.id,()=>{
   const version=stamp;
   autoReturn=setTimeout(()=>{
    if(version!==stamp)return;
    faceId=rest;showImage(rest)
   },duration)
  });
 }else if(displayId!==faceId||!$('#portrait').src.endsWith(prefs.still?'/art/base.png':path(faceId)))showImage(faceId);
 else {stamp++;decorate(faceId)}
}
function mode(to){
 const inDesk=to==='desk';
 prefs.mode=inDesk?'desk':'bar';document.body.dataset.mode=prefs.mode;
 $('#desk').hidden=!inDesk;$('#bar').hidden=inDesk;
 $(inDesk?'#frame':'#bar').prepend($('#room'));
 $(inDesk?'#dock':'#caption').append($('#composer'));
 all('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===prefs.mode));
 fit();bottom($('#chat'));save();Floating.layout();
}
function msg(parent,item){
 const b=document.createElement('div');b.className='rowmsg '+item.role;
 const ai=item.role==='assistant';
 if(ai){
  const container=document.createElement('span');container.className='avatar';
  const im=new Image();im.alt='';im.loading='lazy';
  im.onerror=()=>{im.onerror=null;im.src='/art/base.png'};
  im.src=prefs.still?'/art/base.png':path(catalog[item.reaction]?.face||33);
  container.append(im);b.append(container);
 }
 const col=document.createElement('div');col.className='body';
 if(ai){const name=document.createElement('span');name.className='author';name.textContent='梵·醺儿'+(item.aside?'　·　'+item.aside:'');col.append(name)}
 const text=document.createElement('div');text.className='bubble';text.textContent=item.content;
 col.append(text);if(ai)Voice.caption(text,item);b.append(col);parent.append(b);return text;
}
function redraw(){
 const list=[hello,...messages];
 for(const el of [$('#chat'),$('#transcript')]){
  if(el.id==='transcript'&&$('#history').hidden)continue;
  el.replaceChildren();
  const visible=el.id==='chat'?list.slice(-36):list;
  for(const m of visible)msg(el,m);
  if(active)msg(el,{role:'assistant',content:partial||'正在听你说…',reaction:faceId}).classList.add('live');
  bottom(el);
 }
 $('#historyCount').textContent='本次对话　'+messages.filter(m=>m.role==='user').length+' 轮';
 $('#line').textContent=active?partial||'她正听你说…':last().content;
 if(!active)Voice.caption($('#line'),last());
 $('#line').classList.toggle('pending',!!active&&!partial);
 $('#line').scrollTop=0;
}
function stream(text){
 partial=text;
 const l=$('#line');l.classList.remove('pending');
 l.textContent=text;bottom(l);
 all('#chat .live,#transcript .live').forEach(b=>{const list=b.closest('#chat,#transcript');const follow=list.scrollHeight-list.clientHeight-list.scrollTop<60;b.textContent=text;if(follow)bottom(list)});
}
function fit(){
 const t=$('#draft');t.style.height='auto';t.style.height=Math.min(74,t.scrollHeight)+'px';
 $('#count').hidden=t.value.length<480;$('#count').textContent=t.value.length+'/600';
}
function controls(){
 $('#send').disabled=!active&&stage!=='ready';
 $('#send span').textContent=active?'停止':stage==='ready'?'发送':stage==='error'?'离线':'准备中';
 $('#send svg').hidden=!!active;
 all('[name=model],#new,#reset,#reconnect,#longTerm,#saveNote,#clearBook,#fromFile,#addNote').forEach(x=>x.disabled=!!active);
 ModelLink.controls();
 notesStatus();
 salonControls();
 $('#feedback').textContent=active?'梵·醺儿正在回复…':failed?'消息未发出，草稿已保留':'连续通话 F8 · 录音 F7 · 重听 F6　·　Enter 发送';
 $('#warning').hidden=!failed;
 $('#warning span').textContent=notice;
 $('#retry').disabled=stage!=='ready';
}
function status(state,count){
 stage=state;document.body.dataset.status=state;
 const n=prefs.model==='4b'?'4B':'1.7B';
 const api=ModelLink.selected(),noLocal=!api&&!ModelLink.hasLocal();
 const copy=api?({loading:'检查接口配置…',ready:'API · '+ModelLink.label(api.modelId),error:'API 配置失效 · 点击设置',offline:'服务已关闭'}[state]):
  noLocal?({loading:'正在检查接口配置…',ready:'未配置对话模型 · 点击设置',error:'未配置对话模型 · 点击设置',offline:'服务已关闭'}[state]):
  ({loading:'正在加载 Qwen3 '+n+'…',ready:'本地在线 · Qwen3 '+n,error:'模型不可用 · 点击设置',offline:'服务已关闭'}[state]);
 $('#connection span').textContent=copy;
 $('#connection').title=api?'当前接口 '+api.baseUrl+' · '+api.modelId:'查看对话模型设置';
 $('#modelState').textContent=copy+(count!=null?'　·　'+count+'/56 GIF':'');
 controls()
}
async function poll(){
 clearTimeout(statusTimer);
 if(!alive)return;
 const version=++pollEpoch;
 try{
  if(ModelLink.selected()){
   const valid=await ModelLink.valid();
   if(alive&&version===pollEpoch){
    status(valid?'ready':'error');
    statusTimer=setTimeout(poll,20000)
   }
   return
  }
  const r=await fetch('/api/status',{cache:'no-store'});if(!r.ok)throw Error();
  const s=await r.json();
  if(!alive||version!==pollEpoch)return;
  if(!ModelLink.hasLocal()){status(s.state==='offline'?'offline':'error',s.gifs);statusTimer=setTimeout(poll,20000);return}
   if(s.model===prefs.model&&s.state==='ready'){
    status('ready',s.gifs);
    if(s.device&&s.device!=='CPU')$('#connection span').textContent+=' · GPU';
    $('#modelState').textContent+=' · '+(s.device==='CPU'?'CPU':s.device+' · Vulkan')
   }
  else if(s.state==='error')status('error',s.gifs);
  else if(s.state==='idle'||(s.state==='ready'&&s.model!==prefs.model))status(Date.now()<warmUntil?'loading':'error',s.gifs);
  else status('loading',s.gifs);
 }catch{if(alive&&version===pollEpoch)status('error')}
 if(alive&&version===pollEpoch)statusTimer=setTimeout(poll,stage==='loading'?750:20000);
}
async function warm(){
 if(active||!alive)return;
 clearTimeout(statusTimer);++pollEpoch;warmUntil=Date.now()+75000;status('loading');
 if(ModelLink.selected()||!ModelLink.hasLocal())return poll();
 try{
  const r=await post('warm',{model:prefs.model,language:prefs.language});
  if(r.status===403){location.reload();return}
  if(!r.ok)throw Error();
  await new Promise(resolve=>setTimeout(resolve,420));await poll();
 }catch{status('error');say('请重新运行「启动失乐园后」，再刷新此页。')}
}
async function submit(spoken){
 if(active||stage!=='ready'||!catalog||$('#confirm').open)return;
 const input=$('#draft'),body=typeof spoken==='string'?spoken:input.value.trim();
 if(!body){input.focus();return}
 Voice.stop();interruptAside();touch();
 const request=Warmth.forgetQuery(body);
 if(request!==null){forgetInChat(request,input);return}
 const local=Voice.cues(body),at=Date.now();
 const revisedPlan=shareNotes()&&!Mind.avoid.test(local)&&Life.preview(soul,local,at);
 const correction=!!revisedPlan||canRemember()&&Mind.revision(Mind.rows,local).size>0;
 const lastSide=!correction&&last().turn!==prefs.since?Warmth.freshAside(messages.at(-1),at):'';
 const ctrl=new AbortController(), id=crypto.randomUUID();
 const run=active={id,ctrl,body,sent:performance.now(),apiTurn:ModelLink.turn()};
 const timeout=setTimeout(()=>{run.timedOut=true;ctrl.abort();post('cancel',{id}).catch(()=>{})},125000);
 failed=false;notice='';partial='';input.value='';fit();
 messages.push({role:'user',content:body,at});
 const recent=Warmth.context(messages,prefs.since,correction,at);
 let situation;
 let mood='',subtitle='',complete=false;
 redraw();controls();input.focus();
 try{
  const search=shareNotes()?Recall.query(body,ctrl.signal):Promise.resolve();
  const vec=prefs.language==='ja'&&prefs.flow!=='whole'&&prefs.speak&&!/记得|记不记|上次|之前|覚えて|この前|前回|好きな|还记|我叫|生日/.test(body)
   ?await Promise.race([search,new Promise(ok=>setTimeout(ok,360))]):await search;
 if(ctrl.signal.aborted)throw Error();
 situation=cues(local,recent,vec,revisedPlan);
 const trace=recent.slice(-6,-1);
 const previousFace=recent.length>1||lastSide?lastClip:33;
 const feel=(mood='',reply='')=>Life.shade(soul,local,resolveReaction(local,mood,reply,previousFace,trace,situation.noDrink),Date.now());
 const suggested=feel();
 Acting.waitFor(run,suggested===39?39:34);
  const cue=prefs.motion&&!prefs.still?suggested:catalog[suggested].face;
  const scene={...sceneFor(local,lastSide,revisedPlan),language:prefs.language};
  const arrival=canRemember()&&Rhythm.returning(body)&&Rhythm.arrival(soul,Mind.rows,at);
  if(arrival&&shareNotes()){
   scene.carry=arrival.key;
   scene.mood=Life.feelings[arrival.m][0];
   scene.tone='对方刚回来。只参考这句招呼的意思，自然欢迎，不追问离开原因。'+arrival.line;
   scene.last=''
  }
  situation.thread=scene.thread;
  const r=await post('chat',{id,model:prefs.model,messages:recent,cue,memory:situation.memory,scene},ctrl.signal);
  if(!r.ok)throw Error(r.status===403?'服务已重启，请刷新页面。':'请求未送达，请重试。');
  const reader=r.body.getReader(),dec=new TextDecoder();let rest='';
  while(true){
   const chunk=await reader.read();
   if(chunk.done)break;
   rest+=dec.decode(chunk.value,{stream:true});
   const lines=rest.split('\n');rest=lines.pop();
   for(const raw of lines){
    if(!raw.trim())continue;
    const item=JSON.parse(raw);
    if(item.error)throw Error(item.error);
    if('mood' in item){
     mood=item.mood;
     const early=feel(mood);
     Acting.waitFor(run,catalog[early]?.face||33);
    }
    if(item.text)stream(item.text);
    if(item.speech&&!run.barged)Voice.prepare(item.speech,mood,feel(mood),run,item.early);
    if(item.subtitle)subtitle=item.subtitle;
    if(item.done)complete=true;
   }
  }
  if(ctrl.signal.aborted||!complete||!partial.trim())throw Error('回复没有完成。');
  const reaction=feel(mood,subtitle||partial);
  run.committed=true;
  lastClip=reaction;messages.push({role:'assistant',content:partial.trim(),subtitle,mood,reaction,turn:id,at,correction});
  if(run.apiTurn)last().apiTurn=run.apiTurn;
  messages=limitHistory(messages);
  if(!run.spoken||!Voice.busy())pose(reaction,!Voice.enabled());
  save();
  clearTimeout(timeout);
  commitRecall(situation);
  const learned=arrival||Rhythm.goodnight(body)?[]:await learnTurn(Voice.cues(body,true),subtitle||partial.trim(),id);
  try{lived(body,reaction,id,learned||[],arrival&&shareNotes()?arrival:null)}catch(err){console.error(err);say('记忆簿暂时无法更新。')}
 }catch(e){
  if(!run.committed)messages.pop();
  if(run.barged){failed=false;notice='';if(!Voice.listening())pose(lastClip,false);return}
  if(!input.value)input.value=body;
  else if(input.value!==body){input.value=(body+'\n'+input.value).slice(0,600)}
  failed=true;
  notice=run.timedOut?'等待过久，请重试。':ctrl.signal.aborted?'已停止，未写入本轮对话。':e.name==='TypeError'?'连接中断，请检查本地服务。':e.message;
  pose(last().reaction,false);fit();poll();
 }finally{
  Acting.cancel();clearTimeout(timeout);active=null;partial='';controls();redraw();touch();
  if(complete&&!failed&&!run.barged)Voice.auto(last(),run);
  else {Voice.discard();if(run.spoken)Voice.stop()}
 }
}
function stop(){
 if(!active)return;
  const {ctrl,id}=active;Voice.discard();Voice.stop();post('cancel',{id}).catch(()=>{});ctrl.abort();
}
function view(n){
 const t=catalog[n];
 $('#audition').dataset.id=n;
 const pic=$('#sample');
 pic.onerror=()=>{pic.alt='这张动图未找到'};pic.src=path(n);
 const detail=$('#detail');detail.textContent='#'+String(n).padStart(2,'0')+'　'+t.name+'　·　'+t.ms/1000+' 秒';
 const sub=document.createElement('small');sub.textContent='试着聊一句「'+t.hint+'」';
 detail.append(sub);
 all('#grid button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.id===n));
}
function group(kind,n){
 all('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',kind===b.dataset.kind));
 const g=$('#grid');g.replaceChildren();
 const items=Object.values(catalog).filter(x=>x.kind===kind);
 for(const t of items){
  const b=document.createElement('button');b.dataset.id=t.id;
  const a=document.createElement('small');a.textContent=String(t.id).padStart(2,'0');
  b.append(a,document.createTextNode(t.name));b.onclick=()=>view(t.id);g.append(b)
 }
 g.scrollTop=0;view(n||items[0].id)
}
function panel(which){
 if(!catalog)return;
 const d=$('#drawer');
 all('#drawer section').forEach(s=>s.hidden=s.id!==which);
 $('.drawerTop h2').textContent=({pages:'梵的小酒本',ritual:'桌边时光',journal:'记忆簿',ourStory:'我们的故事',history:'聊天记录',prefs:'设置',gallery:'表情图鉴　/　56'})[which];
 if(which==='pages')openDiary();
 if(which==='ritual'||which==='prefs')salonControls();
 if(which==='prefs')$('#prefs').scrollTop=0;
 if(!d.open)d.showModal();
 if(which==='journal'){showBook();if(memoryOK)Mind.reload().then(showBook)}
 if(which==='history'){redraw();bottom($('#transcript'))}
 if(which==='gallery')group(catalog[lastClip].kind,lastClip);
 else $('#sample').removeAttribute('src');
}
function ask(title,message,fn){
 const d=$('#confirm');$('#confirm h2').textContent=title;$('#confirm p').textContent=message;
 $('#yes').onclick=()=>{d.close();fn()};$('#no').onclick=()=>d.close();d.showModal()
}
function reset(){
 if(active)return;
 ask('开始新对话？','本次聊天记录会清空。记忆簿里的称呼、偏好和往事会保留。',()=>{
  Voice.stop();interruptAside();$('#drawer').close();messages=[];failed=false;lastClip=33;prefs.since='';freshGreeting();$('#draft').value='';fit();
  clearRecall();save();redraw();pose(hello.reaction||33,false);controls();$('#draft').focus()
 })
}
function lights(){
 document.documentElement.style.setProperty('--dim',Number(prefs.light)/100);
 $('#light').value=prefs.light;$('#light + output').textContent=prefs.light+'%';
}
function hide(value){
 document.body.classList.toggle('clean',value);$('#restore').hidden=!value;
 Floating.layout();
}
async function main(){
 catalog=await (await fetch('/catalog.json')).json();setupBook();await bootBook();setupSalon();freshGreeting();Voice.setup();Floating.init();await ModelLink.init();
 all('button[data-mode]').forEach(b=>b.onclick=()=>mode(b.dataset.mode));
 all('[data-panel]').forEach(b=>b.onclick=()=>panel(b.dataset.panel));
 all('[data-focus]').forEach(b=>b.onclick=()=>$('#draft').focus());
 all('[data-kind]').forEach(b=>b.onclick=()=>group(b.dataset.kind));
 $('[data-close]').onclick=()=>$('#drawer').close();
 $('#drawer').onclose=()=>{$('#sample').removeAttribute('src');$('#history').hidden=true;$('#transcript').replaceChildren()};
 $('#drawer').onclick=e=>{if(e.target===$('#drawer')&&e.clientX<$('#drawer').getBoundingClientRect().left)$('#drawer').close()};
 $('#editor').onsubmit=e=>{e.preventDefault();if(active)stop();else if(stage==='error')warm();else submit()};
 $('#draft').oninput=()=>{fit();if(failed){failed=false;controls()}};
 $('#draft').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!active)submit()}
 };
 $('#retry').onclick=submit;$('#reconnect').onclick=warm;
 $('#screen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen().catch(()=>say('此窗口无法全屏'))};
 $('#hide').onclick=()=>hide(true);$('#restore').onclick=()=>hide(false);
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#restore').hidden)hide(false)});
 $('#new').onclick=$('#reset').onclick=reset;
 $('#download').onclick=()=>{
  const text=[hello,...messages].map(m=>(m.role==='user'?'我':'梵·醺儿')+'　'+m.content+(m.subtitle?'\r\n'+m.subtitle:'')).join('\r\n\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}));a.download='失乐园后-'+Date.now()+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 all('[name=model]').forEach(b=>{b.checked=b.value===prefs.model;b.onchange=()=>{if(!ModelLink.selected())ModelLink.local()}});
 $('#light').oninput=e=>{prefs.light=e.target.value;lights();save()};
 const motionControls=()=>{$('#motion').disabled=prefs.still;$('#ambient').disabled=prefs.still||!prefs.motion;Acting.layout()};
 for(const k of ['still','motion','remember','ambient']){
  const b=$('#'+k);b.checked=prefs[k];
  b.onchange=()=>{prefs[k]=b.checked;save();if(k==='still'||k==='motion')pose(lastClip,false);redraw();controls();motionControls()}
 }
 Acting.init();motionControls();
 $('#exit').onclick=()=>ask('关闭本地服务？','当前回复将停止，模型会释放内存。下次运行启动文件即可重新聊天。',async()=>{
  if(active)stop();Voice.stop();Sound.close();interruptAside();alive=false;clearTimeout(statusTimer);
  try{await post('exit')}catch{}
  $('#drawer').close();status('offline');say('服务已关闭。重新运行「启动失乐园后」即可继续。')
 });
 tick();setInterval(tick,30000);addEventListener('resize',fit);
 lights();mode(prefs.mode);lastClip=last().reaction||33;pose(lastClip,false);redraw();controls();warm();setTimeout(Recall.index,900);
 if(!ModelLink.hasLocal()&&!ModelLink.selected())say('本版本未附带本地对话模型，请点击左下角接入 API')
}
main().catch(e=>{console.error(e);say('页面加载失败，请用启动文件重新打开。')})
