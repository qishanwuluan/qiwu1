'use strict';
// Two independent rankings. Chinese bigrams and topic aliases also work with the encoder offline.
const Recall=(()=>{
const groups=['面试|应聘|找工作|招聘|求职|入职|录用','考试|考研|考场|考得|成绩','画册|绘本|插画|画稿|画完|画了|编辑|出书','生日|生辰|过生日','拍照|摄影|相机','小猫|猫咪|猫猫|喵星人','旅行|出游|旅游|度假','心情不好|低落|难过|伤心|委屈','饮料|饮品|爱喝|口渴|喝什么|喝的|咖啡|乌龙|奶茶|花茶','延期|改期|推迟|延后'];
function terms(s){
 const clean=s.toLowerCase().replace(/你还记得|记不记得|上次|上回|什么|那次|记得|前几天|以前|昨天|最近|之前|告诉你|我的|那件事|后来|怎么样|聊到|聊过|提到|我们|说过/g,' ');
 const list=[];
 for(const word of clean.match(/[\u3400-\u9fff]+|[a-z0-9]+/g)||[]){
  if(/^[a-z0-9]/.test(word))list.push(word);
  else for(let i=1;i<word.length;i++)list.push(word.slice(i-1,i+1))
 }
 groups.forEach((pattern,i)=>{if(new RegExp(pattern).test(s))list.push('@'+i)});
 return list
}
function cosine(a,b){
 if(!a?.length||a.length!==b?.length)return 0;
 let xy=0,xx=0,yy=0;
 for(let i=0;i<a.length;i++){xy+=a[i]*b[i];xx+=a[i]*a[i];yy+=b[i]*b[i]}
 return xy/Math.sqrt(xx*yy||1)
}
function rank(rows,q,vector,now=Date.now()){
 const tokens=new Set(terms(q)),df=new Map(),pool=[];
 const recent=/上次|上回|刚才|前几天|上周|那天|还记得|说过|之前|聊过|提到|提过/.test(q);
 const day=/前天/.test(q)?2:/昨天|昨晚/.test(q)?1:/今天|今日/.test(q)?0:null;
 const since=new Date(now);since.setHours(0,0,0,0);
 if(day!==null)since.setDate(since.getDate()-day);
 const until=new Date(since);until.setDate(since.getDate()+1);
 for(const row of rows.values()){
  if(row.kind==='episode'&&day!==null&&recent&&row.origin!=='V5'&&(row.at<+since||row.at>=+until))continue;
  const words=terms(row.value),tf=new Map();
  for(const k of words)if(tokens.has(k))tf.set(k,(tf.get(k)||0)+1);
  for(const k of tf.keys())df.set(k,(df.get(k)||0)+1);
  pool.push({row,n:words.length,tf,sem:cosine(vector,row.vec),bm:0})
 }
 const n=pool.length,avg=pool.reduce((s,p)=>s+p.n,0)/n||1;
 for(const p of pool)for(const [k,f] of p.tf){
  const count=df.get(k),idf=Math.log(1+(n-count+.5)/(count+.5));
  p.bm+=idf*f*2.2/(f+1.2*(.32+.68*p.n/avg))*(k[0]==='@'?1.2:1)
 }
 const fused=new Map();
 function add(arr,weight){
  arr.slice(0,6).forEach(({row},i)=>fused.set(row.id,(fused.get(row.id)||0)+weight/(6+i)))
 }
 add(pool.filter(p=>p.bm>0).sort((a,b)=>b.bm-a.bm||b.row.at-a.row.at),60);
 const sv=pool.filter(p=>p.sem>=(recent?.49:.595)).sort((a,b)=>b.sem-a.sem);
 add(sv.filter(p=>p.sem>=sv[0].sem-.055),65);
 if(day!==null&&/聊|说|提|忙|记得|做了/.test(q))add(pool.filter(p=>p.row.kind==='episode'&&p.row.origin!=='V5'&&p.row.at>=+since&&p.row.at<+until).sort((a,b)=>b.row.at-a.row.at),60);
 return fused
}
let encoder='waiting',indexing=false,retry=0;
async function embed(texts,signal){
 if(Date.now()<retry||signal?.aborted)return [];
 const guard=AbortSignal.timeout(4200);
 try{
  const r=await post('embed',{texts},signal?AbortSignal.any([signal,guard]):guard);
  const vec=(await r.json()).vectors;
  if(vec?.length!==texts.length)throw Error();
  encoder='online';return vec
 }catch{
  if(!signal?.aborted){encoder='offline';retry=Date.now()+90000}
  return []
 }
}
async function index(){
 if(indexing||!canRemember()||!alive||!prefs.semantic)return;
 const batch=Array.from(Mind.rows.values()).filter(r=>!r.vec).sort((a,b)=>b.at-a.at).slice(0,10);
 if(!batch.length)return;
 indexing=true;
 try{
  const v=await embed(batch.map(r=>r.value));
  if(v.length&&canRemember()&&prefs.semantic){
   await Mind.cacheVectors(batch,v);
   setTimeout(index,450)
  }
 }catch{}finally{indexing=false}
}
async function query(q,signal){
 if(!canRemember()||!prefs.semantic||!Mind.rows.size||q.length<3||Mind.avoid.test(q))return;
 if(!Array.from(Mind.rows.values()).some(r=>r.vec))await index();
 return (await embed([q.slice(0,200)],signal))[0]
}
return {rank,index,query,cosine,get status(){return encoder}};
})();
if(typeof module!=='undefined')module.exports=Recall;
