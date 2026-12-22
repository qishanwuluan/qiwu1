'use strict';
// Times are local. A day in the notebook is a calendar day. A late closing
// after midnight still belongs to the same evening until four in the morning.
const Rhythm=(()=>{
 const L=typeof module!=='undefined'?require('./life.js'):Life;
 const W=typeof module!=='undefined'?require('./warmth.js'):Warmth;
 const slots={
  morning:['早安','晨间','「第一杯还没倒。先把今天的好心情分我一点？」'],
  day:['午好','午后','「杯沿有圈光，刚好落在你手边。」'],
  evening:['傍晚好','暮色','「灯亮了。坐近点，今天的事慢慢说。」'],
  night:['晚上好','入夜','「今天也到这个点了。老位置，给你留着呢。」'],
  late:['夜深了','深夜','「嘘，声音轻一点。我把灯留得暗些。」']
 };
 function slot(t){
  const h=new Date(t).getHours();
  return h<5?'late':h<12?'morning':h<17?'day':h<20?'evening':'night'
 }
 function evening(t){
  const d=new Date(t);if(d.getHours()<4)d.setDate(d.getDate()-1);
  return L.date(+d)
 }
 function minutes(v){
  if(typeof v!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))return null;
  return Number(v.slice(0,2))*60+Number(v.slice(3,5))
 }
 function quiet(p,t){
  if(!p.quietHours)return false;
  const a=minutes(p.quietFrom),b=minutes(p.quietTo);
  if(a===null||b===null||a===b)return true;
  const d=new Date(t),n=d.getHours()*60+d.getMinutes();
  return a<b?n>=a&&n<b:n>=a||n<b
 }
 function status(s,p,t){
  if(!p.proactive)return 'off';
  if(s.hold)return 'hold';
  if(quiet(p,t))return 'hours';
  if(s.paused||s.until>t)return 'sitting';
  if(s.bedtime)return 'closed';
  if(s.silence)return 'silent';
  if(s.unanswered)return 'waiting';
  return 'open'
 }
 function lastVisit(s){return Math.max(s.talk||0,s.closedAt||0,s.visited||0,s.stamped?.at||0)}
 function distance(s,t){
  const at=lastVisit(s),delta=t-at;
  if(!at||delta<0)return '';
  const days=W.days(at,t);
  if(days>=4&&delta>=72*L.hour)return 'long';
  if(days>=1&&delta>=2*L.hour)return 'next';
  if(s.bedtime||delta>=20*L.minute)return 'back';
  return ''
 }
 function returning(q){
  return /^(?:(?:梵[·・]?醺儿|梵|ファム)[，、, ]*)?(?:好久不见|我(?:又)?回来了?|我回(?:来)?啦|我又来啦|又见面了|お久しぶり|久しぶり|ただいま)[呀啦啊哦呢っー！。…？!?\s]*$/.test(q.trim())
 }
 function goodnight(text){
  if(/(?:不是|不要|不想|别|还没|并没|才不|为什么|如果|怎么|假如|还不|不说|没说|讲个|教我|[吗？?]|まだ|ないで|言わない)/.test(text))return false;
  return /^(?:晚安|おやすみ(?:なさい)?|我去睡(?:觉)?了?|我要睡(?:觉)?了?|我?先睡了|今天(?:就)?到这儿|(?:今天|今晚)?(?:就)?打烊(?:吧|了)?)(?:[，、,！!。… ]*(?:梵[·・]?醺儿|梵|ファム|亲爱的|明天见|明天再聊|また明日|啦|呀|了|吧|哦|ね|よ|晚安|おやすみ))*[，、,！!。…～~ ]*$/.test(text.trim().replace(/^(?:梵[·・]?醺儿|梵|ファム|亲爱的)[，、, ]+/,''))
 }
 const arrivals={
  back:['又回来啦？哼，我就知道这把椅子还不能收。','もう戻ってきたの？ ふふっ、椅子をしまわなくてよかった。','tease','还热着的杯子','椅子刚往里推了一半，又被我拉了回来。幸好没急着收杯子。'],
  next:['回来啦。昨晚合上的那一页，今天接着写吧。','おかえり。昨日の続き、今日も一緒に書こうよ。','soft','翻到下一页','本来只打算写一句早安。等那家伙真到了，倒有好多话想说。'],
  fresh:['回来啦。今天第一句话，换我先说。','おかえり。今日は私から先に挨拶させて。','soft','今天的第一句','刚才的招呼打得很自然吧？……练了几遍这种事，就不写了。'],
  long:['好久不见。先坐呀，我最想听的是你今天的事。','久しぶり。さあ、座って。まずは今日の話を聞かせてよ。','soft','熟悉的脚步','空了几页，也没关系。今天这页，我想从一句「欢迎回来」开始。'],
  care:['回来啦。今天先歇一会儿吧，我坐你旁边。','おかえり。少し休もっか。隣にいるからね。','care','把声音放轻','我把开场的玩笑留到下回了。今天就先把旁边的位置让出来。'],
  glad:['你来啦！哼，今天也想看你笑一下。','いらっしゃい！ 今日もその笑顔、見せてよ。','glad','今天也想赢','我想先逗那家伙笑。万一先笑出来的是我，就算平手。'],
  familiar:['这边。哼，都来过这么多回了，还用我招手呀？','こっちだよ。もう常連さんでしょ？','tease','熟客','都不用指路了，我还是忍不住先招了招手。'],
  victory:['还你那枚「小小胜利」。今天的好运气，分我一点？','小さな勝利のコースター、返すね。今日は私にもちょっと運を分けて？','glad','一枚小小胜利','杯垫还回去了。要是真能沾一点好运气，我就用它赢下次的猜拳。'],
  rest:['「辛苦了」那枚杯垫给你留着呢。先坐一下吧。','お疲れさまのコースター、取っておいたよ。まずはひと休みね。','care','杯垫背面','把那枚杯垫交还的时候，我在背面又写了一句。慢慢来。'],
  ordinary:['那枚「寻常好日」，我也喜欢。给，收好啦。','何でもない、いい日のコースター。私も好きだよ。はい、どうぞ。','soft','寻常的日子','没有赌注，也没分输赢。我想再留一枚这样的杯垫。']
 };
 function arrival(s,rows,t){
  const gap=distance(s,t);
  if(!gap||s.paused||s.until>t)return;
  let key=gap,stamp=false;
  if(gap!=='back'&&s.stamped&&!s.stamped.seen&&W.days(s.stamped.at,t)>0){
   const code=({'辛苦了':'rest','小小胜利':'victory','寻常好日':'ordinary'})[s.stamped.label];
   if(code){key=code;stamp=true}
  }
  if(key==='next'){
   const carry=W.carry(s,rows,'我回来了',t);
   const oldPage=s.closedAt&&W.days(s.closedAt,t)===1&&s.pages.some(p=>p.kind==='closing'&&evening(p.at)===evening(s.closedAt));
   key=['care','glad','familiar'].includes(carry)?carry:oldPage?'next':'fresh'
  }
  const [line,ja,m,title,thought]=arrivals[key];
  return {key,gap,line,ja,m,title,thought,face:L.feelings[m][1],stamp}
 }
 function note(s,t,kind,fields,enabled){
  if(!enabled)return false;
  const day=kind==='closing'?evening(t):L.date(t);
  const key='diary'+({closing:'Close',return:'Return',sitting:'Sit'})[kind];
  if(s[key]===day)return false;
  s[key]=day;
  s.pages.unshift({id:crypto.randomUUID(),at:t,refs:[],kind,m:fields.m,title:fields.title,thought:fields.thought});
  return true
 }
 function arrive(s,a,t,enabled){
  s.bedtime=false;s.silence=!!s.hold;s.visited=t;s.welcomed=L.date(t);
  s.unanswered=false;
  if(a.stamp&&s.stamped)s.stamped.seen=true;
  L.set(s,a.m,t);
  return a.gap!=='back'&&note(s,t,'return',a,enabled)
 }
 function close(s,t,enabled){
  const prior=L.mood(s,t),stamp=s.stamped&&evening(s.stamped.at)===evening(t)?s.stamped.label:'';
  s.until=s.paused=0;s.sitStarted=0;
  s.closedAt=t;s.bedtime=true;s.silence=true;s.unanswered=false;L.set(s,'sleepy',t);
  const thought=stamp?'我把那枚「'+stamp+'」收进抽屉了。下次开门，得记得亲手还给那家伙。':
   prior==='care'?'把今天没说完的玩笑收起来。等明天开门，再看看那家伙想不想听。':
   prior==='glad'?'本来只想在今天这一栏画个圈，最后画成了笑脸。算了，不擦了。':
   prior==='quiet'?'沙漏停了，今晚就到这里。两个人都不急着说话的时候，我也觉得很好。':
   '两只杯子都收好了。最后那声晚安，我在心里又小声说了一遍。';
  return note(s,t,'closing',{m:'sleepy',title:'打烊以后',thought},enabled)
 }
 function finish(s,t,enabled){
  s.until=s.paused=0;s.sitStarted=0;L.set(s,'soft',t);
  return note(s,t,'sitting',{m:'soft',title:'沙漏的另一面',thought:'我忍住了，没趁那家伙不注意偷拨沙漏。原来安安静静待在一起，也能这么快。'},enabled)
 }
 function line(s,t){
  const choices={
   morning:[['早呀。说个今天想做的小事给我听听？','おはよう。今日やりたいこと、ひとつ教えて？'],['嘘，第一声早安算我抢到了。','ふふっ、朝の挨拶は私が先ね。']],
   day:[['杯子借我一下。给你续点茶，好不好？','グラス貸して。お茶、もう少しどう？'],['休息一小会儿？这回我不拉你玩猜杯子。','少し休もうよ。今日はグラス当て、しなくていいから。']],
   evening:[['灯亮起来了。今天哪一刻，你想再过一次？','灯りがついたね。今日、もう一度過ごしたい時間ってある？'],['过来一点。今晚这张杯垫上，你想盖哪枚章？','もう少しこっちに来て。今日はどのスタンプにする？']],
   night:[['今晚有件小事想听你讲。开心的也好，烦人的也行。','今夜はあなたの話が聞きたいな。楽しいことでも、愚痴でもいいよ。'],['猜猜我背后藏了什么？……先说好，不许偷看。','後ろに何を隠してると思う？ こら、のぞいちゃダメ。']],
   late:[['灯我调暗了。困了的话，随时都能说晚安。','明かり、少し落としたよ。眠くなったら、おやすみって言ってね。'],['嘘……今天最后一声晚安，让我先说好不好？','ねえ、今日のおやすみは、私から言ってもいい？']]
  }[slot(t)];
  const pool=choices.filter(x=>!s.lines.slice(-2).includes(x[0]));
  const [line,ja]=pool[0]||choices.find(x=>x[0]!==s.lines.at(-1))||choices[0];
  return {line,ja,face:slot(t)==='late'?44:35}
 }
 return {slot,slots,evening,quiet,minutes,status,returning,goodnight,distance,arrival,arrive,close,finish,line,lastVisit}
})();
if(typeof module!=='undefined')module.exports=Rhythm;
