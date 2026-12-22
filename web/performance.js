'use strict';
// Transient expressions belong to the scene, never to a conversation turn.
const Acting=(()=>{
 const resting={calm:[34,35],shy:[35,46],glad:[35,38],soft:[33,35],tease:[35,36],care:[34,39],quiet:[],sleepy:[34,44]};
 const taps={calm:[26,28,35],shy:[28,46],glad:[26,38,18],soft:[28,35],tease:[50,36,15],care:[34,39],quiet:[34],sleepy:[44,34]};
 function pick(mood,face,tap,index){
  const ids=(tap?taps:resting)[mood]||[];
  const other=ids.filter(id=>id!==face);
  return other.length?other[index%other.length]:0
 }
 function available(preferences,state){
  return preferences.motion&&!preferences.still&&state.front&&!state.panel&&!state.busy&&!state.bedtime
 }
 let turn=0,cooldown=0,settle=0;
 function open(){
  return available(prefs,{front:alive&&stage==='ready'&&!document.hidden&&document.hasFocus(),
    panel:!!document.querySelector('dialog[open]'),busy:active||Voice.busy(),bedtime:soul.bedtime})
 }
 function react(tap){
  if(!open()||performance.now()<cooldown||displayId!==faceId)return;
  if(!tap&&(!prefs.ambient||soul.hold||Rhythm.quiet(prefs,Date.now())||
    Date.now()-interacted<9000||$('#draft').value.trim()||document.body.classList.contains('clean')))return;
  const mood=Life.mood(soul,Date.now()),id=pick(mood,faceId,tap,turn++);
  if(!id)return;
  if(tap)touch();
  cooldown=performance.now()+(tap?1900:2600);
  pose(id,true,{rest:faceId,hold:tap?1580:2050})
 }
 function waitFor(run,id){
  clearTimeout(settle);
  if(!prefs.motion||prefs.still)return;
  settle=setTimeout(()=>{
   if(active===run&&!run.committed&&!run.barged&&!run.spoken&&!run.ctrl.signal.aborted&&
      prefs.motion&&!prefs.still&&!Voice.listening())pose(id,false)
  },170)
 }
 function cancel(){clearTimeout(settle)}
 function preview(id){
  if(active||Voice.busy()){say('等这句说完或结束通话后，再来试演吧。');return}
  if(prefs.still||!prefs.motion){say('请在设置里打开对话动作，并关闭静态立绘。');return}
  if(!catalog[id])return;
  $('#drawer').close();touch();cooldown=performance.now()+3000;
  pose(id,true,{rest:catalog[lastClip]?.face||33,hold:2800})
 }
 function layout(){
  const b=$('#touchPortrait'),a=$('#anchor').getBoundingClientRect(),r=$('#portrait').getBoundingClientRect();
  b.disabled=prefs.still||!prefs.motion;
  if(!r.width)return;
  Object.assign(b.style,{left:(r.left-a.left+r.width*.5)+'px',top:(r.top-a.top+r.height*.335)+'px',
    width:Math.max(44,r.width*.156)+'px',height:Math.max(44,r.height*.29)+'px'})
 }
 function init(){
  const ro=new ResizeObserver(layout);ro.observe($('#anchor'));
  $('#touchPortrait').onclick=()=>react(true);
  $('#audition').onclick=()=>preview(Number($('#audition').dataset.id));
  function idle(){
   react(false);
   setTimeout(idle,18000+Math.random()*12000)
  }
  setTimeout(idle,17000);
  layout()
 }
 return {init,layout,waitFor,cancel,pick,available,react,preview}
})();
if(typeof module!=='undefined')module.exports=Acting;
