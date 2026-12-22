'use strict';
// Pure time, feeling, diary and invitation rules. Times use the user's local calendar.
const Life=(()=>{
const minute=60000,hour=60*minute;
function date(t){const d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function shift(t,n,h=10){const d=new Date(t);d.setDate(d.getDate()+n);d.setHours(h,0,0,0);return +d}
const feelings={
 calm:['自在',33,'熟悉自然，偶尔开个小玩笑。'],
 shy:['有点害羞',46,'刚被说中心思，有点嘴硬，短短停顿一下。'],
 glad:['眉开眼笑',38,'还替他高兴，顺着好消息聊，别一直庆祝。'],
 soft:['心里暖暖的',35,'有点舍不得打断他。轻声接话，少用问句。'],
 tease:['想使坏',36,'刚想捉弄他，顺他的用词使一点坏。'],
 care:['有点挂心',39,'还挂念他刚才的感受，先听，不追问，不劝酒。'],
 quiet:['安静陪着',34,'只回应眼前的一句，不要主动找话题。'],
 sleepy:['有点困',44,'困了，放轻声音，用短句，别让他熬夜。']
};
function blank(){return {feel:'calm',force:0,at:0,plans:[],pages:[],talk:0,lastReach:0,lines:[],unanswered:false,silence:false,stamped:null,until:0,paused:0,turns:0,chain:0}}
function intensity(s,t){return s.force*Math.exp(-Math.max(0,t-s.at)/((s.feel==='care'?75:s.feel==='shy'?18:45)*minute))}
function mood(s,t=Date.now()){
 if(s.until>t||s.paused)return 'quiet';
 if(intensity(s,t)>.24)return s.feel;
 return new Date(t).getHours()<5?'sleepy':'calm'
}
function set(s,key,t){
 const strength=intensity(s,t);
 s.force=key===s.feel?Math.min(1,strength+.25):.74;s.feel=key;s.at=t
}
const hush=/おやすみ|静かにして|一人にして|話しかけないで|别(?:再)?(?:来)?打扰|不要(?:再)?(?:来)?打扰|让我静|别说话|想静静|想安静|别找我|不要主动|别主动|别问|别再问|先听我说|只想.{0,3}(?:倾诉|安静)|晚安|我去睡|我要睡|先睡了|先走了|回头聊|下次聊|不想聊|不想说|别吵/;
function speak(s,text,face,t){
 s.talk=t;s.unanswered=false;s.turns++;s.chain=0;
 s.silence=hush.test(text)||/自伤|自杀|不想活|想死|自残/.test(text);
 const next=/晚安|去睡|睡了/.test(text)?'sleepy':s.silence?'quiet':[39,41,45].includes(face)?'care':
  [46,28].includes(face)?'shy':[29,38,48,4,1].includes(face)?'glad':
  [36,17,18,50].includes(face)?'tease':[26,35,3].includes(face)?'soft':face===44?'sleepy':'';
 if(next)set(s,next,t);
 else if(s.feel==='quiet'||s.feel==='sleepy'||/换个话题|没事了|好多了/.test(text))set(s,'calm',t);
 else if(/^(嗯|哦|唔|好吧)[。…！!]*$/.test(text)===false)s.force*=.84
}
function shade(s,text,id,t){
 if(id!==33||/[吗?？]|怎么|什么|记得|高兴|喜欢|难过/.test(text))return id;
 return feelings[mood(s,t)][1]
}
// Keep calendar arithmetic on local dates, including across year boundaries.
// A broad daypart is only an opening for conversation, not a scheduled alarm.
function number(s){
 if(!s)return 0;
 if(/^\d+$/.test(s))return +s;
 const digit=c=>'零一二三四五六七八九'.indexOf(c==='两'?'二':c);
 if(!s.includes('十'))return digit(s.replace(/^零(?=.)/,''));
 const [a,b]=s.split('十');
 return (a?digit(a):1)*10+(b?digit(b):0)
}
function clockText(text){
 return text.replace(/有一点|一点(?:点|儿|也|都)/g,' ')
  .replace(/(?:周|星期|礼拜)[一二三四五六日天末]/g,' ')
  .replace(/([点时])([一二两三])刻/g,(_,unit,n)=>unit+number(n)*15+'分');
}
function dueTime(text,t=Date.now()){
 const d=new Date(t),monday=(d.getDay()+6)%7;
 const day=text.match(/(?:(下下|下|这|本)个?)?(?:周|星期|礼拜)([一二三四五六日天末])/);
 const md=text.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[号日]?/);
 const time=clockText(text);
 const clock=time.match(/([零一二两三四五六七八九十]{1,3}|\d{1,2})[点時时](?:(半)|([零一二三四五六七八九十]{1,3}|\d{1,2})分?)?/);
 const numeric=time.match(/(\d{1,2})[:：](\d{2})/);
 const evening=/今晚|明晚|晚上|傍晚|夜里/.test(text),pm=/下午|中午/.test(text);
 let h=evening?20:pm?17:11,min=0;
 if(clock||numeric){
  h=clock?number(clock[1]):+numeric[1];
  min=clock?(clock[2]?30:number(clock[3])):+numeric[2];
  if(h<0||h>23||min<0||min>59)return 0;
  if(h<12&&(evening||pm))h+=12;
  if(h===12&&/凌晨/.test(text))h=0
 }
 if(md){
  const month=+md[2],v=+md[3];
  let year=md[1]?+md[1]:d.getFullYear();
  if(!md[1]&&(month<d.getMonth()+1||month===d.getMonth()+1&&v<d.getDate()))year++;
  const target=new Date(year,month-1,v,h,min);
  if(target.getFullYear()!==year||target.getMonth()!==month-1||target.getDate()!==v)return 0;
  return +target
 }
 let diff;
 if(/大后天|后天|明天|明早|明晚|明儿|明日/.test(text))diff=/大后天/.test(text)?3:/后天/.test(text)?2:1;
 else if(day){
  const index='一二三四五六'.indexOf(day[2]);
  diff=(day[2]==='末'?5:index<0?6:index)-monday;
  if(day[1]==='下下')diff+=14;
  else if(day[1]==='下'||(!day[1]&&diff<0))diff+=7
 }else if(/下个?(周|星期|礼拜)/.test(text))diff=7-monday;
 else if(/今晚|今天|今早|今日/.test(text))diff=0;
 else return 0;
 return shift(t,diff,h)+min*minute
}
const subjects=[
 [/面试|应聘|面完|拿到.{0,4}offer/i,'面试'],[/见.{0,3}编辑|和编辑|约了编辑/,'见编辑'],[/答辩/,'答辩'],[/考试|考研|考驾照|考完/,'考试'],[/演出|上台|表演/,'演出'],[/比赛|决赛/,'比赛'],[/交稿|投稿/,'交稿'],[/旅行|旅游|出发|看海|去海边/,'出行'],[/搬家/,'搬家'],[/入职|报到/,'报到'],[/见朋友|聚餐|同学会/,'聚会'],[/发布|上线/,'发布'],[/画展|看展/,'看展'],[/汇报|开会|会议/,'会议'],
 [/交完稿/,'交稿'],[/散步/,'散步'],[/看电影/,'看电影'],[/跑步/,'跑步'],[/去图书馆/,'去图书馆'],[/练琴/,'练琴']
];
const promise=/约好了?|说好了?|答应(?:了)?你|我保证|记得提醒我|提醒我|别忘了提醒/;
const remind=/提醒我|记得叫我|到时叫我/;
const decline=/取消|不(?:用|会|再|打算|准备)?(?:去|参加)(?:面试|考试|答辩|比赛|开会|聚会)?(?:了|啦)/;
const mute=/(?:别|不用|不要)(?:再)?(?:提|问|提醒)|不想(?:再)?(?:提|聊|谈)|不再提/;
const delay=/改期|改到|改成(?:明|后|下|周|星期|[0-9])|延期|延后|推迟|挪到|改在|提前到|另约/;
const complete=/已经.{0,7}(?:完|过了|结束|见了)|面试完|(?:面试|考试|答辩)过了|面完|见过了|见完|考完|见了编辑|结束了|拿到.{0,4}offer|搞定了|没通过|通过了|顺利完成|失败了|没过|搞砸了|交完稿|已完成/i;
const refer=/那件事|这件事|那个安排|那个约定|答应你的事|约好的事|说好的事|^(?:那|所以)?(?:后来呢?|怎么样了?|顺利吗)[？?。！!]*$/;
function subject(text){
 const known=subjects.find(([re])=>re.test(text));
 if(known)return known[1];
 // Unknown subjects need a concrete action or explicit agreement. A date
 // attached to a feeling ("明天可能还会难过") is not an invitation to follow up.
 const act=text.match(/(?:提醒我|约好了?|说好了?|答应(?:了)?你|我保证|我要去|一起去|要去|打算去|准备去|计划去|(?:明天|后天|下周[一二三四五六日天]?|周[一二三四五六日天])(?:早上|上午|晚上|下午|中午)?去)([\u3400-\u9fff]{2,16})(?=[。，,！!]|$)/);
 if(!act)return '';
 const name=act[1].replace(/^(?:明天|后天|明晚|今晚|下周[一二三四五六日天]?|周[一二三四五六日天])?(?:早上|上午|晚上|下午|中午)?(?:一起)?(?:去)?/,'').replace(/(?:吧|哦|啦)$/,'');
 return name.length>=2&&name.length<=12&&!/你|怎么|如果|什么|有点|不想|再说|记得|可能|喜欢|晚安|回来聊|难过|心情|开心|紧张|焦虑|难受|累|烦|伤心|生气|害怕|担心|好好的|努力/.test(name)?name:''
}
function currentPlan(p,t=Date.now()){
 if(!p||p.muted)return false;
 return p.state==='open'?p.due>0&&p.due>=t-72*hour:p.state==='later'&&p.at>=t-30*24*hour
}
function planFor(s,text,t=Date.now()){
 const active=s.plans.filter(p=>currentPlan(p,t));
 const name=subject(text);
 const match=active.filter(p=>p.name===name||text.includes(p.name));
 if(match.length===1)return match[0];
 if(match.length||name)return;
 // A follow-up without a named subject needs either a direct answer to an
 // invitation, or a single plausible plan and a short unambiguous reference.
 const focused=active.find(p=>p.id===s.focusPlan&&p.asked&&t-(p.askedAt||p.at)<12*hour);
 const p=focused||(active.length===1&&active[0]);
 if(!p)return;
 if(refer.test(text))return p;
 const short=text.replace(/^(?:嗯|哦|哎|那|我|已经|刚刚|刚|现在|又|还是|终于|都|也|临时|决定|[，,。…\s])+/,'');
 if(!focused&&t-p.at>=12*hour&&!(t-p.at<=72*hour&&short.search(delay)===0))return;
 if([decline,mute,delay,complete].some(re=>short.search(re)===0))return p
}
function updatePlan(s,text,ref,t){
 if(/哪(?:天|一[天日]|个|次)|几[号年月日点]|周几|星期几|什么(?:时候|时间|安排)|改到哪里|是不是|有没有|怎么样/.test(text))return;
 if(/假如|假设|如果|要是|例如|比如|你还记得|记不记得|[?？]|吗[。！!]*$|不确定|说不准|可能|也许|以为|本来想|别记|不要记|别保存|仅举例|故事里|还没定/.test(text))return;
 if(/^(?:他|她|朋友|同事|别人|你(?!记得提醒|提醒))|(?:我(?:的)?|明天|后天|今天|上午|下午|晚上|[，,])(?:朋友|同事|室友|妈妈|爸爸|哥哥|姐姐|弟弟|妹妹|他|她)(?!和我|跟我)|(?:替|帮)(?:朋友|他|她)/.test(text))return;
 if(/(?:没(?:有)?|并未|还没|不|别)(?:被|打算|要|会|用)?(?:取消|改期|推迟|延期|结束|考完|面完|通过了)|没(?:有)?(?:面试|考试)/.test(text))return;
 const name=subject(text),link=planFor(s,text,t);
 const muted=mute.test(text),cancel=decline.test(text),delayed=delay.exec(text),done=complete.test(text);
 const temporal=delayed?text.slice(delayed.index):text;
 const precise=/(?:[零一二两三四五六七八九十\d][点時时]|\d[:：]\d{2})/.test(clockText(temporal));
 let due=dueTime(temporal,t);
 if(!due&&delayed&&link?.due&&precise&&!/月|周|星期|礼拜|明天|后天/.test(temporal)){
  due=dueTime('今天'+temporal,link.due)
 }
 if(!cancel&&/不(?:会|打算|准备|想)?(?:去|参加)?(?:面试|考试|开会|答辩)/.test(text))return;
 if(link&&muted&&!cancel){
  link.muted=true;link.refs.push(ref);link.at=t;return link
 }
 if(done&&!cancel&&!delayed&&due>t&&date(due)!==date(t))return;
 if(link&&(cancel||delayed||done||due&&(name||text.includes(link.name)))){
  const state=cancel?'cancel':delayed?(due?'open':'later'):done?'done':'open';
  const next=state==='open'?due:0;
  if(state===link.state&&(link.due===next||state==='open'&&!delayed&&!precise&&date(next)===date(link.due))){
   if(precise)link.precise=true;
   if(remind.test(text))link.reminder=true;
   return
  }
  link.state=state;link.due=next;link.precise=precise;link.asked=false;delete link.askedAt;
  if(muted)link.muted=true;
  if(remind.test(text))link.reminder=true;
  link.at=t;link.refs.push(ref);s.focusPlan=link.id;return link
 }
 if(!due||due<t||!name||cancel||muted||done||/别再|不要|拒绝|不去了|不打算|不想去/.test(text))return;
 if(!remind.test(text)&&s.plans.some(p=>p.muted&&p.name===name&&p.due&&date(p.due)===date(due)))return;
 const p={name,due,precise,state:'open',id:ref.turn,refs:[ref],at:t,asked:false,reminder:remind.test(text),promise:promise.test(text)};
 s.plans.unshift(p);s.plans=s.plans.slice(0,32);s.focusPlan=p.id;return p
}
// A turn is committed only after a full reply. A preview lets the model answer
// a change of date without being given the previous date as current fact.
function preview(s,text,t=Date.now()){
 const copy={plans:s.plans.map(p=>({...p,refs:[...p.refs]})),focusPlan:s.focusPlan};
 const draft=updatePlan(copy,text,{turn:'pending'},t);
 return draft&&draft.refs.length>1?draft:null
}
function planDate(p){
 if(!p.due)return '';
 return date(p.due)+(p.precise?' '+new Date(p.due).toTimeString().slice(0,5):'')
}
function describe(p,t=Date.now()){
 if(p.muted)return p.name+' · 已要求不再提醒，不追问';
 if(['open','later'].includes(p.state)&&!currentPlan(p,t))return p.name+' · 旧安排，结果未知，不再追问';
 const state={later:'已经延期，新日期未定',done:'这件事已有进展，不要再当作待办',cancel:'已取消，不要追问',open:'计划在'+planDate(p)+'，结果未知'};
 return p.name+' · '+state[p.state]+(p.asked?'，已问过，不再主动追问':'')
}
function readyPlan(s,t=Date.now()){return s.plans.find(p=>currentPlan(p,t)&&p.state==='open'&&!p.asked&&p.due<=t)}
function ref(row){return {id:row.id,at:row.at,turn:row.turn}}
function prune(s,rows){
 const matches=r=>{const o=rows.get(r.id);return o&&o.at===r.at&&o.turn===r.turn};
 s.pages=s.pages.filter(p=>p.refs.every(matches));
 // Repeating a sentence replaces its episode (the key is content-derived).
 // A same-day repetition must not undo a muted or answered reminder.
 for(const p of s.plans)if(p.muted||p.asked){
  p.refs=p.refs.map(r=>{
   const row=rows.get(r.id);
   return row?.kind==='episode'&&row.origin==='对话'&&row.at>r.at&&date(row.at)===date(r.at)&&
     (row.value.includes(p.name)||subject(row.value)===p.name)?ref(row):r
  })
 }
 s.plans=s.plans.filter(p=>p.refs.every(matches));
 if(s.focusPlan&&!s.plans.some(p=>p.id===s.focusPlan))delete s.focusPlan
}
function entry(s,rows,text,face,id,t){
 if(!rows.length)return null;
 const source=rows.find(r=>r.kind==='episode')||rows.find(r=>r.kind==='pin')||rows.find(r=>r.id.startsWith('fav:'))||rows[0];
 const link=ref(source);
 const p=updatePlan(s,text,link,t);
 const m=mood(s,t);
 let title='',thought='';
 if(p){
  title=(p.muted?'收好这页 · ':p.refs.length>1&&p.state==='open'?'重新约好 · ':'')+p.name;
  thought=p.muted?'答应不问，我就不问啦。等那家伙自己想说的时候再听。':
    p.state==='cancel'?'约好的事取消了。我把日历上的圈擦掉啦，等那家伙自己想说的时候再听。':
    p.state==='later'?'日子还没定，我先把书签夹在这儿。才没有每天都数着呢。':
    p.state==='done'?'这件事总算有了下文。我差点抢着问个不停，幸好忍住了。':
    p.refs.length>1?'得把杯垫翻过来，原来的时间划掉。这一回轮到我耐心一点了。':
    '我把'+p.name+'的日子记在了杯垫背面。要是那家伙愿意说，我就听。……开场白得再想想。'
 }else if(source.title.startsWith('最爱')||source.title.startsWith('喜欢 · ')){
  title='悄悄记下的偏爱';thought='原来那家伙喜欢「'+source.value+'」。下回要是被问起，我得装作随口就猜中了才行。'
 }else if(source.id==='name'){
  title='新的称呼';thought='今天知道该怎么叫那家伙了。'+source.value+'。……嗯，再念一遍也挺好听的。'
 }else if(source.kind==='episode'||source.kind==='pin'){
  if(m==='care'){title='把玩笑收好';thought='有句话差点就脱口而出了。今晚还是先听那家伙说吧。我又不急着赢这一回。'}
  else if(m==='shy'){title='不许翻这一页';thought='我明明想好怎么把话绕回去了。一听那家伙这么说，脑子里只剩下一句……算了，不写。'}
  else if(m==='glad'){title='好消息';thought='我也跟着高兴了一阵。下回再提起这件事，我还要抢着第一个叫好。'}
  else if(source.kind==='pin'){title='特地交代的小事';thought='那家伙特地让我记着。我在这儿折个角，省得哪天又被说只记得酒。'}
  else if(text.length>=8){title='在吧台听到的事';thought='听那家伙讲自己的事，比猜杯子有趣。今天这句，我想多留一阵。'}
 }
 if(!title)return null;
 const page={id,at:t,title,thought,m,refs:p?[link,...p.refs.filter(r=>r!==link)]:[link],kind:'note'};
 s.pages.unshift(page);return page
}
function allowed(s,t,g){
 if(!g.on||!g.ready||!g.visible||g.busy||g.draft||g.panel||g.quiet||s.silence||s.unanswered||s.until>t||s.paused)return false;
 return t-Math.max(g.interacted||0,s.talk||0)>=g.wait&&(!s.lastReach||t-s.lastReach>=g.cooldown)
}
function proposal(s,t,rows){
 const p=readyPlan(s,t);
 if(p?.reminder)return {plan:p.id,topic:p.name,line:'你让我记着的「'+p.name+'」，我可没忘。……这回守约了吧？',face:35};
 if(p)return {plan:p.id,topic:p.name,line:({
  '面试':'那场面试后来怎么安排的呀？……没催你，我就问一声。',
  '见编辑':'差点忘了问。见编辑的事，后来有新消息吗？',
  '考试':'还记得你提过的考试呢。今天想聊聊它，还是一起偷会儿懒？',
  '交稿':'稿子那边还顺利吗？我可忍了好久才问的。'
 })[p.name]||'有件事我还惦记着。'+p.name+'的安排后来怎么样了？',face:35};
 const b=rows?.get('birthday')?.value?.match(/(\d{1,2})月(\d{1,2})/),d=new Date(t);
 if(b&&+b[1]===d.getMonth()+1&&+b[2]===d.getDate()&&s.wished!==date(t))return {birthday:true,line:'嘘，先许个愿。今天第一句正经话，我想留给你。生日快乐呀。',face:38};
 if(s.stamped&&!s.stamped.seen&&date(t)!==date(s.stamped.at))return {stamp:true,line:'上次你留的「'+s.stamped.label+'」，我把它压在杯子底下啦。还给你。',face:35};
 const k=mood(s,t);
 const pool=k==='care'?['要是今天不想笑，这儿也给你留着位置。','……我把闹腾的那一面收起来啦。想坐多久都行。']:
  k==='shy'?['刚才那句，我可没说只许讲一遍呀。','别看我……有些话，想起来还是会脸热。']:
  d.getHours()<6?['这么晚啦，今天的最后一句晚安让我先说吧。','我把灯留暗一点。困了就去睡，好不好？']:
  d.getHours()<12?['早呀。今天要先忙正事，还是偷一小会儿懒？','今天有什么盼着的小事吗？说一个就好。']:
  ['我刚想到个赌法。猜猜今天是你先笑，还是我先？','嘘……就一会儿。今天有哪一刻，你想让它再过一遍？','亲爱的，借我一句话。今天这页小酒本，取什么名字好？','吧台上还有个空位。要听我讲今天差点赢的那一局吗？'];
 const novel=pool.filter(x=>!s.lines.slice(-3).includes(x));
 return {line:(novel.length?novel:pool)[s.turns%(novel.length||pool.length)],face:feelings[k][1]}
}
function mark(s,c,t){
 s.unanswered=true;s.lastReach=t;s.lines=[...s.lines.slice(-5),c.line];
 if(c.plan){const p=s.plans.find(x=>x.id===c.plan);if(p){p.asked=true;p.askedAt=t;s.focusPlan=p.id}}
 if(c.birthday)s.wished=date(t);
 if(c.stamp&&s.stamped)s.stamped.seen=true
}
function similar(a,b){
 const grams=v=>{v=v.replace(/[^\u3400-\u9fffa-z0-9]/gi,'');return new Set(Array.from(v.slice(1),(_,i)=>v.slice(i,i+2)))};
 const x=grams(a),y=grams(b);let hit=0;for(const k of x)if(y.has(k))hit++;
 return a===b||2*hit/Math.max(x.size+y.size,1)>.55
}
return {blank,minute,hour,feelings,mood,set,shade,speak,entry,date,shift,dueTime,prune,currentPlan,planFor,preview,planDate,readyPlan,describe,allowed,proposal,mark,similar,hush,subject};
})();
if(typeof module!=='undefined')module.exports=Life;
