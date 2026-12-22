'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pick,available}=require('../web/performance.js');
const catalog=require('../web/catalog.json');
test('Every gallery entry resolves to a resting face and has a finite duration',()=>{
 assert.equal(Object.keys(catalog).length,56);
 for(let id=1;id<=56;id++){
  const item=catalog[id];assert.equal(item.id,id);
  assert.equal(catalog[item.face].kind,'face');
  if(item.kind!=='face')assert.ok(item.loops*item.ms>0);
 }
});
test('Mood-aware idle and tap never automatically offer drinks or interrupt quiet',()=>{
 for(const m of ['calm','shy','glad','soft','tease','care','quiet','sleepy'])
  for(let n=0;n<15;n++)for(const t of [true,false]){
   const id=pick(m,33,t,n);
   if(!t&&m==='quiet'){assert.equal(id,0);continue}
   assert.ok(catalog[id]);
   assert.ok(id>=14);assert.notEqual(id,33);
   if(!t)assert.equal(catalog[id].kind,'face')
  }
});
test('Static, disabled, background, bedtime, live speech and panels take priority',()=>{
 const p={motion:true,still:false},s={front:true,panel:false,busy:false,bedtime:false};
 assert.ok(available(p,s));
 for(const k in p)assert.ok(!available({...p,[k]:!p[k]},s));
 for(const k in s)assert.ok(!available(p,{...s,[k]:!s[k]}));
});
