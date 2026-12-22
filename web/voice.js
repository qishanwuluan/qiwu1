'use strict';
const Voice=(()=>{
 let ctx,gameCels,task,worklet,preload,pending,output,recognizer;
 let deviceLabel='',listener=null;
 // The active capture owns this transient expression. It never writes a
 // conversation item, queues a sound or changes the saved reaction.
 function attend(source,on){
  if(!on){
   if(!listener||listener.source!==source)return;
   const {before}=listener;listener=null;
   $('#room').classList.remove('listening');
   if(faceId===34&&before!==34&&task?.kind!=='output')pose(before,false);
   return
  }
  if(listener||!alive||!catalog||prefs.still||!prefs.motion||task?.kind==='output')return;
  const before=active?.barged?(catalog[lastClip]?.face||33):faceId;
  listener={source,before};
  $('#room').classList.add('listening');
  pose(34,false)
 }
 function releaseListener(){if(listener)attend(listener.source,false)}
 function warmMic(){
  if(!recognizer)recognizer=post('warmmic',{id:uid()}).then(r=>{
   if(!r.ok)recognizer=null
  }).catch(()=>{recognizer=null});
  return recognizer
 }
 const cache=new Map();
 let cacheBytes=0;
 function remember(key,buffer){
  if(cache.has(key))return;
  cache.set(key,buffer);cacheBytes+=buffer.length*4;
  while(cache.size>18||cacheBytes>12582912){
   const old=cache.keys().next().value;cacheBytes-=cache.get(old).length*4;cache.delete(old)
  }
 }
 function tone(mood,reaction){
  const f=catalog[reaction]?.face;
  if(f===39&&mood!=='气声')return '心疼';
  if(['撒娇','轻笑','坏笑','气声'].includes(mood))return mood;
  // A compatible model may omit the tone tag. Use the already selected
  // face to choose among the local voice profiles in that case.
  return ({44:'困倦',48:'庆祝'})[f]||mood||
    ({35:'温柔',36:'坏笑',37:'微醺',38:'开心',40:'惊讶',41:'失落',46:'害羞',47:'惊讶'})[f]||'微笑'
 }
 function discard(){
  const job=pending;pending=null;
  if(!job)return;
  job.ctrl.abort();post('silence',{id:job.id}).catch(()=>{})
 }
 function prepare(text,mood,reaction,run,early){
  if(!enabled()||!alive||!jp(text)||text.length>90)return;
  const turn=run.id;
  discard();
  const m=tone(mood,reaction),stream=prefs.flow!=='whole',key=[stream,m,text].join('|');
  if(cache.has(key))return;
  const job=pending={id:uid(),key,text,turn,stream,ctrl:new AbortController(),time:performance.now()};
  job.data=post('speak',{id:job.id,text,mood:m,stream},job.ctrl.signal).catch(()=>null)
  // The translation arrives after the first Japanese phrase. Keep preparing
  // its audio immediately, but wait for the matching text in translation mode.
  if(early&&stream&&!(prefs.floating&&prefs.floatLanguage==='zh')){
   run.spoken=text;
   speak({content:text,mood,reaction,turn},run)
  }
 }
 const jp=t=>/[ぁ-んァ-ヶ]/.test(t);
 const uid=()=>crypto.randomUUID();
 function cues(t,remember=false){
  if(!jp(t)&&!t.includes('乾杯'))return t;
  const hints=[
   [/乾杯|かんぱい/,'干杯'],[/ただいま/,'我回来啦'],[/こんばんは|こんにちは|おはよう/,'你好'],
   [/おやすみ|もう寝/,'晚安'],[/つらい|辛い|疲れ|へとへと|しんどい|寂し|悲し|落ち込|泣き|慰め/,'好累，安慰我'],
   [/話を聞い|聞いてほしい|聞いてくれるだけ/,'先听我说，别问'],[/飲まない|飲めない|飲みたくない|禁酒|ノンアル|お茶で|運転/,'不喝酒'],
   [/嬉し|うれし|やった|最高/,'太棒了'],[/ありがとう/,'谢谢'],[/大好きだよ|君が好き|愛してる|可愛い|かわいい/,'你好可爱'],
   [/内緒|秘密/,'悄悄话'],[/緊張/,'紧张'],[/酔っちゃ/,'微醺'],[/覚えて|覚えてる/,'还记得我'],
   [/一昨日/,'前天'],[/(?<!一)昨日/,'昨天'],[/気持ち|気分/,'心情'],
   [/私の名前|僕の名前|なんて呼/,'我的名字'],[/好きな飲み物/,'我最喜欢喝什么']
  ].filter(([r])=>r.test(t)).map(([,s])=>s);
  const info=[];
  for(let part of t.split(/[、。！!？?\n]/)){
   part=part.trim().replace(/^(?:えっと|あのね)/,'');
   const a=part.match(/^(?:(?:私|僕|俺|わたし|ぼく)の名前は|名前は)(.{1,12}?)(?:です|だよ|だ)?$/);
   const b=part.match(/^(?:(?:私|僕|俺|わたし|ぼく)は)?(.{1,18}?)が(大好き|好き|嫌い)(?:です|だよ|なの|だ)?$/);
   if(a&&!/何|なん|覚えて|なに/.test(a[1]))info.push('我叫'+a[1]);
   if(b&&!/あなた|ファム|君|何|なに/.test(b[1]))info.push((b[2]==='嫌い'?'我不喜欢':'我喜欢')+b[1])
  }
  if(remember){
   if(/内緒|秘密|覚えないで|記録しないで|保存しないで/.test(t))return '';
   if(!info.length&&Warmth.marker(t)&&!/誰|[？?]|ですか|かな$|彼女|友達|あなた|ファム/.test(t))return '今天我说过「'+t+'」';
   if(/(?:ずっと|普段|一切|体質的に|もう).{0,10}(?:飲まない|飲めない)|禁酒中|アルコールアレルギー/.test(t))info.push('我不喝酒');
   return [...info,t].join('。')
  }
  return [...info,t,...hints].join('。')
 }
 function greeting(m){
  delete m.subtitle;
  if(prefs.language!=='ja')return;
  const source=m.content;
  if(m.welcome){m.content=m.welcome;m.subtitle=source;return}
  const simple=/^亲爱的，那晚选杯子/.test(source);
  if(simple){
   m.content='あの夜、わざと私をドキドキさせたでしょ？';
   m.subtitle='那晚选杯子的时候，你是故意让我紧张的吧？'
  }else if(source.includes('没收走你的杯子')){
   m.content='グラスを片付けなかっただけ。ずっと待ってたわけじゃないからね？';
   m.subtitle=source
  }else if(source.includes('你想说的时候')){
   m.content='ここにいるよ。話したくなったら、聞かせてね。';m.subtitle=source
  }else if(source.includes('老位置')){
   m.content='いつもの席、空けておいたよ。今日はどんな話？';m.subtitle=source
  }else if(source.includes('猜杯子')){
   m.content='こっちに座って。今日はグラス当てはお休みね。';m.subtitle=source
  }else if(source.includes('你又来啦')){
   m.content='また来たの？ もう、さっきのことでからかわないでよ。';m.subtitle=source
  }
 }
 function localize(item){
  if(prefs.language!=='ja')return;
  const line=item.content;
  const fixed=[
   ['好啦，今天就打烊','今日はもう店じまい。おやすみ。また明日もここにいるよ。'],
   ['唔……那边是角','んっ、そこはツノだってば。もうちょっと横。そう、そこ。'],
   ['还摸？','ねえ、もう一回、撫でてくれる？'],
   ['第三次了','もう三回目！ 私のルールなら、今度は私の番だよ。'],
   ['……好吧。就再','もう、しょうがないなあ。あと少しだけね。'],
   ['明明是我想','私が慰めるつもりだったのに。まだ手、離さないでね。'],
   ['杯子暖暖的','あったかいね。隣に座ってよ、半分こしよ？'],
   ['我可是酒魔','私、これでも酒の悪魔だよ？ あと少しだけ。笑わないでよ。'],
   ['你给我倒的？那我得慢慢喝。……这杯热茶','私に淹れてくれたの？ このお茶、ゆっくり味わうね。取っちゃだめだよ。'],
   ['碰一下就好。敬你，敬我，敬今天这杯热茶','軽くね。あなたと私と、今日のあったかいお茶に、乾杯！'],
   ['赢了？好，今天','勝ったの？ 今日はあなたが親ね。明日は私だよ。'],
   ['盖好啦','はい、押したよ。今日はお疲れさま。続きは明日考えよ。'],
   ['什么都不用','お祝いなんてなくてもいいよ。今日もここに来てくれたんだもん。'],
   ['嗯，就到这儿','うん、ここまで。一緒にいられたんだもん、いいよ。'],
   ['沙漏走完啦','砂、落ちちゃったね。もう少し静かに座っててもいいな。']
  ];
  const mins=line.match(/^那就坐 (\d+) 分钟/);
  const ja=mins?('じゃあ、'+mins[1]+'分ね。砂時計は私が見るよ。今日はずるしないから。'):fixed.find(([prefix])=>line.startsWith(prefix))?.[1];
  if(ja){item.content=ja;item.subtitle=line.startsWith('还摸？')?'呐，再摸摸我的头，好不好？':line}
 }
 function caption(el,item){
  if(item.subtitle&&prefs.subtitles){
   const s=document.createElement('span');s.className='subtitle';s.lang='zh-CN';
   s.textContent=item.subtitle;el.append(s)
  }
 }
 function audio(){
  if(!ctx){
   try{ctx=new AudioContext({sampleRate:32000,latencyHint:'interactive'})}
   catch{ctx=new AudioContext({latencyHint:'interactive'})}
   output=ctx.createGain();output.connect(ctx.destination)
  }
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  return ctx
 }
 function label(s){$('#voiceState').textContent=s}
 function state(msg='',type=''){
  const list=$('#chat');
  const follow=prefs.mode==='desk'&&$('#audioInfo').hidden===!!msg&&
    list.scrollHeight-list.clientHeight-list.scrollTop<48;
  Sound.duck(type==='mic'?'record':type==='play'?'voice':'idle');
  $('#audioInfo .levels').hidden=!['play','mic'].includes(type);
  $('#audioInfo i').hidden=!$('#audioInfo .levels').hidden;
  $('#audioInfo').hidden=!msg;
  $('#audioInfo span').textContent=msg;
  $('#quiet').textContent=type==='play'?'停止':'取消';
  $('#mic').classList.toggle('recording',type==='mic');
  $('#mic').setAttribute('aria-pressed',String(type==='mic'));
  $('#replay').classList.toggle('live',!!msg&&type!=='mic');
  $('#replay').title=msg?'停止 F6':'重听上一句日语 F6';
  $('#testVoice').textContent=msg?'停止':'试听'
  if(follow)bottom(list)
 }
 function endMic(t){
  attend(t,false);
  clearInterval(t.clock);
  t.stream?.getTracks().forEach(track=>track.stop());
  t.input?.disconnect();t.node?.disconnect();
  if(t.node)t.node.port.onmessage=null
 }
 function stop(natural=false){
  Floating.end(natural===true);
  const t=task;if(!t)return;
  if(t.kind==='output')HandsFree.output(false);
  task=null;t.ctrl.abort();endMic(t);
  if(t.dub)post('cancel',{id:t.id}).catch(()=>{});
  if(t.render)post('silence',{id:t.id}).catch(()=>{});
  const nodes=[...(t.nodes||[])];
  const release=()=>{for(const node of nodes)node.disconnect();t.gain?.disconnect()};
  // A stop in the middle of a voiced sample must not jump straight to zero.
  // The next utterance has a 35 ms lead, so this release cannot overlap it.
  const now=ctx?.currentTime||0,fade=nodes.length&&t.when<=now&&ctx?.state==='running';
  if(fade){
   const gain=t.gain.gain;
   gain.cancelScheduledValues(now);gain.setValueAtTime(gain.value,now);
   gain.linearRampToValueAtTime(0,now+.008)
  }
  for(const node of nodes){node.onended=null;try{node.stop(fade?now+.009:0)}catch{}}
  t.nodes?.clear();if(fade)setTimeout(release,36);else release();
  cancelAnimationFrame(t.raf);t.release?.();
  if(natural!==true&&t.kind==='output'&&t.acted&&!t.preview)pose(lastClip,false);
  if(t.preview){redraw();if(!active)pose(last().reaction||33,false)}
  state()
 }
 function interrupt(){
  interruptAside();discard();stop();
  if(active){
   active.barged=true;
   if(!active.committed){
    active.ctrl.abort();post('cancel',{id:active.id}).catch(()=>{})
   }
  }
 }
 function loadCapture(){
  if(!worklet)worklet=audio().audioWorklet.addModule('/capture.js').catch(e=>{worklet=null;throw e});
  return worklet
 }
 function start(kind){
  stop();touch();
  task={id:uid(),ctrl:new AbortController(),kind};
  return task
 }
 function fail(t,msg){
  if(t!==task)return;
  stop();say(msg);label(msg)
 }
 function pcm(list,rate){
  const raw=new Float32Array(list.reduce((n,x)=>n+x.length,0));
  let cursor=0;
  for(const chunk of list){raw.set(chunk,cursor);cursor+=chunk.length}
  const factor=rate/16000,s=new Int16Array(Math.min(400000,Math.floor(raw.length/factor)));
  for(let i=0;i<s.length;i++){
   const x=i*factor,j=Math.floor(x),w=x-j;
   s[i]=Math.max(-1,Math.min(1,raw[j]*(1-w)+(raw[j+1]||0)*w))*32767
  }
  const bytes=new Uint8Array(s.buffer);
  let b='';for(let k=0;k<bytes.length;k+=8192)b+=String.fromCharCode(...bytes.subarray(k,k+8192));
  return btoa(b)
 }
 async function recognize(t){
  t.kind='recognizing';endMic(t);state('本机识别中…');
  try{
   if(t.list.length*2048<ctx.sampleRate*.28)throw Error();
   const r=await post('listen',{id:t.id,pcm:pcm(t.list,ctx.sampleRate)},t.ctrl.signal);
   t.list=[];
   if(!r.ok)throw Error();
   const {text}=await r.json();
   if(t!==task)return;
   if(!text?.trim())return fail(t,'没有听清，请再说一次。');
   stop();
   const input=$('#draft'),prior=input.value;
   if(prior.length+text.length>600)return say('草稿太长，语音未追加。请先发出草稿。');
   input.value=prior+text;fit();touch();
   if(prefs.autosend&&!prior&&!active&&stage==='ready')submit();
   else input.focus()
  }catch{fail(t,'语音识别失败，请检查麦克风或再试一次。')}
 }
 async function record(){
  if(!alive)return;
  if(HandsFree.on()){HandsFree.end();return}
  if(active)interrupt();
  if(task?.kind==='record')return recognize(task);
  if(['permission','recognizing'].includes(task?.kind))return;
  interruptAside();
  const t=start('permission');state('正在请求麦克风权限…','mic');
  try{
   const a=audio();
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
   if(t!==task){stream.getTracks().forEach(x=>x.stop());return}
   t.stream=stream;
   stream.getAudioTracks()[0]?.addEventListener('ended',()=>{
    if(t===task&&t.kind!=='recognizing')fail(t,'麦克风已断开，请重新录音。')
   });
   warmMic();
   await loadCapture();
   if(t!==task)return;
   t.node=new AudioWorkletNode(a,'night-recorder');t.list=[];
   t.node.onprocessorerror=()=>{if(t===task&&t.kind==='record')fail(t,'采音中断，请重新录音。')};
   const bars=Array.from(all('#audioInfo .levels b'));
   let recent=[],voiceMs=0,quietMs=0,streak=0;
   t.node.port.onmessage=e=>{
    if(t!==task||t.kind!=='record')return;
    t.list.push(e.data);
    let energy=0;
    for(const x of e.data)energy+=x*x;
    const power=Math.sqrt(energy/e.data.length),ms=1000*e.data.length/a.sampleRate;
    recent.unshift(Math.min(1,power*18));if(recent.length>5)recent.pop();
    bars.forEach((b,i)=>b.style.transform='scaleY('+(.16+.84*(recent[i]||0))+')');
    if(power>.012){voiceMs+=ms;streak+=ms;quietMs=0}else{quietMs+=ms;streak=0}
    if(streak>=128)attend(t,true);
    if(quietMs>=400)attend(t,false);
    if(prefs.autoEnd&&voiceMs>=165&&quietMs>=(prefs.flow==='whole'?970:680))recognize(t)
   };
   t.input=a.createMediaStreamSource(stream);
   t.input.connect(t.node);t.node.connect(a.destination);
   t.kind='record';
   const at=performance.now();
   const tick=()=>{
    if(t!==task)return;
    const sec=Math.floor((performance.now()-at)/1000);
    if(sec>=25)return recognize(t);
    state('正在听 · '+sec+' 秒　再按 F7 结束','mic')
   };
   tick();t.clock=setInterval(tick,250)
  }catch{fail(t,'麦克风不可用，请检查浏览器权限。仍可打字聊天。')}
 }
 async function loadCels(){
  const r=await post('cels',{id:uid()});if(!r.ok)return {};
  const entries=await r.json(),clips={};
  for(const [key,[w,h,data]] of Object.entries(entries)){
   const img=new ImageData(Uint8ClampedArray.from(atob(data),x=>x.charCodeAt(0)),w,h);
   clips[key]=await createImageBitmap(img)
  }
  return clips
 }
 async function dub(t,line){
  t.dub=true;state('正在整理日语台词…');
  const res=await post('chat',{id:t.id,model:prefs.model,messages:[{role:'user',content:line}],scene:{job:'dub'}},t.ctrl.signal);
  const rows=(await res.text()).trim().split('\n').map(x=>JSON.parse(x));
  t.dub=false;
  if(!rows.at(-1)?.done)throw Error();
  const text=rows.reverse().find(x=>x.text)?.text;
  if(!text||!jp(text))throw Error();
  return text
 }
 async function speak(item,run,automatic=false){
  if(!alive||(active&&active!==run)||!item)return;
  releaseListener();
  const t=start('output');t.automatic=automatic;
  try{
   const a=audio();
   if(a.state!=='running'){
    await Promise.race([a.resume(),new Promise(ok=>setTimeout(ok,500))]);
    if(task!==t)return;
    if(a.state!=='running')return fail(t,'浏览器暂停了声音，点喇叭即可重听。')
   }
   const text=(jp(item.content)?item.content:await dub(t,item.content)).slice(0,90);
   if(task!==t)return;
   if(text!==item.content&&jp(text)&&!jp(item.content)){
    item.subtitle=item.content;item.content=text;save();redraw()
   }
   const mood=tone(item.mood,item.reaction);
   const stream=prefs.flow!=='whole',key=[stream,mood,text].join('|');
   let buffer=cache.get(key);
   const cels=await Promise.race([gameCels,new Promise(ok=>setTimeout(()=>ok({}),160))]);
   if(task!==t)return;
   const reaction=item.reaction||33,face=LipPlayer.faceFor(catalog[reaction]?.face||33);
   t.turn=item.turn;t.reaction=reaction;
   const canSync=!prefs.still;
   const syncLabel=canSync?(cels['01_A1']?' · 原作口型':' · 基础口型'):' · 静态立绘';
   if(item.preview){
    t.preview=true;
    $('#line').textContent=item.content;caption($('#line'),item)
   }
   t.gain=a.createGain();t.gain.gain.value=prefs.volume/100;
   t.gain.connect(output);
   const mode=HandsFree.on()&&prefs.flow==='auto'?'call':prefs.flow==='auto'?'steady':prefs.flow;
   const timing=()=>{
    if(run?.sent==null||!t.when)return;
    t.delay??=(performance.now()-run.sent)/1000+t.when-a.currentTime;
    const el=$('#voiceTiming');
    el.hidden=false;
    el.textContent='上次发送到起播 '+t.delay.toFixed(2)+' 秒 · '+(t.streaming?
     '流式排程间隙 '+Math.round(1000*t.gaps)+' 毫秒':t.fromCache?'重用完整语音':t.saved?'预制台词':'整句播放')+'（不含录音、转写和设备延迟）'
   };
   const player=VoiceStream.queue(a,t,mode,timeline=>{
    if(t.automatic&&(!prefs.proactive||Rhythm.quiet(prefs,Date.now())||soul.bedtime||soul.hold||
      document.hidden||!document.hasFocus()||$('#draft').value.trim()||document.querySelector('dialog[open]'))){
     stop();return
    }
    if(canSync||item.preview)pose(face,false);
    HandsFree.output(true,text);
    state(t.streaming?'日语 · AI 流式语音':'日语 · AI 合成语音','play');
    label('日语就绪'+deviceLabel+syncLabel);
    timing();
    Floating.begin({...item,mood},text,timeline);
    LipPlayer.run(t,a,timeline,cels,face,reaction,()=>t===task)
   },()=>{
    if(task!==t)return;
    stop(true);
    if(!active&&!t.acted&&!t.preview)pose(t.reaction,false)
   });
   if(buffer){discard();t.fromCache=true;player.whole(buffer);return}
   state(preload?'首次加载日语模型…':stream?'正在合成第一段…':'正在合成日语…');
   let r,started=performance.now();
   if(pending&&pending.turn===item.turn&&pending.key===key){
    const job=pending;pending=null;
    t.id=job.id;t.ctrl=job.ctrl;t.render=true;
    started=job.time;r=await job.data;
    if(task!==t)return
   }else discard();
   const request=stream=>{
    t.render=true;t.id=uid();
    return post('speak',{id:t.id,text,mood,stream},t.ctrl.signal)
   };
   if(!r)r=await request(stream);
   if(task!==t)return;
   if(!r.ok)throw Error('voice response');
   if(r.headers.get('Content-Type')?.includes('ndjson')){
    t.streaming=true;
    try{
     await VoiceStream.read(r,(pcm,last,elapsed,stats)=>{
      if(t!==task)throw Error('cancelled');
      if(stats.device&&deviceLabel!==' · '+stats.device){
       deviceLabel=' · '+stats.device;
       if(t.when)label('日语就绪'+deviceLabel+syncLabel)
      }
      player.push(pcm,last,elapsed??(performance.now()-started)/1000,stats)
     });
     if(task!==t)return;
     t.render=false;timing();remember(key,player.complete());return
    }catch(err){
     if(task!==t)return;
     if(t.when)throw err;
     post('silence',{id:t.id}).catch(()=>{});
     state('切换至整句合成…');t.streaming=false;
     r=await request(false);if(!r.ok)throw err
    }
   }
   const device=r.headers.get('X-Voice-Device');
   t.saved=!device;
   if(device)deviceLabel=' · '+device;
   buffer=await a.decodeAudioData(await r.arrayBuffer());
   if(task!==t)return;
   t.render=false;remember(key,buffer);player.whole(buffer)
  }catch(e){if(t===task)console.warn('语音播放失败',e.name,e.message);fail(t,'日语语音暂不可用，可重试或继续文字聊天。')}
 }
 function replay(){
  if(task)return stop();
  if(!active)speak([...messages].reverse().find(m=>m.role==='assistant')||hello)
 }
 const enabled=()=>prefs.speak&&prefs.language==='ja'&&prefs.volume>0;
 function auto(item,run){
  if(run?.spoken){
   if(task?.turn===item.turn)task.reaction=item.reaction;
   if(!task)discard();
   return
  }
  if(enabled())speak(item,run,!!item.automatic);else discard()
 }
 function setup(){
  Sound.setup();
  HandsFree.setup({interrupt,attend,pcm,audio,bus:()=>output,load:loadCapture,warmMic,enabled,busy:()=>!!task});
  $('#flow').value=prefs.flow;
  const describe=()=>{
   $('#flowInfo').textContent=({
    whole:'整句合成完成后播放，保留换气与停顿。等待略长，通话中仍可随时打断。',
    auto:'根据生成速度多留一段缓冲。电脑繁忙时，短句会等到整句就绪再播放。',
    fast:'尽早播放第一段。显卡或处理器繁忙时可能停顿，建议优先使用整句模式。'
   })[prefs.flow]
  };
  describe();
  $('#flow').onchange=()=>{prefs.flow=$('#flow').value;describe();discard();stop();save()};
  const meter=document.createElement('div');meter.className='levels';meter.hidden=true;
  meter.setAttribute('aria-hidden','true');
  for(let i=0;i<5;i++)meter.append(document.createElement('b'));
  $('#audioInfo').prepend(meter);
  $('#mic').onclick=record;$('#quiet').onclick=stop;$('#replay').onclick=replay;
  const unlock=()=>{if(enabled()&&alive)audio()};
  addEventListener('pointerdown',unlock,{once:true});addEventListener('keydown',unlock,{once:true});
  const previews=[
   {preview:true,content:'おかえり、ダーリン。今日は何を飲む？',subtitle:'欢迎回来，亲爱的。今天想喝什么？',reaction:33,mood:'微笑'},
   {preview:true,content:'今日はもう、頑張らなくてもいいんだよ。',subtitle:'今天就别再勉强自己啦。',reaction:39,mood:'心疼'},
   {preview:true,content:'やった、今日は私の勝ちだね！',subtitle:'太好啦，今天是我赢了吧！',reaction:48,mood:'开心'}
  ];
  $('#testVoice').onclick=()=>task?stop():speak(previews[0]);
  const bank=fetch('/lines.json').then(r=>r.json()).then(rows=>{
   for(const [mood,content,subtitle,reaction] of rows.slice(0,4))previews.push({preview:true,mood,content,subtitle,reaction})
  }).catch(()=>{});
  all('[data-sample]').forEach(b=>b.onclick=async()=>{await bank;speak(previews[+b.dataset.sample])});
  const volume=()=>{$('#volumeNum').textContent=prefs.volume+'%';if(task?.gain)task.gain.gain.value=prefs.volume/100};
  $('#volume').value=prefs.volume;volume();
  $('#volume').oninput=e=>{prefs.volume=+e.target.value;volume();save()};
  $('#language').value=prefs.language;
  $('#language').onchange=e=>{stop();prefs.language=e.target.value;freshGreeting();save();redraw()};
  for(const name of ['subtitles','autosend','speak','autoEnd']){
   const option=$('#'+name);option.checked=prefs[name];
   option.onchange=()=>{prefs[name]=option.checked;if(name==='speak'&&!prefs.speak){discard();stop()}save();redraw()}
  }
  $('#still').addEventListener('change',stop);
  $('#motion').addEventListener('change',releaseListener);
  addEventListener('keydown',e=>{
   if(e.repeat||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.key==='Escape'&&task){e.preventDefault();stop();return}
   if(document.querySelector('dialog[open]'))return;
   if(e.key==='F7'||e.key==='F6'){e.preventDefault();e.key==='F7'?record():replay()}
  });
  addEventListener('pagehide',()=>{discard();stop()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&['record','permission'].includes(task?.kind))stop()});
  gameCels=loadCels().catch(()=>({}));
  if(prefs.speak&&prefs.language==='ja'){
   // Load local ASR weights alongside the other models. This does not
   // request microphone access or open any audio capture device.
   gameCels.then(warmMic);
   label('本机日语引擎加载中…');
   preload=post('warmvoice',{id:uid()}).then(async r=>{
    if(!r.ok)throw Error();
    const info=await r.json();
    deviceLabel=info.vocoder&&info.vocoder!=='CPU'?' · GPU '+(info.precision==='f16'?'FP16':'FP32'):' · CPU';
    return gameCels.then(c=>label('日语就绪'+deviceLabel+(prefs.still?' · 静态立绘':c['01_A1']?' · 原作口型':' · 基础口型')))
   }).catch(()=>label('语音预加载失败，点击试听重试')).finally(()=>preload=null)
  }
 }
 return {setup,prepare,discard,cues,tone,greeting,caption,localize,stop,auto,enabled,hush:()=>{if(task?.automatic)stop()},listening:()=>!!listener,busy:()=>!!task||HandsFree.on()}
})();
