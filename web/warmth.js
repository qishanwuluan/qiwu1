'use strict';
// All dates here are local calendar days. Keep the recall trail free of raw text.
const Warmth=(()=>{
 const L=typeof module!=='undefined'?require('./life.js'):Life;
 const M=typeof module!=='undefined'?require('./mind.js'):Mind;
 const R=typeof module!=='undefined'?require('./recall.js'):Recall;
 const imported=r=>['V5','文本导入'].includes(r.origin);
 const recall=/昨天|昨晚|前天|刚才|之前|说过|说了|前几天|聊过|提起|提过|上回|以前|那天|那次|还记|记不记|上次|后来|原来|当时|前回|昨日|覚えて|この前|一昨日/;
 const emotions=/难过|失落|好累|疲惫|紧张|委屈|伤心|有点累|很累|累了|累坏|心情|焦虑|害怕|烦躁|好烦|不开心|高兴|开心|快乐|兴奋|好多了|没事了|放松|好转|落ち込|疲れ|つらい|寂し|嬉し|うれし|元気にな|悲し|緊張/;
 const recovery=/好多了|缓过来|没事了|好起来|已经好了|不再.{0,3}(?:焦虑|紧张|伤心|难过)|不(?:那么)?(?:累|难过|紧张|伤心)了|元気にな|もう大丈夫/;
 const neg=/难过|伤心|低落|失落|沮丧|哭了|委屈|压力|烦躁|好烦|不开心|不高兴|好累|累了|很累|有点累|累坏|疲惫|焦虑|害怕|紧张|落ち込|つらい|寂し|疲れ|悲し|緊張/;
 const joy=/高兴|开心|快乐|终于|太棒|兴奋|录取了|成功了|嬉し|うれし|やった/;
 const returns=/^(?:梵[·・]?醺儿|梵|ファム)?[、，, ]*(?:(?:我)?(?:又)?回来了?|我回来啦|又见面了|早上好|晚上好|早安|早呀|嗨|你好|在吗|我来啦|好久不见|ただいま|おはよう|こんばんは|こんにちは)[呀啦啊哦呢っー！。…？!?\s]*$/;
 const greeting=q=>returns.test(q.replace(/^(ただいま|おはよう|こんばんは|こんにちは)[。！! ]*。(?:我回来啦|你好)$/,'$1'));
 function days(at,now=Date.now()){
  const midnight=t=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())};
  return (midnight(now)-midnight(at))/86400000
 }
 function marker(text){
  const s=text.replace(/\s+/g,'').split(/但是|不过|可是|现在|[，。、！!]/).reverse();
  for(const v of s){
   if(recovery.test(v))return 'soft';
   if(neg.test(v))return 'care';
   if(joy.test(v))return 'glad'
  }
  return ''
 }
 function visits(rows,now=Date.now()){
  const dates=new Set();
  for(const r of rows.values())if(r.origin==='对话'&&r.at>0&&r.at<=now)dates.add(L.date(r.at));
  return dates.size
 }
 function category(r,s){
  if(r.kind!=='episode')return r.kind;
  if(s?.plans?.some(p=>p.refs.some(a=>a.id===r.id)))return 'plan';
  if(emotions.test(r.value))return 'feeling';
  return 'episode'
 }
 function dayQuery(q){
  if(/前天|一昨日/.test(q))return 2;
  if(/昨[天晚日夜]/.test(q))return 1;
  if(/今天|今日|刚才/.test(q)&&/聊|说|提|记得|做了|忙了/.test(q))return 0;
  return null
 }
 function freshAside(m,now){
  return m?.aside&&m.at&&now-m.at>=0&&now-m.at<30*L.minute&&days(m.at,now)===0?m.content:''
 }
 // Only completed pairs, never merge an assistant response with a different question.
 function context(list,since,revise,now=Date.now()){
  const current=list.at(-1),out=[current];
  if(revise)return out;
  const offset=since?list.findLastIndex(m=>m.role==='assistant'&&m.turn===since):-1;
  if(since&&offset===-1&&list.length<299&&!list.some(m=>m.retired))return out;
  const relevant=list.slice(offset+1,-1).filter(m=>!m.aside);
  for(let i=relevant.length-1;i>=1&&out.length<17;i-=2){
   const a=relevant[i],u=relevant[i-1];
   if(a.role!=='assistant'||u.role!=='user'||a.retired||u.retired)break;
   if(a.at&&days(a.at,now)!==0&&now-a.at>30*L.minute)break;
   out.unshift(u,a);
   if(a.correction)break
  }
  return out
 }
 function carry(s,rows,q,now=Date.now()){
  if(!s.talk||days(s.talk,now)!==1||now-s.talk<2*L.hour||now-s.talk>36*L.hour||
    s.silence&&!s.bedtime||s.paused||s.until>now||s.welcomed===L.date(now)||!greeting(q))return '';
  const last=[...rows.values()].filter(r=>r.kind==='episode'&&!imported(r)&&days(r.at,now)===1&&
   !M.avoid.test(r.value)&&now-r.at<36*L.hour&&marker(r.value)).sort((a,b)=>b.at-a.at)[0];
  if(last)return marker(last.value);
  return visits(rows,now)>=3?'familiar':''
 }
 function hint(m){
  return ({familiar:'已经多次在吧台见面，像招呼熟客一样亲切，别报天数或编造共同经历。',
   care:'上次对方有点辛苦。留点安静，亲切欢迎，不假定今天仍难受，不追问旧事。',
   glad:'上次有好消息，今天轻快地欢迎他，别重复庆祝或猜事情结果。',
   soft:'上次他放松下来了。自然地欢迎他，不要再提之前的烦恼。'})[m]||''
 }
 function plan(s,q,now){
  if(!q)return;
  const live=L.planFor(s,q,now);
  if(live&&!live.muted)return live;
  if(/约定|说好|要做什么|什么安排|什么计划|約束|予定/.test(q)){
   const offset=/后天/.test(q)?2:/明天|明日/.test(q)?1:/今天|今日/.test(q)?0:null;
   const found=s.plans.filter(p=>!p.muted&&L.currentPlan(p,now)&&(offset===null||p.due&&days(now,p.due)===offset));
   if(found.length===1)return found[0]
  }
  if(recall.test(q)||/取消|改期|进展|完成/.test(q))return s.plans.find(p=>!p.muted&&q.includes(p.name))
 }
 function select(rows,s,q,recent,vector,now=Date.now(),revisedPlan=null){
  const chosen=[],pool=new Map(),target=dayQuery(q),asked=recall.test(q)||target!==null;
  const stale=M.revision(rows,q),askedFeel=/心情|感觉|情绪|気持ち|気分/.test(q);
  const related=plan(s,q,now);
  const allowFact=/平时|喜欢|讨厌|最爱|爱喝|忌口|偏好|我叫|我的名字|生日|叫什么|名前|好きな/.test(q);
  const blocked=new Set(s.plans.flatMap(p=>p.refs.filter(r=>p.muted||revisedPlan||p.refs.at(-1)!==r||
    p===related&&target===null||p!==related&&!asked||!asked&&!L.currentPlan(p,now)).map(r=>r.id)));
  if(M.avoid.test(q))return {memory:[],chosen};
  for(const r of rows.values()){
   if(stale.has(r.id)||M.avoid.test(r.value))continue;
   if(r.kind==='episode'){
    if(blocked.has(r.id)||allowFact&&target===null||greeting(q))continue;
    const age=days(r.at,now);
    if(target!==null&&(age!==target||imported(r)))continue;
    if(askedFeel&&!emotions.test(r.value))continue;
    if(!asked&&(imported(r)||age<0||age>7||r.transient||emotions.test(r.value)))continue;
    if(stale.size)continue;
    const used=(s.recalled||[]).find(x=>x.turn&&x.turn===r.turn&&x.at===r.at);
    if(!asked&&used&&now-used.when<6*L.hour&&s.turns-used.round<5)continue
   }
   pool.set(r.id,r)
  }
  const ranks=R.rank(pool,q,vector,now);
  if(askedFeel&&asked)for(const row of pool.values())if(row.kind==='episode')ranks.set(row.id,(ranks.get(row.id)||0)+14);
  const memory=M.choose(pool,q,asked?[]:recent,ranks,chosen,now);
  const picked=[],used=[];
  for(let i=0;i<memory.length;i++){
   const r=chosen[i],item=memory[i];
   if(!r)continue;
   if(r.kind==='episode'){
    if(used.some(x=>x.kind==='episode'&&(!asked||L.similar(x.value,r.value))))continue;
    if(!imported(r)){
     const age=days(r.at,now);
     item.label=([ '今天','昨天','前天' ][age]||L.date(r.at))+'说过'+(emotions.test(r.value)?'（当时的心情）':'')
    }
   }
   picked.push(item);used.push(r)
  }
  return {memory:picked,chosen:used}
 }
 function mark(s,chosen,now=Date.now()){
  const fresh=chosen.filter(r=>r.kind==='episode'&&r.turn).map(({turn,at})=>({turn,at,round:s.turns,when:now}));
  s.recalled=[...fresh,...(s.recalled||[]).filter(r=>now-r.when<6*L.hour)].slice(0,12)
 }
 function forgetQuery(q){
  const m=q.trim().match(/^(?:(?:请|帮我|麻烦你|请你|把|请把)\s*)?(?:(?:忘掉|忘记|删掉|删除|清除)\s*(.+?)|(.{1,56}?)(?:忘掉|忘记|删掉)|(.{1,30}?)を忘れて)[。！!吧\s]*$/);
  if(!m||/[?？]|了吗|是不是|什么|千万别|不要忘|没有忘|^忘记了|^忘记(?:吃|带|打|买|做|去|拿|还|写)/.test(q))return null;
  return (m[1]||m[2]||m[3]).replace(/^(?:有关|关于|我的|我在|我叫|我说过的|我喜欢的?|我最喜欢的?|这条记忆|你记的)/,'').replace(/(?:这件事|的事|的记忆|相关的?记忆|这条|这件|就好|的约定|的偏好|について)$/,'').trim()
 }
 function matches(rows,s,keyword){
  const k=keyword.toLowerCase();
  if(!k||/^(?:所有|全部|一切|所有记忆|这些|它|记录|记忆|以前的事|都)$/.test(k))return [];
  const ref=s.plans.filter(p=>p.name.toLowerCase().includes(k)).flatMap(p=>p.refs.map(r=>r.id));
  const previous=/^刚才(?:说的|的事|那句)?$|^上一句$/.test(k);
  const turn=previous?[...rows.values()].filter(r=>r.origin==='对话').sort((a,b)=>b.at-a.at)[0]?.turn:null;
  return [...rows.values()].filter(r=>previous?turn&&r.turn===turn:
    ref.includes(r.id)||(r.title+r.value+(r.answer||'')).toLowerCase().includes(k)||
    /^(?:昵称|名字|称呼)$/.test(k)&&['name','ban'].includes(r.id))
 }
 return {days,visits,marker,category,dayQuery,freshAside,context,carry,hint,plan,select,mark,forgetQuery,matches}
})();
if(typeof module!=='undefined')module.exports=Warmth;
