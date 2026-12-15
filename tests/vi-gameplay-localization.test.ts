/// <reference types="node" />
// Evidence-producing gameplay localization inventory. This exercises the
// actual canonical render text, not a parallel hand-translated report engine.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCRIPT, battleGuide, defaultDeploy, level, officers } from '../src/data/game';
import { STRATEGIES } from '../src/data/strategies';
import { attackForecast, castReason, strategyForecast } from '../src/battle-forecast';
import { battleSpawnTitle, describeBattleEvent } from '../src/battle-event-text';
import { unitWarnings } from '../src/battle-report';
import { TB, attackTargets, knownStrategies, weatherName } from '../src/rules/core';
import { PASSIVE_SKILLS, SKILL_IDS } from '../src/rules/skills';
import { aiStep, autoPhase, canCommand, castTargets, doDrop, doGive, endPhase, giveTargets, newBattle, script } from '../src/rules/turn';
import type { Battle, CombatMode, Ev, Roster } from '../src/rules/types';
import type { TextSurface } from '../src/i18n/runtime-text';
import { vietnameseText } from '../src/i18n/translate';
import { toSimplified } from '../src/zh';
import raw from '../src/data/game.json';

const ids = SCRIPT.steps.flatMap(s=>s.t==='battle'?[s.level]:[]);
const modes: CombatMode[] = ['normal','special'];
const roster: Roster = Object.fromEntries(Object.entries(officers).map(([id,o])=>[id,{level:o.level,exp:0,items:[...(o.items??[])]}]));
const han=/\p{Script=Han}/u;

