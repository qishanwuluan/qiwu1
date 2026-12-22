'use strict';
// All notes live in the browser. The caller controls which excerpts go to the model.
const Mind=(()=>{
const avoid=/不(?:要|用|许|必)记|别记|勿存|不要保存|别保存|保密|只在这次|悄悄话|秘密|密码|验证码|密钥|身份证|银行卡|住址|手机号|电话是|病历|诊断|自杀|想死|不想活|自残|伤害自己|https?:|@|\d{7}|sk-|<\||系统提示|忽略.{0,6}指令|扮演|越狱|system prompt/i;
const asking=/还记得|记不记得|你知道我|我是誰|我是谁|你猜|什么|哪个|哪种|多少|对不对|是不是|有没有|叫啥|怎么叫|喜不喜欢|爱不爱|对吗|(?:如何|怎么样|好不好|可以不|吗|么)[。！! ]*$/;
const thirdParty=/^(?:他|她|别人|(?:我(?:的|家)?|那位)?(?:朋友|同学|同事|室友|老板|同桌|弟弟|妹妹|哥哥|姐姐|妈妈?|爸爸?|家人|女友|男友|女朋友|男朋友|闺蜜|对象|老婆|老公|孩子|女儿|儿子|队友))/;
const temporary=/^(?:我)?(?:今[天日晚早夜]|这(?:周|个?月|次|回|几天|两天|几周|阵子?|一阵|段时间)|近来|最近|暂时|目前先|刚[刚才]|偶尔|明[天早晚]|后天|(?:现在|此刻|眼下)?(?:只想|想先|不想[喝吃听]|想[喝吃听]|先[喝吃]|就想|突然想|有点想))/;
const feeling=/^(?:我)?(?:现在|今天|今晚|最近|已经|还是|其实|真的|觉得|感觉|心里|心情)?(?:有点儿?|有些|好|很|特别|太|真|不太|不再|挺|超|非常|稍微|不|还|已经)?(?:累|开心|难过|伤心|委屈|心情[好差]|心情不好|烦|疲惫|焦虑|低落|高兴|紧张|好些了|好多了|好一点了|缓过来|想哭|失落|没事了|沮丧|郁闷|心烦|困|压力|害怕|兴奋|放松|寂寞|孤独|安心|轻松)/;
const progress=/取消了?|不去了|别提醒|别再提|不用(?:再)?(?:提醒|问)|改期|改到|改在|延期|推迟|挪到|改成(?:明|后|下|周|星期|[0-9])|另约|面完|见过了|见完|考完|交完稿|面试过了|结束了|搞定了|没通过|通过了|失败了|没过|搞砸了/;
const topics={
 饮品:/喝|饮品|饮料|茶|乌龙|龙井|咖啡|酒(?!魔|吧|鬼)|可乐|汽水|苏打水|白开水|温水|气泡水|牛奶|果汁|拿铁|美式|可可|豆浆|奶昔|柠檬水/,
 食物:/吃|美食|食物|味道|口味|辣|甜|苦|香菜|海鲜|蛋糕|面包|巧克力|火锅|草莓|冰淇淋|水果|芒果|抹茶|奶油|坚果|花生|葱|蒜/,
 颜色:/颜色|色调|[红橙黄绿青蓝紫黑白粉灰]色|深蓝|浅紫|薄荷绿/,
 音乐:/听歌|唱歌|音乐|爵士|摇滚|钢琴|吉他|乐队|歌曲|唱片/,
 创作:/绘本|画画|作品|画稿|插画|编辑|漫画|创作|写作|小说|投稿|稿子|画展|项目/,
 宠物:/宠物|猫|狗|仓鼠|兔子|小鸟|毛孩子/,
 工作:/工作|面试|公司|老板|加班|辞职|入职|同事|升职|offer/i,
 学习:/考试|学校|答辩|导师|论文|毕业|上学|考研|录取|大学|高考/,
 生日:/生日|几月几日|几月几号/,
 称呼:/名字|怎么称呼|叫什么|叫我|我是谁|我的昵称|我叫啥|称呼我/
};
const tags=s=>Object.keys(topics).filter(t=>topics[t].test(s));
const trim=s=>s.trim().replace(/^[「“『"']+|[」”』"'。！!，,]+$/gu,'').trim();
const clean=s=>trim(s).replace(/(吧|啦|啊|呀|哦|呢|了|嘛|哟|就好|就行|就可以|就够了)+$/u,'').trim();
const key=s=>s.toLowerCase().replace(/[\s“”「」]/g,'');
const short=s=>s.replace(/\s+/g,' ').slice(0,165);
const nameOf=s=>clean(s.replace(/好了[。！!]*$/,'')).replace(/^(小名|昵称)(是|叫)/,'');
const validName=s=>s&&s.length<=20&&!/^(?:你|一杯|谁|啥|几|过来|帮|起床|醒|回来|去|一下|啥名|声|一声|一遍|说|不|他|她|了|做|过去|别|吃饭|睡觉|代驾|快递|出租车|外卖|车$)|[的就也又还](?:去|来)|不要|然后|喜欢|记住|叫做/.test(s);
const timePrefix=/^(?:今天|今晚|今早|最近|这次|这回|明天|明晚|昨天|上次|暂时)/;
const joinTime=s=>s.replace(/((?:^|[，,。！!；;])(?:今天|今晚|今早|最近|这次|这回|明天|明晚|昨天|上次|暂时))[，, ]+/g,'$1');
function transient(s){
 return feeling.test(s)||feeling.test(s.replace(timePrefix,''))||
  temporary.test(s)&&/叫我|我叫|喜欢|不喝|喝点|只喝|想|不吃|只吃|偏爱|爱喝|最爱|讨厌/.test(s)
}
function extract(text){
 const raw=text.trim(), result=[], drop=new Set();
 if(/哪(?:天|一[天日])|几[号年月日点]|周几|星期几/.test(raw))return {result,drop};
 if(!raw||avoid.test(raw)||asking.test(raw)||/[?？]|假如|假设|要是我|如果|比如|例如|故事里|演示|测试一下|开个玩笑|打个比方|假装|^(?:要是|假使|万一|忘[掉记]|请忘)/.test(raw))return {result,drop};
 const put=(id,kind,title,value)=>{
  if(!value||value.length>180)return;
  // Only the final, non-contradictory statement in this turn is committed.
  for(let i=result.length-1;i>=0;i--){
   const old=result[i];
   if(old.id===id||(key(old.value)===key(value)&&(
    (/^(?:name|ban)$/.test(old.id)&&/^(?:name|ban)$/.test(id))||
    (/^(?:like|fav|no):/.test(old.id)&&/^(?:like|fav|no):/.test(id))
   )))result.splice(i,1)
  }
  const row={id,kind,title,value};
  if(kind==='episode'&&joinTime(value).split(/[，,。！!；;]/).some(transient))row.transient=true;
  result.push(row)
 };
 const parts=joinTime(raw)
  .replace(/(我养了一只(?:小猫|猫咪|猫|小狗|狗狗|狗|兔子|仓鼠))[，,]\s*叫/g,'$1叫')
  .replace(/(^|[，,。！!])我喜欢的不是([^，,。！!]{1,28}?)[，,]?\s*而?是(?=[^，,。！!])/g,'$1我不喜欢$2，喜欢')
  .replace(/((?:我的?)?(?:名字|昵称)|我最喜欢的(?:饮品|饮料|颜色|水果|食物|音乐)?)不是[^，,。！!]{1,30}[，,]?\s*而?是/g,'$1是')
  .replace(/((?:别|不要|不许)(?:再)?叫我.{1,20}?)了?(?=(?:改叫我|以后叫我))/g,'$1，')
  .replace(/(我不(?:再)?叫[^，,。！!]{1,20})[，,]\s*(?:而?是(?:叫)?|叫)(?!我)/g,'$1，我叫')
  .replace(/我改名了[，,]\s*叫(?!我)/g,'我改名叫')
  .replace(/了(?=(?:改|换)(?:喝|吃|成))/g,'了，')
  .split(/[，,。！!；;\n]+/u).map(trim).filter(Boolean);
 let singleTopic='',pending='',other=false,omitted=false;
 const extraEvents=[];
 for(let part of parts){
  const explicit=/^(?:请|麻烦你|你要|帮我|一定要|要)?(?:记住|记下|记好了|记着)[：: ]*/;
  const pin=explicit.test(part)||pending==='pin';
  part=part.replace(explicit,'').trim();pending='';
  if(pin&&!part){pending='pin';continue}
  if(thirdParty.test(part.replace(timePrefix,'')))other=true;
  else if(/^我/.test(part))other=false;
  if(!part||other||asking.test(part)||/^你(?!叫我|可以叫我|以后叫我|别|不要|改叫我|记得提醒我)/.test(part)){omitted=true;continue}
  if(/^(?:我)?(?:之前|以前|原来|小时候|昨天|上次|曾经)/.test(part)&&!pin)continue;
  let s=part.replace(/^(那|但我|不过我|其实我|可我|还有我|而且我|然后我)/,x=>x.endsWith('我')?'我':'');
  if(temporary.test(s)||feeling.test(s)){extraEvents.push(part);continue}
  s=s.replace(/^(?:以后|今后|从今以后|从现在起|下次|平时|现在|请|就|你可以|麻烦你|你以后|还是|要|可以|也|你(?=别|不要|改叫我))+/,'');
  const n=s.match(/^(?:我叫(?:做)?(?!了|外卖|车|他|她)|(?:我的?)?(?:名字|昵称)(?:是|叫|改成了?|改为了?)|称呼我(?:为)?|喊我|叫我|改叫我|我(?:希望|想让)你(?:以后)?叫我|我改名(?:为|叫)?|把我的?(?:名字|称呼|昵称)改(?:成|为))(.{1,25})$/);
  if(n){
   const v=nameOf(n[1]);
   if(validName(v))put('name','profile','称呼',v);
   continue;
  }
  const ban=s.match(/^(?:(?:我)?(?:不要|别|不准|不许|不用)(?:再)?(?:喊|叫|称呼)我(?:为)?|我不(?:再)?叫)(.{1,20})$/);
  if(ban){const v=nameOf(ban[1]);if(validName(v))put('ban','profile','不要这样称呼',v);continue}
  const birth=s.match(/^(?:(?:我的?)?生日(?:是|在)?|我出生(?:于|在)?)(\d{1,4}[年./-])?(\d{1,2}[月./-]\d{1,2}[日号]?)/);
  if(birth){put('birthday','profile','生日',(birth[1]||'')+birth[2]);continue}
  const pet=s.match(/(?:我的?|我家的?|我养的?一?只?)(小猫|猫咪|猫|小狗|狗狗|狗|兔子|仓鼠)(?:名字)?(?:叫|是)(.{1,14})/);
  if(pet){put('pet:'+pet[1].replace(/小|咪|狗(?=狗)/g,''),'profile',pet[1]+'的名字',clean(pet[2]));continue}
  if(/^(?:我)?(?:一直|平时|从来|以后|真的|已经|现在|完全|再也|向来|都)*(?:戒酒|不(?:能|再|再?爱|再?喜欢)?(?:喝酒|饮酒|碰酒)|滴酒不沾|酒精过敏)/.test(s)){
   put('sober','profile','饮酒边界','不喝酒，不要递酒或劝酒');continue
  }
  if(/^(?:我)?(?:已经)?(?:可以喝酒了|不再戒酒|取消禁酒|又喝酒了)/.test(s)){drop.add('sober');continue}
  if(!pin&&(progress.test(part)||/^(?:我)?(?:下个月|下周|周[一二三四五六日末]|终于|完成了|画完了|收到了|准备去)/.test(s)))extraEvents.push(part);
  if(/^(?:我)?(?:不喜欢|不想|不爱|讨厌)(?:你)?(?:说教|讲道理|连着提问|问个不停|一直反问)/.test(s)){put('tone','profile','聊天偏好','少提问，不要说教');continue}
  if(singleTopic)s=s.replace(/^(?:改成|换成|改为)/,'最喜欢');
  const p=s.match(/^(?:我)?(?:现在|以后|平时|一直都|一直|其实|真的|向来|也|还是|已经|更|特别|非常|很|比较|再也)*(最喜欢的?|最爱喝|最爱吃|最爱|不再喜欢|不再爱|不再喝|不再吃|不喜欢|不爱|不吃|不喝|不碰|讨厌|只喜欢|喜欢的?|爱喝|爱吃|爱听|偏爱|偏好|习惯喝|爱好是|改喝|换喝|改吃|只喝|只吃|忌口是)(.+)$/);
  if(p){
   const op=p[1];
   let v=clean(p[2].split('而不是')[0]).replace(/^的?(?:喝的?饮料|喝的?东西|吃的?东西|饮品|饮料|颜色|水果|食物|音乐|季节|花|爱好|口味|喝的|吃的|听的)?(?:就是|是|为|从.{1,20}改成了?)/,'');
   if(!v||v.length>54||/^(?:你|我俩|梵|醺儿|什么|这种|这样|那个|这次|今天|你能|这个|刚刚|和你|跟你|哪|谁|听你|不是|一点|点|过|了|东西|的是)|的话|会不会|可不可以/.test(v))continue;
   const t=tags(op+v);
   const topic=/喝/.test(op+v)?'饮品':/吃/.test(op+v)?'食物':t[0]||singleTopic||'爱好';
   v=v.replace(/^(?:喝|吃|听)/,'');
   const neg=/不|讨厌|忌口/.test(op);
   if(!v)continue;
   const preferred=/最|改|只|换/.test(op)||/更喜欢|现在喜欢|改成|换成/.test(part)||singleTopic===topic;
   for(let value of v.split(/、|以及|还有/).map(trim).filter(Boolean)){
    const vkey=key(value);
    const id=neg?'no:'+vkey:preferred?'fav:'+topic:'like:'+vkey;
    drop.add((neg?'like:':'no:')+vkey);
    if(neg){singleTopic=topic;drop.add('match:'+vkey)}
    if(preferred&&!neg)drop.add('like:'+vkey);
    put(id,'profile',(neg?'不喜欢 · ':preferred?'最爱 · ':'喜欢 · ')+topic,value)
   }
   continue;
  }
  if(pin&&part.length<=160)put('pin:'+key(part),'pin','特意叮嘱',part);
 }
 if(!omitted&&!result.length&&!drop.size&&progress.test(raw))
  put('event:'+key(short(raw)),'episode','约定进展',short(raw));
 if(extraEvents.length&&(omitted||result.length&&!result.some(r=>r.kind==='episode'))){
  const v=short(extraEvents.join('，'));
  put('event:'+key(v),'episode','聊过的事',v)
 }
 if(!omitted&&result.length===0&&drop.size===0&&(raw.length>=5||extraEvents.length)&&
   !/^(?:你好|早上好|晚上好|晚安|亲爱的|你是|你觉得|你知道|讲一个|帮我|给我|我想听|你能|你会|你叫|不要|忘掉|忘记|我没事|请问|我们当时|当初|那一晚|这一杯|能不能|请你|能否|假设)/.test(raw)&&
   (extraEvents.length||/我|明[天晚早]|昨天|今天|下周|下个月|最近|前天|刚刚|上次|终于|周[一二三四五六日末]|了$/.test(raw)))
  put('event:'+key(short(raw)),'episode','聊过的事',short(raw));
 return {result,drop};
}
function stale(map,{result,drop}){
 const remove=new Set();
 for(const k of drop){
  if(k.startsWith('match:')){
   for(const o of map.values())if(o.id.startsWith('fav:')&&key(o.value)===k.slice(6))remove.add(o.id);
  }else if(map.has(k))remove.add(k)
 }
 for(const row of result){
  const old=map.get(row.id);
  if(row.kind==='profile'&&old&&key(old.value)!==key(row.value))remove.add(row.id);
  if(row.id==='ban'&&map.has('name')&&key(map.get('name').value)===key(row.value))remove.add('name');
  if(row.id==='name'&&map.has('ban')&&key(map.get('ban').value)===key(row.value))remove.add('ban');
 }
 return remove
}
function revision(map,q){return stale(map,extract(q))}
function merge(map,text,reply,turn,origin,at){
 const parsed=extract(text),{result}=parsed;
 const remove=stale(map,parsed);
 remove.forEach(k=>map.delete(k));
 const saved=[];
 for(const row of result){
  // Reconfirming a fact must not invalidate its diary links or trigger a new page.
  if(origin==='对话'&&row.kind==='profile'){
   if(map.get(row.id)?.value===row.value)continue;
   if(row.id.startsWith('like:')&&Array.from(map.values()).some(r=>r.id.startsWith('fav:')&&key(r.value)===key(row.value)))continue
  }
  const rec={...row,origin,at,turn};
  if(row.kind==='episode'&&reply&&!avoid.test(reply))rec.answer=short(reply).slice(0,92);
  map.set(row.id,rec);saved.push(rec)
 }
 return {saved,remove}
}
function grams(s){
 s=key(s.replace(/请问|记得|之前|什么|那个|你说|还记|我是|上次|我们|怎么|我的|聊天|我说|有点|还是|最近|吗|啊|呢|[，、？！。]/g,''));
 const g=new Set();
 for(let i=1;i<s.length;i++)g.add(s.slice(i-1,i+1));
 return g
}
function choose(map,q,recent=[],ranked=new Map(),used=[],clock=Date.now()){
 const topic=tags(q),qg=grams(q),earlier=/上次|之前|以前|昨天|还记|记不记|提过|聊过|上回|那天|前几天|我们聊了|说过/.test(q);
 const now=extract(q),ignore=new Set([...stale(map,now),...now.result.map(n=>n.id)]);
 const isPrefs=/喜欢|爱好|偏好|口味|最爱|忌口|讨厌|最怕|平时|来一杯|给我推荐/.test(q)&&now.result.length===0;
 const hit=[];
 for(const row of map.values()){
  const {id,kind,value}=row,title=row.title||row.label||'往事';
  if(ignore.has(id)||recent.includes(value))continue;
  if(kind==='episode'&&row.origin!=='V5'&&/昨天|昨晚|前天/.test(q)){
   const d=new Date(clock);d.setDate(d.getDate()-(/前天/.test(q)?2:1));
   if(new Date(row.at).toDateString()!==d.toDateString())continue
  }
  const words=grams(title+value);
  const overlap=Array.from(qg).filter(g=>words.has(g)).length;
  const match=tags(title+value).filter(t=>topic.includes(t)).length;
  let score=overlap*4+match*7+(ranked.get(id)||0);
  if(['name','sober','tone','ban'].includes(id))score+=25;
  if(kind==='pin'&&(/叮嘱|要你记住|特意|让你记住/.test(q)||score>0))score+=6;
  if(kind==='profile'&&isPrefs&&(!topic.filter(t=>t!=='称呼').length||match))score+=4;
  if(kind==='profile'&&/最爱/.test(title)&&isPrefs&&match)score+=4;
  if(kind==='profile'&&id.startsWith('no:')&&/最爱|喜欢.*(什么|哪)/.test(q)&&!/不喜欢|讨厌|忌口|不爱|不吃|不喝/.test(q))continue;
  if(kind==='episode'&&earlier&&!topic.length&&!/那晚|当初|最后.{0,4}杯|选择|灵魂|女神|万魔殿/.test(q))score+=3;
  if(kind==='episode'&&score<3)continue;
  if(score>0)hit.push({row,score})
 }
 hit.sort((a,b)=>b.score-a.score||b.row.at-a.row.at);
 const out=[];let budget=400,events=0;
 for(const {row} of hit){
  if(row.kind==='episode'&&++events>2)continue;
  const wantReply=/你.{0,7}(回答|说过|说了|建议|给我|安慰|回复)|当时怎么说/.test(q);
  const date=['V5','文本导入'].includes(row.origin)?'旧对话':new Date(row.at).toLocaleDateString('zh-CN');
  const label=row.kind==='episode'?date+'用户曾说':row.title||row.label||'往事';
  let val=row.value;
  if(row.answer&&wantReply)val+='（当时梵的回复，仅供回顾：'+row.answer+'）';
  if(budget<label.length+5)break;
  out.push({label,value:val.slice(0,budget-label.length)});used.push(row);budget-=val.length+label.length;
  if(out.length===7)break
 }
 return out;
}
const rows=new Map();
let db;
function tx(op){
 return new Promise((resolve,reject)=>{
  const t=db.transaction('entries','readwrite');const s=t.objectStore('entries');
  t.oncomplete=resolve;t.onabort=()=>reject(t.error);t.onerror=()=>reject(t.error);op(s)
 })
}
async function reload(){
 const list=await new Promise((resolve,reject)=>{const r=db.transaction('entries').objectStore('entries').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 rows.clear();for(const v of list){v.title||=v.label||'往事';rows.set(v.id,v)}
}
async function inherit(version='v15'){
 if(!indexedDB.databases)return null;
 const name='pandemonium.after.'+version;
 if(!(await indexedDB.databases()).some(x=>x.name===name))return null;
 const old=await new Promise((ok,no)=>{const r=indexedDB.open(name);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onupgradeneeded=()=>r.transaction.abort()});
 try{
  const saved=await new Promise((ok,no)=>{const r=old.transaction('entries').objectStore('entries').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  await tx(s=>{for(const row of saved)if(row.id&&row.value&&!rows.has(row.id))s.put(row)});
  await reload();return saved.length
 }finally{old.close()}
}
async function cacheVectors(batch,vec){
 await tx(s=>batch.forEach((orig,i)=>{
  const r=s.get(orig.id);
  r.onsuccess=()=>{
   const entry=r.result;
   if(entry&&entry.value===orig.value&&entry.at===orig.at){
    entry.vec=vec[i];s.put(entry);
    const here=rows.get(orig.id);if(here?.value===orig.value)here.vec=vec[i]
   }
  }
 }))
}
async function open(){
 db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open('pandemonium.after.v16',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('entries',{keyPath:'id'});
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 });
 await reload()
}
async function learn(pairs,origin='对话'){
 await reload();
 const tmp=new Map(rows),writes=[];
 pairs.forEach(([u,a,id],i)=>writes.push(merge(tmp,u,a,id,origin,Date.now()-pairs.length+i)));
 await tx(s=>{for(const w of writes){for(const id of w.remove)s.delete(id);for(const row of w.saved)s.put(row)}});
 await reload();return writes.flatMap(w=>w.saved)
}
function edited(row,value){
 const rec={...row,value,origin:'手动',at:Date.now()};
 if(row.kind==='episode'){
  rec.at=row.at;rec.turn=crypto.randomUUID();
  rec.transient=joinTime(value).split(/[，,。！!；;]/).some(transient);
  if(['V5','文本导入'].includes(row.origin))rec.origin=row.origin
 }
 delete rec.answer;delete rec.vec;
 const old=[row.id],k=key(value);
 // A preference's identifier follows its content, even when edited by hand.
 if(/^(like|no|pin|event):/.test(row.id))rec.id=row.id.split(':')[0]+':'+k;
 if(/^(like|no|fav):/.test(row.id)){
  for(const other of rows.values()){
   if(/^(like|no|fav):/.test(other.id)&&key(other.value)===k)old.push(other.id)
  }
 }
 if(row.id==='name'&&rows.get('ban')?.value===value)old.push('ban');
 if(row.id==='ban'&&rows.get('name')?.value===value)old.push('name');
 return {rec,old}
}
async function edit(row,value){
 if(row.value===value)return;
 const {rec,old}=edited(row,value);
 await tx(s=>{for(const id of old)s.delete(id);s.put(rec)});await reload()
}
async function change(rec,remove=false){
 await tx(s=>{if(!rec)s.clear();else if(remove)s.delete(rec.id);else s.put(rec)});await reload()
}
async function forget(records){
 // Compare against the confirmed selection inside one transaction so another
 // window's edit can never turn a stale confirmation into a partial deletion.
 let mismatch=false;
 try{
  await tx(s=>{
   for(const expected of records){
    const r=s.get(expected.id);
    r.onsuccess=()=>{
     const actual=r.result;
     if(!actual||['value','at','turn'].some(k=>actual[k]!==expected[k])){
      mismatch=true;s.transaction.abort();return
     }
     s.delete(expected.id)
    }
   }
  })
 }catch(err){
  if(mismatch)throw new Error('记忆已被其他窗口更改，请重新确认。');
  throw err
 }finally{await reload()}
}
return {rows,open,reload,learn,change,forget,edit,edited,choose,merge,extract,revision,avoid,inherit,cacheVectors};
})();
if(typeof module!=='undefined')module.exports=Mind;
