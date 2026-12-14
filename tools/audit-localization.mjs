// Source-guard inventory. No machine translation, no changes to canonical game data.
import { readFileSync } from 'node:fs';
const load = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const game=load('src/data/game.json'), vi=load('src/i18n/vi-story.json'), stages=load('src/data/stages.json');
const scopeMain='campaign:yingjiezhuan';
const campaignRooms=new Map(game.steps.filter(s=>s.t==='room').map(s=>[s.id,s]));
const rows=new Map(), opening=new Set();
const sections=new Map();
// The original main interpreter advances through title-delimited sections. Scene and room IDs carry the same native section prefix.
let currentSection='c0_s0';
const sectionOfMain=new Map();
for(const [i,step] of game.steps.entries()){
  if(step.t==='title') { const stage=game.steps.slice(i+1).find(s=>s.t==='stage'); const match=stage?.id.match(/^c\d+_s\d+/); if(match) currentSection=match[0]; }
  sectionOfMain.set(i,currentSection);
}

const key=(scope,index)=>scope+'#'+index;
function add(scope,i,source,required=false) {
  if(typeof source!=='string'||!source.trim()) return;
  const k=key(scope,i);
  if(rows.has(k)&&rows.get(k).source!==source) throw Error('Source collision: '+k);
  rows.set(k,{scope,i,source});
  if(required) opening.add(k);
  const section=scope===scopeMain?sectionOfMain.get(i):scope.startsWith(scopeMain+':choice:')?sectionOfMain.get(Number(scope.split(':').at(-1))):scope.match(/(?:^|:|orig_)(c\d+_s\d+)_/)?.[1];
  if(section){ if(!sections.has(section))sections.set(section,new Set()); sections.get(section).add(k); }
}
for(const [i,s] of game.steps.entries()){
  if(['say','text','title','choice','ending'].includes(s.t)) add(scopeMain,i,s.text,i<2610&&s.t!=='title');
  if(s.t==='choice') for(const [j,o] of (s.options??[]).entries()) add(scopeMain+':choice:'+i,j,o.label,i<2610);
}
for(const [id,steps] of Object.entries(game.scenes)) for(const [i,s] of steps.entries()){
  const required=/^orig_c[01]_/.test(id);
  add('scene:'+id,i,s.text,required);
  if(s.t==='choice') for(const [j,o] of (s.options??[]).entries()) add('scene:'+id+':choice:'+i,j,o.label,required);
}
for(const [id,stage] of Object.entries(stages)){
  const required=/^c[01]_/.test(id);
  for(const [who,e] of Object.entries(stage.room?.talks??{})){
    for(const [i,s] of (e.steps??[]).entries()) add('room:'+id+':'+who,i,s.text,required);
    add('room:'+id+':'+who+':prompt',0,e.prompt,required);
    for(const [i,s] of (e.after??[]).entries()) add('room:'+id+':'+who+':after',i,s.text,required);
  }
  for(const [room,info] of Object.entries(stage.rooms??{})){
    for(const [who,steps] of Object.entries(info.talks??{})) for(const [i,s] of steps.entries()) add('room:'+room+':'+who,i,s.text,required);
    add('room:'+room+':next:prompt',0,info.next?.prompt?.text,required);
    for(const [i,o] of (campaignRooms.get(room)?.options??[]).entries()) add('room:'+room+':option:'+i+':prompt',0,o.prompt?.text,required);
  }
}
const valid=new Set(), stale=[];
for(const [scope,entries] of Object.entries(vi)) for(const [i,e] of Object.entries(entries)){
  const k=key(scope,i);
  if(rows.get(k)?.source===e.source&&typeof e.vi==='string'&&e.vi.trim()) valid.add(k);
  else stale.push({scope,i,source:e.source,actual:rows.get(k)?.source??null});
}
const count=filter=>{const selected=[...rows.entries()].filter(([k,row])=>filter(row,k));return {total:selected.length,localized:selected.filter(([k])=>valid.has(k)).length};};
const openingMissing=[...opening].filter(k=>!valid.has(k)).map(k=>rows.get(k));
const scoped=(section)=>[...(sections.get(section)??[])].filter(k=>{const r=rows.get(k);return !(r.scope===scopeMain&&game.steps[r.i]?.t==='title')&&(!r.scope.startsWith('scene:')||r.scope.startsWith('scene:orig_'));});
const sectionReport=Object.fromEntries([...sections.keys()].sort().map(section=>{const keys=scoped(section);return [section,{total:keys.length,localized:keys.filter(k=>valid.has(k)).length,missing:keys.filter(k=>!valid.has(k)).length}];}));
const requiredSections=process.argv.filter(a=>a.startsWith('--strict-section=')).map(a=>a.slice('--strict-section='.length));
const sectionFailures=requiredSections.flatMap(section=>!sections.has(section)?[{section,error:'unknown section'}]:scoped(section).filter(k=>!valid.has(k)).map(k=>rows.get(k)));
const summary={sections:sectionReport,sectionFailures,uniqueRecords:{total:rows.size,localized:valid.size},campaign:count(r=>r.scope===scopeMain),scenes:{count:Object.keys(game.scenes).length,...count(r=>r.scope.startsWith('scene:'))},choices:count(r=>r.scope.includes(':choice:')),rooms:count(r=>r.scope.startsWith('room:')),opening:{...count((r,k)=>opening.has(k)),battles:Object.keys(game.battles).filter(k=>/^c[01]_/.test(k)).length,main:count((r,k)=>opening.has(k)&&r.scope===scopeMain),scenes:count((r,k)=>opening.has(k)&&r.scope.startsWith('scene:')),choices:count((r,k)=>opening.has(k)&&r.scope.includes(':choice:')),rooms:count((r,k)=>opening.has(k)&&r.scope.startsWith('room:'))},records:valid.size,stale,openingMissing,note:'Nonempty original text and choices. Chapter titles, captions, room buttons, artwork and auxiliary UI use other surfaces and are not certified by this inventory.'};
console.log(JSON.stringify(summary,null,2));
if(stale.length||sectionFailures.length||(process.argv.includes('--strict-opening')&&openingMissing.length)) process.exitCode=1;
