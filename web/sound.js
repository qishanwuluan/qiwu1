'use strict';
// Local soundtrack. Never connect this source to the microphone stream.
const Sound=(()=>{
 const player=new Audio();
 player.loop=true;
 player.preload='none';
 let enabled=false,fade,phase='idle',request=0,calling=false;
 function volume(){
  clearInterval(fade);
  const target=(calling||phase==='record'?0:phase==='voice'?.19:1)*(prefs.musicLevel/100);
  const origin=player.volume;
  if(calling||phase==='record'||player.paused){player.volume=target;return}
  const t=performance.now(),duration=target<origin?140:530;
  fade=setInterval(()=>{
   const k=Math.min((performance.now()-t)/duration,1);
   player.volume=origin+(target-origin)*k;
   if(k===1)clearInterval(fade)
  },20)
 }
 function duck(to){phase=to;volume()}
 function close(){
  ++request;enabled=false;player.pause();clearInterval(fade);
  $('#musicToggle').textContent='播放'
 }
 async function play(){
  const id=++request;
  const path='/music/'+String(prefs.track).padStart(2,'0')+'.mp3';
  if(!player.src.endsWith(path))player.src=path;
  volume();
  try{
   await player.play();
   if(id!==request)return;
   enabled=true;$('#musicToggle').textContent='暂停';
   $('#musicInfo').textContent='单曲循环 · 对话时轻放，录音时静音'
  }catch{
   if(id===request){close();$('#musicInfo').textContent='未能播放，请检查本机 DLC 音轨。'}
  }
 }
 async function setup(){
  const menu=$('#track'),knob=$('#musicLevel');
  try{
   const tracks=await (await fetch('/tracks.json')).json();
   tracks.forEach(([name,sec],i)=>{
    const duration=Math.floor(sec/60)+'分'+String(sec%60).padStart(2,'0')+'秒';
    menu.add(new Option(String(i+1).padStart(2,'0')+'　'+name+'　'+duration,i+1))
   });
   if(!tracks[prefs.track-1])prefs.track=2;
   menu.value=prefs.track;
   menu.onchange=()=>{prefs.track=Number(menu.value);save();if(enabled)play()};
   knob.value=prefs.musicLevel;
   const dial=()=>{$('#musicNumber').textContent=prefs.musicLevel+'%';volume()};
   knob.oninput=()=>{prefs.musicLevel=Number(knob.value);dial();save()};
   dial();$('#musicToggle').onclick=()=>enabled?close():play();
   addEventListener('pagehide',close)
  }catch{$('#disc').hidden=true}
 }
 return {setup,duck,close,call(on){calling=on;volume()}}
})();
