'use strict';
const lifeKey='pandemonium.v16.evenings';
let soul=Life.blank(),leaf=0,interacted=Date.now(),background=null,shownMood='',pendingLeaf='',reflectAt=0,storageWarning=false;
let calendarDay='',blockedLastTick=false;
const diaryOn=()=>!!(canRemember()&&prefs.diary);
function newLeaf(wrote){if(wrote)$('#openPages').classList.add('newLeaf')}
const touch=()=>{interacted=Date.now()};
function persistLife(){
 if(!canRemember())return;
 try{localStorage.setItem(lifeKey,JSON.stringify(soul))}
 catch{if(!storageWarning){storageWarning=true;say('小酒本无法保存，请检查浏览器空间。')}}
}
function readLife(){
 soul=Object.assign(Life.blank(),canRemember()?load(lifeKey,{}):{});
 Life.prune(soul,Mind.rows);
 if(soul.until&&soul.until<Date.now()-Life.hour)soul.until=0;
}
function clearSalon(){interruptAside();soul=Life.blank();pendingLeaf='';localStorage.removeItem(lifeKey)}
function syncSalon(){
 interruptAside();pendingLeaf='';readLife();soul.lines=[];persistLife();salonControls();
 if(canRemember())setTimeout(Recall.index,200);
}
function greetSalon(nick){
 const now=Date.now(),m=Life.mood(soul,now);
 if(!canRemember()||messages.length)return;
 if(soul.bedtime){
  hello.content='灯还亮着。想再坐会儿，跟我说一声就好。';hello.welcome='まだ灯りはついてるよ。もう少しいたいなら、声をかけてね。';
  hello.reaction=44;return
 }
 if(soul.silence||soul.hold||m==='quiet'||Rhythm.quiet(prefs,now))hello.content='……我在。你想说的时候，我再听。';
 else if(m==='care')hello.content=nick+'，这边坐。今天先把猜杯子的事放一放。';
 else if(m==='shy')hello.content='……你又来啦。' + nick+'，刚才那句话可不许再拿来逗我。';
 else if(soul.talk&&Life.date(now)!==Life.date(soul.talk))hello.content=nick+'，给你把老位置留着啦。今天想从哪儿说起？';
 hello.reaction=Life.feelings[m][1]
}
function sceneFor(text='',last='',revisedPlan=null){
 const t=Date.now(),carry=shareNotes()&&Warmth.carry(soul,Mind.rows,text,t)||'';
 const m=carry==='familiar'?'tease':carry||Life.mood(soul,t),tone=Warmth.hint(carry)||Life.feelings[m][2];
 const plan=shareNotes()&&!Mind.avoid.test(text)&&(revisedPlan||Warmth.plan(soul,text,t));
 return {clock:new Date(t).toLocaleString('zh-CN',{month:'long',day:'numeric',weekday:'long',hour:'2-digit',minute:'2-digit',hour12:false}),
  mood:Life.feelings[m][0],tone,carry,quiet:m==='quiet'||Life.hush.test(text),thread:plan?Life.describe(plan,t):'',rescheduled:!!revisedPlan,last,noDrink:canRemember()&&Mind.rows.has('sober')}
}
function lived(body,face,id,learned,arrival=null){
 const now=Date.now();
 const night=Rhythm.goodnight(body);
 if(/别(?:再|来)?打扰|不要(?:再|来)?打扰|别主动|不要主动|話しかけないで/.test(body))soul.hold=true;
 if(night){
  newLeaf(Rhythm.close(soul,now,diaryOn()));pendingLeaf='';
  HandsFree.end('',true)
 }
 Life.speak(soul,night?body:body.replace(/晚安|去睡|睡了|おやすみ/g,''),face,now);
 soul.bedtime=night;
 if(night){soul.silence=true;Life.set(soul,'sleepy',now)}
 if(arrival)newLeaf(Rhythm.arrive(soul,arrival,now,diaryOn()));
 if(soul.hold)soul.silence=true;
 if(canRemember()){
  Life.prune(soul,Mind.rows);
  if(learned.length&&!Mind.avoid.test(body)){
   const page=Life.entry(soul,learned,body,face,id,now);
   if(page){
    if(!prefs.diary)soul.pages.shift();
    else {pendingLeaf=id;reflectAt=now+22000;$('#openPages').classList.add('newLeaf')}
   }
   setTimeout(Recall.index,330)
  }
 }
 persistLife();salonControls();
 if(!$('#pages').hidden)openDiary()
}
function interruptAside(){
 if(!background)return;
 const {ctrl,id}=background;background=null;
 ctrl.abort();post('cancel',{id}).catch(()=>{});salonControls()
}
async function thought(job,source,manual=false){
 if(background||active||stage!=='ready'||!alive||!source)return '';
 const id=crypto.randomUUID(),ctrl=new AbortController();
 const self=background={id,ctrl,manual,job};
 const timeout=setTimeout(()=>ctrl.abort(),70000);
 salonControls();
 try{
  const r=await post('chat',{id,model:prefs.model,cue:35,messages:[{role:'user',content:source.slice(0,180)}],scene:{...sceneFor(),job}},ctrl.signal);
  if(!r.ok)return '';
  const parts=(await r.text()).split('\n').filter(Boolean).map(s=>JSON.parse(s));
  if(background!==self||parts.at(-1)?.done!==true)return '';
  return parts.find(x=>x.text)?.text||''
 }catch{return ''}
 finally{
  clearTimeout(timeout);if(background===self)background=null;salonControls()
 }
}
const sourceOf=p=>p?.refs?.length?Mind.rows.get(p.refs[0].id)?.value||'':'';
function grounded(line,source){
 if(!line||Mind.avoid.test(line))return false;
 const risk=/编辑|绘本|面试|学校|考试|生日|蛋糕|母亲|父亲|朋友|钢琴|书店|昨天|明天|后天|上周|上次|去年|小时候|那年|长发|眼睛|窗台|项链|玫瑰|画稿|稿子|稿纸|小猫|猫咪|稿费|上回|第一次|亲口答应|哭了|[周星期][一二三四五六日天]|\d+/g;
 return (line.match(risk)||[]).every(w=>source.includes(w))
}
async function reflect(p,manual=false){
 const src=sourceOf(p);
 if(!canRemember()||!prefs.diary||!src||background||active||stage!=='ready')return;
 if(pendingLeaf===p.id)pendingLeaf='';
 const line=await thought('diary',src,manual);
 if(!canRemember()||!prefs.diary||!soul.pages.includes(p)||src!==sourceOf(p))return;
 if(grounded(line,src)&&!soul.pages.some(x=>Life.similar(x.thought,line))){
  p.kind=ModelLink.background()?'api':'ai';p.thought=line;persistLife();
  if(!$('#pages').hidden)openDiary(leaf)
 }else if(manual)$('#leafHelp').textContent='这次没写出合适的新句子，原页保留。可以稍后再试。'
}
function openDiary(pos=0){
 $('#openPages').classList.remove('newLeaf');
 const pages=canRemember()?soul.pages:[],n=pages.length;
 leaf=Math.max(0,Math.min(pos,n-1));const p=pages[leaf],src=sourceOf(p);
 $('#leafNumber').textContent=n?'第 '+(n-leaf)+' 页　/　'+n:'卷首';
 $('#leafDate').textContent=p?new Date(p.at).toLocaleString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}):'那一晚　·　万魔殿';
 $('#leafTitle').textContent=p?.title||'最后的两杯';
 $('#leafQuote').textContent=src?'「'+src.slice(0,67)+(src.length>67?'…':'')+'」':'';
 $('#leafQuote').hidden=!src;
 $('#leafThought').textContent=p?.thought||'我把两只杯子推过去的时候，连手都不知道该往哪儿放。那家伙偏偏挑了留下的那一杯。……这页不许偷看。';
 $('#leafMood').textContent=p?Life.feelings[p.m][0]:'扉页';
 $('#newer').disabled=leaf===0;$('#older').disabled=leaf>=n-1;
 $('#pageActions').hidden=!p;
 $('#leafHelp').textContent=!canRemember()?'长期记忆已暂停，旧日记暂时合上。':!p?'聊聊今天发生的小事，或者盖个杯垫章。这里会留下梵的心里话。':
   (({api:'API 随笔',ai:'本地 AI 随笔',stamp:'杯垫札记',closing:'打烊手记',return:'重逢手记',sitting:'陪坐手记'})[p.kind]||'桌边随笔')+'　·　'+(src?'引号里是你的原话或记忆摘录。':'')+'她的感想不会写进你的个人资料。';
 const box=$('#promises');box.replaceChildren();
 for(const plan of soul.plans.filter(x=>Life.currentPlan(x))){
  const row=document.createElement('div');row.className='pendingPlan';
  const part=document.createElement('span');part.textContent=plan.name+'　'+(plan.due?Life.planDate(plan):'改期中')+(plan.asked?' · 已问过':'');
  const stop=document.createElement('button');stop.textContent='不再问';
  stop.onclick=()=>{plan.muted=true;persistLife();openDiary(leaf)};
  row.append(part,stop);box.append(row)
 }
 if(!box.children.length)box.textContent='还没有约定。告诉她「我明天要去面试」，她会挑合适的时候问起。';
 DiaryIndex.render(pages,leaf);calendarDay=Life.date(Date.now());
 salonControls()
}
function routineControls(t,m,left){
 const [hello,phase,line]=Rhythm.slots[Rhythm.slot(t)];
 const canReturn=!!Rhythm.distance(soul,t)&&!left,closed=!!soul.bedtime;
 const status=Rhythm.status(soul,prefs,t),quiet=Rhythm.quiet(prefs,t);
 const badge=$('#dayBadge');
 document.body.dataset.closed=String(closed);
 badge.hidden=!closed&&!quiet&&!soul.hold&&!left;
 badge.textContent=closed?'已打烊':soul.hold?'暂不打扰':left?'安静陪坐':'安静时段';
 $('#phase').textContent=phase;$('#ritClock').textContent=new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
 if(closed){
  $('#affect').textContent='已打烊';$('#feelingText').textContent='有点困';
  $('#affectLine').textContent='「留盏灯给你。想回来，推门就好。」'
 }else if(m==='calm'||m==='sleepy'){
  $('#affect').textContent=hello;$('#affectLine').textContent=line
 }
 const latest=canRemember()&&soul.pages[0];
 $('#jumpLeaf').hidden=!latest;
 if(latest)$('#jumpLeaf').textContent='小酒本　·　'+latest.title+'　›';
 $('#nightAction').textContent=closed?'重新开门':'晚安打烊';
 $('[data-act=talk]').textContent=canReturn&&!closed?'我回来了':'听她开口';
 $('#tableHint').textContent=closed?'暂停主动聊天。点「重新开门」或发一句话就能继续。':
   left?'沙漏还在桌上。打烊时将结束陪坐。':diaryOn()?'晚安后，她会在小酒本留下一页打烊手记。':'日记已暂停，晚安时只收起沙漏。';
 all('[data-seal]').forEach(b=>b.setAttribute('aria-pressed',String(soul.stamped?.label===b.dataset.seal&&Life.date(soul.stamped.at)===Life.date(t))));
 $('#quietHours').checked=!!prefs.quietHours;$('#quietWindow').hidden=!prefs.quietHours;
 for(const id of ['quietFrom','quietTo']){
  const input=$('#'+id);
  if(input!==document.activeElement&&input.value!==prefs[id])input.value=prefs[id]
 }
 $('#quietDays').textContent=prefs.quietFrom===prefs.quietTo?'全天':prefs.quietFrom>prefs.quietTo?'跨天':'当天';
 $('#chimeWait').disabled=!prefs.proactive;
 $('#quietHint').textContent=({off:'主动搭话已关闭。',hours:'安静时段中，暂停主动问候和自动随笔。',sitting:'陪坐中，暂不开口。',hold:'已按你的要求暂停。恢复前她会一直等你开口。',closed:'酒吧已打烊。',silent:'她在安静地等你。',waiting:'她刚说过一句，等你接话。',open:'页面在前台时，空闲 '+prefs.wait+' 分钟后她可以搭话。'})[status];
 $('#resumeChat').hidden=!prefs.proactive||(!soul.hold&&!soul.silence&&!soul.unanswered)||closed;
}
function salonControls(){
 const t=Date.now(),m=Life.mood(soul,t),state=Life.feelings[m];
 const left=soul.paused||Math.max(0,soul.until-t);
 const mmss=String(Math.floor(left/60000)).padStart(2,'0')+':'+String(Math.floor((left%60000)/1000)).padStart(2,'0');
 $('#sitLabel').textContent=left?mmss:'陪坐';$('#clockLeft').textContent=left?mmss:'';
 $('#spans').hidden=!!left;$('#timing').hidden=!left;$('#pauseSit').textContent=soul.paused?'继续':'暂停';
 $('#feelingText').textContent=state[0];$('#affect').textContent=state[0];
 $('#affectLine').textContent=({calm:'「老位置给你留着。坐近点，又不收你钱。」',glad:'「今天这一页，得画颗星才行。」',tease:'「猜猜看，我背后藏着什么？」',shy:'「……不许盯着我看。说你呢！」',care:'「今天就破例，先让你赢一回。」',soft:'「也没什么，就是觉得这样挺好的。」',quiet:'「嗯，慢慢来。我就坐在这儿。」',sleepy:'「哈啊……再让我趴一小会儿。」'})[m];
 $('#lastStamp').textContent=soul.stamped?'最近一枚「'+soul.stamped.label+'」　'+Life.date(soul.stamped.at):'选一枚印章，下次见面再还给你。';
 $('#chime').checked=prefs.proactive;$('#chimeWait').value=String(prefs.wait);
 $('#semantic').checked=prefs.semantic;$('#keepDiary').checked=prefs.diary;
 $('#keepDiary').disabled=!canRemember()||!!active;$('#semantic').disabled=!canRemember()||!!active;
 $('#recallStatus').textContent=!canRemember()?'长期记忆已暂停':!prefs.semantic?'使用本地关键词匹配':({waiting:'有记忆时自动加载中文检索模型',online:'本地中文语义与关键词共同检索',offline:'语义模型暂不可用，已切换到关键词匹配'})[Recall.status];
 routineControls(t,m,left);
 all('[data-seal],[data-min],[data-act],#pauseSit,#endSit,#tear').forEach(b=>b.disabled=!!active||!alive);
 $('#rewrite').disabled=!!active||stage!=='ready'||!!background||!prefs.diary||!sourceOf(soul.pages[leaf]);
 $('#rewrite').textContent=background?.job==='diary'?'正在落笔…':'请她再写一遍';
 if(shownMood&&shownMood!==m&&!active&&m==='calm'&&catalog)pose(33,false);
 shownMood=m
}
function express(line,face,tag,ja='',auto=false){
 if(active||!alive)return;
 const item={role:'assistant',aside:tag,content:line,reaction:face,turn:crypto.randomUUID(),at:Date.now()};
 if(auto)item.automatic=true;
 if(ja&&prefs.language==='ja'){item.content=ja;item.subtitle=line}
 else Voice.localize(item);
 messages.push(item);messages=limitHistory(messages);lastClip=face;
 pose(face,!Voice.enabled());persistLife();save();redraw();salonControls();Voice.auto(item)
}
function closePanel(){if($('#drawer').open)$('#drawer').close()}
function visit(a,t,auto=false){
 newLeaf(Rhythm.arrive(soul,a,t,diaryOn()));
 if(auto)Life.mark(soul,a,t);
 express(a.line,a.face,a.gap==='long'?'久别重逢':a.gap==='back'?'再坐会儿':'重逢',a.ja,auto)
}
function reopen(t){
 soul.visited=t;
 if(soul.bedtime){soul.bedtime=false;soul.silence=!!soul.hold}
}
function seal(label){
 if(active)return;
 const t=Date.now(),good=label==='小小胜利',care=label==='辛苦了';
 interruptAside();touch();reopen(t);
 soul.stamped={label,at:t,seen:false};Life.set(soul,care?'care':good?'glad':'soft',t);
 const line=good?'赢了？好，今天你坐庄。……明天换我哦。':care?'盖好啦。今天够辛苦了，剩下的事明天再想。':'什么都不用庆祝，就为今天也来坐过。';
 if(diaryOn()){
  newLeaf(true);
  soul.pages.unshift({title:label,m:soul.feel,at:t,kind:'stamp',id:crypto.randomUUID(),refs:[],
 thought:good?'今天我主动把赢家的位置让了出去。看到那枚小印子，我比自己赢了还高兴。':care?'盖章的时候我偷偷用力了一点。今天那些难熬的事，就让它们都留在杯垫上吧。':'没发生什么了不得的大事。那家伙还肯在这里坐一会儿，我就想把这样的日子圈起来。'});
 }
 closePanel();express(line,care?35:good?38:26,'杯垫 · '+label)
}
function action(a){
 if(active||!alive)return;
 closePanel();interruptAside();touch();
 const t=Date.now(),key=Life.mood(soul,t);
 if(a==='talk'){reach(true);return}
 if(a==='night'){
  if(soul.bedtime){
   const returning=Rhythm.arrival(soul,Mind.rows,t);
   if(returning)visit(returning,t);
   else{reopen(t);Life.set(soul,'soft',t);express('回来啦。过来坐。',35,'开门','おかえり。こっちに座って。')}
   return
  }
  HandsFree.end();Voice.stop();pendingLeaf='';
  newLeaf(Rhythm.close(soul,t,diaryOn()));
  express('好啦，今天就打烊。……晚安。你明天来的话，我也在。',44,'晚安');return
 }
 reopen(t);
 if(a==='pat'){
  soul.chain=t-(soul.pat||0)<10000?(soul.chain||0)+1:1;soul.pat=t;
  const list=[['唔……那边是角，往旁边一点。对，就这儿。',46],['还摸？说好啦，下一次换我。',28],['第三次了！按我的规矩，这回得让我摸回来。',17],['……好吧。就再一小会儿。',26]];
  const [line,face]=key==='care'?['明明是我想哄你的。……嗯，手先别拿走。',35]:list[(soul.chain-1)%list.length];
  Life.set(soul,face===17?'tease':face===35||face===26?'soft':'shy',t);
  express(line,face,'摸摸头');return
 }
 if(a==='tea'||a==='toast'){
  const fav=canRemember()&&Array.from(Mind.rows.values()).find(r=>r.title==='最爱 · 饮品'&&/茶|乌龙|龙井|白开水|柠檬水/.test(r.value)&&!/酒|醉/.test(r.value));
  const tea=fav?.value||'热茶';
  const lines=['你给我倒的？那我得慢慢喝。……这杯'+tea+'，不许跟我抢。','杯子暖暖的。你也坐下，分你一半。','我可是酒魔呀。……再添一点点，不准笑。'];
  const n=soul.tea||0;soul.tea=n+1;Life.set(soul,'soft',t);
  express(a==='toast'?'碰一下就好。敬你，敬我，敬今天这杯'+tea+'。':lines[n%3],a==='toast'?3:35,a==='toast'?'以茶碰杯':'倒杯茶')
 }
}
function sit(minutes){
 if(active)return;
 const t=Date.now();interruptAside();reopen(t);soul.sitStarted=t;soul.until=t+minutes*Life.minute;soul.paused=0;closePanel();
 express('那就坐 '+minutes+' 分钟。我替你看着沙漏，今天不偷拨。',34,'陪坐开始')
}
function finishSit(early){
 const t=Date.now(),silently=!early&&(!prefs.proactive||soul.hold||soul.silence||soul.bedtime||Rhythm.quiet(prefs,t)||
   document.hidden||!document.hasFocus()||document.body.classList.contains('clean')||Voice.busy()||active||failed||soul.unanswered||
   $('#draft').value.trim()||document.querySelector('dialog[open]')||t-soul.until>30*1000);
 newLeaf(Rhythm.finish(soul,t,diaryOn()&&!early));touch();
 if(silently){persistLife();salonControls();return}
 if(early)closePanel();
 if(!early){soul.unanswered=true;soul.lastReach=t}
 express(early?'嗯，就到这儿。坐多久都算数。':'沙漏走完啦。……其实再安静地坐一会儿，也挺好。',35,'陪坐结束','',!early)
}
function canReach(t){
 return Rhythm.status(soul,prefs,t)==='open'&&Life.allowed(soul,t,{on:prefs.proactive,ready:stage==='ready'&&alive,visible:document.visibilityState==='visible'&&document.hasFocus(),
  busy:!!active||!!background||failed||Voice.busy(),draft:!!$('#draft').value.trim(),panel:!!document.querySelector('dialog[open]'),
  quiet:document.body.classList.contains('clean'),interacted,wait:prefs.wait*Life.minute,cooldown:Math.max(12,prefs.wait)*Life.minute})
}
async function reach(manual=false){
 const now=Date.now();
 if(!manual&&!canReach(now))return;
 let candidate=Life.proposal(soul,now,canRemember()?Mind.rows:null);
 const arrival=canRemember()&&Rhythm.arrival(soul,Mind.rows,now);
 if(arrival&&(manual||arrival.gap!=='back'&&!candidate.plan&&!candidate.birthday)){
  visit(arrival,now,!manual);return
 }
 if(!candidate.plan&&!candidate.stamp&&!candidate.birthday&&['calm','glad','soft','sleepy'].includes(Life.mood(soul,now)))candidate=Rhythm.line(soul,now);
 const old=interacted;
 if(!manual&&!candidate.plan&&!candidate.stamp&&!candidate.birthday&&!['care','quiet','sleepy'].includes(Life.mood(soul,now))){
  const page=canRemember()&&soul.pages.find(x=>now-x.at<6*Life.hour&&x.m!=='care'&&sourceOf(x)&&Mind.rows.get(x.refs[0].id)?.kind==='episode'&&!Mind.rows.get(x.refs[0].id).transient&&
   !Warmth.marker(sourceOf(x))&&!soul.plans.some(p=>p.refs.some(r=>r.id===x.refs[0].id))&&
   !soul.recalled?.some(r=>r.turn===x.refs[0].turn&&now-r.when<6*Life.hour));
  if(page){
   const src=sourceOf(page);
   const line=await thought('reach',src);
   if(old!==interacted||!canReach(Date.now())||!soul.pages.includes(page))return;
   if(grounded(line,src)&&!soul.lines.some(l=>Life.similar(l,line))&&!Life.similar(line,last().content)){
    candidate={line,face:35};Warmth.mark(soul,[page.refs[0]],now)
   }
  }
 }
 if(!manual&&!canReach(Date.now()))return;
 if(manual){reopen(now);soul.silence=!!soul.hold}
 Life.mark(soul,candidate,Date.now());express(candidate.line,candidate.face,manual?'桌边闲聊':'她先开口',candidate.ja,!manual)
}
function enforceQuiet(t){
 const blocked=Rhythm.quiet(prefs,t)||soul.hold||soul.bedtime;
 if(!!blocked!==!!blockedLastTick)touch();
 blockedLastTick=blocked;
 if(blocked||!prefs.proactive||document.hidden||!document.hasFocus()){
  Voice.hush();
  if(background&&!background.manual&&(blocked||background.job==='reach'))interruptAside()
 }
 return blocked
}
async function heartbeat(){
 const now=Date.now();salonControls();
 if(!alive)return;
 const blocked=enforceQuiet(now);
 if(!$('#pages').hidden&&calendarDay!==Life.date(now))openDiary(leaf);
 if(soul.until&&soul.until<=now){finishSit(false);return}
 if(blocked||active||background||document.hidden||!document.hasFocus()||Voice.busy())return;
 if(canReach(now)){await reach();return}
 if(pendingLeaf&&now>reflectAt&&now-interacted>=15000&&stage==='ready'&&!$('#draft').value&&!document.querySelector('dialog[open]')){
  const page=soul.pages.find(p=>p.id===pendingLeaf);if(page)await reflect(page);else pendingLeaf=''
 }
}
function setupSalon(){
 readLife();
 $('#keepDiary').onchange=e=>{prefs.diary=e.target.checked;pendingLeaf='';interruptAside();save();salonControls()};
 function schedule(){
  touch();interruptAside();enforceQuiet(Date.now());save();salonControls()
 }
 $('#chime').onchange=e=>{prefs.proactive=e.target.checked;schedule()};
 $('#quietHours').onchange=e=>{prefs.quietHours=e.target.checked;schedule()};
 for(const key of ['quietFrom','quietTo']){
  const input=$('#'+key);
  input.onchange=()=>{
   if(Rhythm.minutes(input.value)===null){input.value=prefs[key];return}
   prefs[key]=input.value;schedule()
  };
  input.onblur=()=>{if(!input.value)input.value=prefs[key]}
 }
 $('#chimeWait').onchange=e=>{prefs.wait=+e.target.value;save()};
 $('#resumeChat').onclick=()=>{soul.hold=soul.silence=soul.unanswered=false;touch();enforceQuiet(Date.now());persistLife();salonControls()};
 $('#semantic').onchange=e=>{prefs.semantic=e.target.checked;save();salonControls();Recall.index()};
 $('#older').onclick=()=>openDiary(leaf+1);$('#newer').onclick=()=>openDiary(leaf-1);
 $('#rewrite').onclick=()=>reflect(soul.pages[leaf],true);
 $('#tear').onclick=()=>{
  const page=soul.pages[leaf];
  ask('撕下这页日记？','这一页将被删除。原始记忆和约定可在记忆簿中另行管理。',()=>{
   interruptAside();soul.pages=soul.pages.filter(p=>p.id!==page.id);persistLife();openDiary(leaf)
  })
 };
 all('[data-act]').forEach(b=>b.onclick=()=>action(b.dataset.act));
 all('[data-min]').forEach(b=>b.onclick=()=>sit(+b.dataset.min));
 all('[data-seal]').forEach(b=>b.onclick=()=>seal(b.dataset.seal));
 $('#pauseSit').onclick=()=>{
  if(soul.paused){soul.until=Date.now()+soul.paused;soul.paused=0}
  else {soul.paused=Math.max(1,soul.until-Date.now());soul.until=0}
  persistLife();salonControls()
 };
 $('#endSit').onclick=()=>finishSit(true);
 for(const event of ['keydown','input','pointerdown','wheel'])addEventListener(event,()=>{touch();if(background&&!background.manual)interruptAside()},{passive:true});
 document.addEventListener('visibilitychange',()=>{touch();if(document.hidden){Voice.hush();if(!background?.manual)interruptAside()}});
 addEventListener('focus',touch);
 addEventListener('blur',()=>{touch();Voice.hush();if(background?.job==='reach')interruptAside()});
 addEventListener('storage',e=>{if(e.key===lifeKey||e.key===prefsKey){
  if(e.key===prefsKey){
   const next=load(prefsKey,{});
   if(next.bookRevision&&next.bookRevision!==prefs.bookRevision){
    if(active&&!active.committed)stop();
    interruptAside();clearRecall();memoryInfo='';
    for(const item of messages)item.retired=true
   }
   Object.assign(prefs,next);enforceQuiet(Date.now())
  }
  if(memoryOK)Mind.reload().then(()=>{
   readLife();enforceQuiet(Date.now());salonControls();notesStatus();
   if(!$('#pages').hidden)openDiary(leaf);
   if(!$('#journal').hidden)showBook()
  })
 }});
 setInterval(heartbeat,1500);salonControls()
}