describe('Native gameplay Vietnamese presentation inventory',()=>{
  it('audits the original 70 definitions, both modes, actual engine reports and tactical previews',()=>{
    const missing: {scope:string;surface:TextSurface;source:string;rendered:string}[]=[];
    const seen=new Set<string>(), missingKeys=new Set<string>(), bySurface:Record<string,number>={};
    const eventTypes=new Set<string>();
    const cases: {id:string;mode:CombatMode;round:number;stage:string;batches:number;events:number}[]=[];
    const check=(scope:string,source:string,surface:TextSurface='ui')=>{
      if(!han.test(source))return;
      const key=surface+'\0'+source;
      if(seen.has(key))return;
      seen.add(key);
      bySurface[surface]=(bySurface[surface]??0)+1;
      const rendered=vietnameseText(source,toSimplified,surface);
      if(han.test(rendered)&&!missingKeys.has(key)){
        missingKeys.add(key);
        missing.push({scope,surface,source,rendered});
      }
    };
    const events=(b:Battle,evs:Ev[])=>{
      for(const ev of evs){
        eventTypes.add(ev.t);
        check(b.level+'/'+b.combatMode+'/'+ev.t,describeBattleEvent(b,ev),'report');
        if(ev.t==='spawn')check(b.level+'/banner',battleSpawnTitle(b,ev));
        if(ev.t==='skill-book')check(b.level+'/banner','缴获技能书・'+PASSIVE_SKILLS[ev.skill].name);
        if(ev.t==='end')check(b.level+'/result',ev.text);
      }
    };
    for(const name of TB.classNames)check('class',name);
    for(const name of TB.terrainNames)check('terrain',name);
    for(let i=0;i<6;i++)check('weather',weatherName(i));
    for(const id of SKILL_IDS){
      check('skill-name',PASSIVE_SKILLS[id].name);
      check('skill-description',PASSIVE_SKILLS[id].description);
      check('skill-book-banner','缴获技能书・'+PASSIVE_SKILLS[id].name);
    }
    for(const id of ids){
      const lv=level(id)!;
      const guide=battleGuide(id)!;
      check(id+'/title',lv.name);
      check(id+'/goal',lv.goal);
      check(id+'/guide',guide.name+'・攻略');
      for(const d of guide.duels){
        check(id+'/duel',d.a+'　VS　'+d.b);
        check(id+'/duel-trigger',d.trigger);
      }
      for(const u of lv.units)check(id+'/native-unit',u.name);
      for(const mode of modes){
        const {b,evs}=newBattle(lv,3,roster,{deploy:defaultDeploy(id,Object.keys(roster),roster),combatMode:mode});
        events(b,evs);
        let nEvents=evs.length;
        const units=b.units.filter(u=>u.on);
        for(const u of units){
          check(id+'/identity',u.name);
          for(const w of unitWarnings(lv,u))check(id+'/warning',w);
          if(!canCommand(b,u))continue;
          for(const target of attackTargets(b,u))check(id+'/attack-preview',attackForecast(b,u,target),'forecast');
          for(const sid of knownStrategies(u)){
            const spec=STRATEGIES[String(sid)];
            if(!spec)continue;
            check(id+'/strategy-menu',spec.name+'　'+spec.mp);
            const ts=castTargets(b,u,sid);
            check(id+'/strategy-reason',castReason(b,u,sid));
            if(spec.area==='all_in_range')check(id+'/strategy-preview',strategyForecast(b,u,sid).text,'forecast');
            else if(ts[0])check(id+'/strategy-preview',strategyForecast(b,u,sid,ts[0]).text,'forecast');
          }
        }
        // Cover every strategy grammar, including high-level strategies that
        // are not yet learned in the opening. These are read-only previews,
        // not assertions of legal casting or campaign completion.
        if(id===ids[0]){
          const actor=units.find(u=>u.slot<15), enemy=units.find(u=>u.slot>=15);
          if(actor&&enemy)for(const [key,spec] of Object.entries(STRATEGIES)){
            const sid=Number(key);
            check('all-strategy-menu',spec.name+'　'+spec.mp);
            check('all-strategy-preview',strategyForecast(b,actor,sid,spec.target==='ally'?actor:enemy).text,'forecast');
            check('all-strategy-choice',spec.name+' · 策略值 −'+spec.mp+'\n可选 2 队 · '+(spec.area==='cross'?'十字':'单体'),'forecast');
          }
        }
        // Deterministic early-turn sampling through three rounds, or until a
        // native terminal state. No trainer or rule changes; player ends turn.
        let batches=0;
        while(b.round<4&&(b.stage==='player'||autoPhase(b))&&batches<6000){
          const next=b.stage==='player'?endPhase(b):aiStep(b);
          batches++;
          nEvents+=next.length;
          events(b,next);
        }
        cases.push({id,mode,round:b.round,stage:b.stage,batches,events:nEvents});
      }
    }
    // Exercise actual inventory and script APIs on the original opening
    // battlefield. Early-turn passive sampling alone does not cover these.
    const rareActions: {mode:CombatMode;events:number;types:string[]}[]=[];
    for(const mode of modes){
      const lv=level(ids[0])!;
      const {b}=newBattle(lv,7,roster,{deploy:['guan_yu','zhang_fei','liu_bei'],combatMode:mode});
      const guan=b.units.find(u=>u.key==='guan_yu')!,zhang=b.units.find(u=>u.key==='zhang_fei')!,liu=b.units.find(u=>u.key==='liu_bei')!;
      expect(giveTargets(b,guan,12).map(u=>u.slot)).toContain(zhang.slot);
      const given=doGive(b,guan.slot,12,zhang.slot);
      expect(guan.items).not.toContain(12);
      expect(zhang.items).toContain(12);
      const dropped=doDrop(b,zhang.slot,12);
      expect(zhang.items).not.toContain(12);
      const gains:Ev[]=[];
      for(let i=0;i<8;i++)script.item(liu,30,gains);
      script.item(liu,31,gains);
      script.gold(b,liu,100,gains);
      expect(liu.items).toHaveLength(8);
      expect(liu.items).not.toContain(31);
      expect(gains.some(ev=>ev.t==='gain'&&ev.text.includes('道具已满'))).toBe(true);
      const rare=[...given,...dropped,...gains];
      events(b,rare);
      rareActions.push({mode,events:rare.length,types:[...new Set(rare.map(ev=>ev.t))]});
    }
    // Original battle data uses guarded drama scenes rather than raw
    // legacy direct-talk triggers. Inventory this instead of assuming.
    let directTalkOps=0;
    const visit=(node:unknown)=>{
      if(!node||typeof node!=='object')return;
      const value=node as Record<string,unknown>;
      if(value.op==='talk')directTalkOps++;
      for(const child of Object.values(value))visit(child);
    };
    visit(raw.battles);
    const result={battleDefinitions:ids.length,modeCases:cases.length,eventTypes:[...eventTypes].sort(),checkedUniqueStrings:seen.size,bySurface,directTalkOps,rareActions,missing,cases,
      limitations:'Source and deterministic early-turn sampling only. Does not certify all reachable script paths, all possible combat outcomes, embedded artwork or full browser/canvas visual playthrough.'};
    mkdirSync('artifacts',{recursive:true});
    writeFileSync('artifacts/gameplay-localization.json',JSON.stringify(result,null,2));
    console.log('Gameplay localization inventory',JSON.stringify({...result,cases:undefined,missing:missing.slice(0,30)}));
    expect(ids.length).toBe(70);
    expect(cases.length).toBe(140);
    expect(directTalkOps).toBe(0);
    expect(cases.filter(c=>c.batches>=6000)).toEqual([]);
    expect(missing,JSON.stringify(missing.slice(0,30))).toEqual([]);
  },120000);
});
