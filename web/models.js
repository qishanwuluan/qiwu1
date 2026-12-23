'use strict';
// The browser keeps an activation receipt only. The key travels to the local
// service on explicit setup actions, never with a message or a settings export.
const ModelLink=(()=>{
 const selectionKey='pandemonium.v16.connection';
 const blank=()=>({baseUrl:'',modelId:'',hasKey:false,stream:true,revision:'',shareMemory:false});
 let saved=blank(),session=null,busy=false,keep=false,revoked=false;
 let localList=[],localKnown=false; // 轻量版未附带本机对话模型时，localList 为空数组
 const hasLocal=()=>!localKnown||localList.length>0;
 function paintLocal(){
  const on=hasLocal();
  $('#models').classList.toggle('noLocal',!on);
  const note=$('#liteNote');if(note)note.hidden=on;
  for(const radio of all('[name=model]')){
   const present=!localKnown||localList.includes(radio.value);
   radio.disabled=!present;
   const box=radio.closest('label');if(box)box.hidden=!present
  }
 }
 const selected=()=>session?saved:null;
 const label=id=>/^(?:[a-z]:[\\/]|\/|\\\\)/i.test(id)?id.split(/[\\/]/).at(-1)||id:id;
 const turn=()=>session?.turn;
 const background=()=>!!(session?.background&&saved.shareMemory);
 const result=(message,kind='')=>{
  $('#apiStatus').textContent=message;$('#apiStatus').dataset.kind=kind
 };
 const route=body=>{
  if(!session)return body;
  if(revoked)throw Error('已在其他窗口更改模型，请先刷新或选择本机模型。');
  const scene=body.scene||{},job=scene.job;
  // Local dubbing can contain private asides, including a remembered nickname.
  if(job&&(!background()||!['diary','reach'].includes(job)))return body;
  let history=body.messages;
  if(!job&&session.history!=='recent'){
   let start=history.length-1;
   if(session.history==='session'){
    // A marker belongs to a completed pair, not to its raw prompt. This
    // prevents an old local conversation being copied on the first API turn.
    while(start>=2&&history[start-1].apiTurn===session.turn)start-=2
   }
   history=history.slice(start)
  }
  return {model:'api',revision:saved.revision,id:body.id,cue:body.cue,
   messages:history.map(({role,content,mood})=>({role,content,mood})),
   memory:saved.shareMemory?body.memory:undefined,background:background(),
   scene:saved.shareMemory?{...scene,last:session.history==='recent'?scene.last:''}:{language:scene.language,quiet:scene.quiet}}
 };
 async function request(action,data={}){
  const r=await post('provider/'+action,data,AbortSignal.timeout(action==='info'?5000:45000));
  if(r.status===403)throw Error('服务已重启，请刷新页面后再试。');
  let answer;
  try{answer=await r.json()}catch{throw Error('未收到接口设置，请检查本地服务。')}
  if(!r.ok||answer.error)throw Error(answer.error||'接口配置不可用，请检查本地服务。');
  return answer
 }
 function persist(){
  try{
   if(session)localStorage.setItem(selectionKey,JSON.stringify(session));
   else localStorage.removeItem(selectionKey)
  }catch{say('浏览器无法保存模型选择，本次切换仅在当前页面生效。')}
 }
 async function valid(){
  const info=await request('info');
  return !revoked&&!!session&&info.revision===session.revision
 }
 function keyHint(){
  $('#apiRelease').hidden=!keep;
  $('#apiKey').placeholder=keep?'已保存，留空沿用。输入新密钥可替换':'无需密钥时留空'
 }
 function share(){
  const on=$('#apiMemory').checked;
  $('#apiBackgroundRow').hidden=!on;
  if(!on)$('#apiBackground').checked=false
 }
 function fill(){
  $('#apiKey').value='';
  $('#apiUrl').value=saved.baseUrl;
  $('#apiModel').value=saved.modelId;
  $('#apiStream').checked=saved.stream;
  $('#apiRemember').checked=!!saved.remember;
  $('#apiMemory').checked=saved.shareMemory;
  $('#apiBackground').checked=background();
  $('#apiHistory').value=session?.history||'session';
  $('#apiChoices').hidden=true;$('#apiChoices').replaceChildren();
  keep=saved.hasKey;keyHint();share()
 }
 function controls(){
  for(const field of all('#models input,#models select,#models button:not(#jumpVoice)'))
   field.disabled=!!active||busy||!alive||(field.name==='model'&&!hasLocal());
  $('#localApply').hidden=!session;
  $('#reconnect').hidden=!!session;
  $('#apiApply').textContent=session?'更新并启用':'启用 API';
  $('#models').classList.toggle('usingApi',!!session)
 }
 function settings(){
  const baseUrl=$('#apiUrl').value.trim(), key=$('#apiKey').value.trim();
  return {baseUrl,modelId:$('#apiModel').value.trim(),key,
   keepKey:!!(keep&&!key&&baseUrl===saved.baseUrl),
   stream:$('#apiStream').checked,remember:$('#apiRemember').checked,
   shareMemory:$('#apiMemory').checked,revision:saved.revision||undefined}
 }
 function idle(){
  if(active||busy||!alive)return false;
  if(HandsFree.on()||$('#mic').classList.contains('recording')){
   result('请先结束通话或录音，再切换模型。','error');return false
  }
  return true
 }
 function local(){
  if(!hasLocal()){result('本版本未附带本地对话模型，请接入外部 API。','error');return}
  if(!idle())return;
  Voice.discard();Voice.stop();interruptAside();
  session=null;revoked=false;persist();
  prefs.model=$('[name=model]:checked')?.value||'4b';save();
  result('使用本机模型。'+(saved.modelId?'接口配置已保留。':''));
  controls();warm()
 }
 async function act(action){
  if(!idle())return;
  const data=settings();
  if(action!=='forget'&&(!data.baseUrl||(!data.modelId&&action!=='list'))){
   const input=!data.baseUrl?'#apiUrl':'#apiModel';
   result(!data.baseUrl?'请先填写服务地址。':'请填写或选择模型 ID。','error');$(input).focus();return
  }
  const switching=action==='save'||action==='forget';
  if(switching){Voice.discard();Voice.stop();interruptAside()}
  busy=true;controls();
  if(switching){clearTimeout(statusTimer);++pollEpoch;status('loading')}
  result(({test:'正在测试模型…',list:'正在获取模型列表…',save:'正在应用配置…',forget:'正在清除配置…'})[action]);
  const start=performance.now();
  try{
   const answer=await request(action,action==='forget'?{revision:data.revision}:data);
   if(action==='list'){
    const list=$('#apiChoices'),ids=answer.models||[];
    list.replaceChildren(new Option('选择模型（'+ids.length+'）',''));
    for(const id of ids)list.add(new Option(label(id),id));
    list.hidden=!ids.length;
    if(ids.length===1&&!data.modelId)$('#apiModel').value=ids[0];
    result(ids.length?'已获取 '+ids.length+' 个模型，选择对话模型后可测试。':'没有列出模型，请手动填写 ID。')
   }else if(action==='test'){
    result('连接成功 · '+((performance.now()-start)/1000).toFixed(2)+' 秒。'+(session?'修改配置后请重新启用。':'可点击「启用 API」。'),'good')
   }else{
    saved=answer;revoked=false;
    if(action==='save'){
     session={revision:saved.revision,turn:crypto.randomUUID(),history:$('#apiHistory').value,
      background:!!(saved.shareMemory&&$('#apiBackground').checked)};
     result('已启用 '+label(saved.modelId)+'。'+(saved.remember?'配置已加密保存。':'退出本地服务后配置失效。'),'good')
    }else{
     session=null;result('接口配置和密钥已清除，已切回本机。','good')
    }
    fill();persist()
   }
  }catch(e){
   result(e.name==='TimeoutError'?'连接超时，请检查地址和服务状态。':e.name==='TypeError'?'无法连接本地服务，请重新启动。':e.message,'error')
  }finally{
   busy=false;controls();
   if(switching)warm()
  }
 }
 async function init(){
  try{
   const st=await (await fetch('/api/status',{cache:'no-store'})).json();
   if(Array.isArray(st.local)){localList=st.local;localKnown=true}
  }catch{}
  paintLocal();
  $('#apiApply').onclick=()=>act('save');
  $('#apiList').onclick=()=>act('list');
  $('#apiTest').onclick=()=>act('test');
  $('#localApply').onclick=local;
  $('#apiForget').onclick=()=>ask('清除接口配置？','将删除当前服务保存的地址、模型和密钥并切回本机。聊天记录会保留。',()=>act('forget'));
  $('#apiRelease').onclick=()=>{keep=false;$('#apiKey').value='';keyHint();result('本次将不沿用密钥。启用后生效。')};
  $('#jumpVoice').onclick=()=>$('#prefs .voicePrefs').scrollIntoView({block:'start'});
  $('#apiChoices').onchange=e=>{if(e.target.value)$('#apiModel').value=e.target.value};
  $('#apiMemory').onchange=share;
  $('#apiPanel').addEventListener('input',()=>{
   if(!busy)result('修改尚未启用。测试连接会向所填地址发送一次简短请求。')
  });
  $('#apiUrl').oninput=()=>{
   keep=false;$('#apiKey').value='';keyHint();$('#apiChoices').hidden=true;$('#apiChoices').replaceChildren();
   // A different destination must never inherit permission to send old messages.
   $('#apiMemory').checked=false;$('#apiRemember').checked=false;share();
   $('#apiHistory').value='session'
  };
  $('#apiPreset').onchange=e=>{
   if(!e.target.value)return;
   $('#apiUrl').value=e.target.value;$('#apiUrl').oninput();$('#apiModel').value='';e.target.value='';
   result('已填入本机地址。启动对应模型服务后可获取列表。')
  };
  $('#drawer').addEventListener('close',()=>{$('#apiKey').value=''});
  addEventListener('storage',event=>{
   if((event.key!==selectionKey&&event.key!==null)||!session)return;
   if(load(selectionKey,null)?.revision===session.revision)return;
   revoked=true;interruptAside();
   if(active)stop();
   HandsFree.end();Voice.stop();
   result('其他窗口已更改模型。本页已暂停发送，请刷新或切回本机。','error');
   if(alive)status('error')
  });
  const prior=load(selectionKey,null);
  try{
   saved=await request('info');
   if(saved.modelId&&prior?.revision===saved.revision&&prior.turn){
    session=prior;result('正在使用 '+label(saved.modelId)+'。','good')
   }else if(saved.warning)result(saved.warning,'error');
   else if(prior)result('上次接口配置已失效，已切回本机。');
   else if(saved.modelId)result('已保留配置，点击「启用 API」后才会使用。')
  }catch{result('暂时无法读取接口配置，使用本机模型。','error')}
  if(!hasLocal()&&!session&&!saved.modelId)result('本版本未附带本地对话模型，请填写服务地址、密钥和模型名称后启用。');
  fill();controls()
 }
 return {init,route,valid,selected,background,turn,local,controls,label,hasLocal}
})();
