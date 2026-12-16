import { describe, expect, it } from 'vitest';
import { SCRIPT, defaultDeploy, level, officers, restoreBattleControl } from '../src/data/game';
import { aiStep, autoPhase, canCommand, doWait, endPhase, newBattle } from '../src/rules/turn';
import type { Battle, CombatMode, Roster } from '../src/rules/types';
import { decryptSaveText, encryptSaveText } from '../src/save-crypto';
import { startStory, nextStep, restoreStoryPosition, type Story, type StoryApi } from '../src/story';
import { storyText } from '../src/i18n/story-localization';

const ids = SCRIPT.steps.flatMap(s => s.t === 'battle' ? [s.level] : []);
const roster: Roster = Object.fromEntries(Object.entries(officers).map(([id,o]) => [id,{level:o.level,exp:0,items:[]}]));
const modes: CombatMode[] = ['normal','special'];
const api: StoryApi = {
  join(s,id) {
    if (!s.party.includes(id)) s.party.push(id);
    s.roster[id] ??= { level:officers[id]?.level ?? 1, exp:0, items:[] };
  },
  away(s,id) { s.party=s.party.filter(k=>k!==id); },
};
const choiceState = (pc:number) => {
  const state=startStory(SCRIPT,{party:['liu_bei','guan_yu','zhang_fei','sun_qian','yi_ji','xu_shu']});
  // Choice fixtures must retain the scene identity already established by the original stage step.
  const stage = SCRIPT.steps.slice(0,pc).reverse().find(s => s.t==='stage');
  if (!stage || stage.t!=='stage') throw Error('No original stage for choice '+pc);
  state.section=stage.id;
  state.pc=pc;
  return state;
};
const choose = (state: Story, answer: number, stop: () => boolean) => {
  for (let n=0, step=nextStep(SCRIPT,state,answer,api); step&&n<400; n++,step=nextStep(SCRIPT,state,0,api)) {
    if(stop()) return;
  }
  if(!stop()) throw Error('Original route did not reach expected state: '+state.pc);
};
describe('Original chapter two interaction semantics',()=>{
  it('preserves every Long Trung choice loop and recruits Khổng Minh exactly once',()=>{
    const state=choiceState(3749);
    for(const [pc,correct,next] of [[3749,2,3768],[3768,0,3784],[3784,1,3803],[3803,0,3820],[3820,3,null]] as const){
      expect(state.pc).toBe(pc);
      const step=SCRIPT.steps[pc];
      if(step.t!=='choice')throw Error('Original choice changed');
      expect(step.options.map((o,i)=>storyText('vi-VN','campaign:yingjiezhuan:choice:'+pc,i,o.label))).toEqual(['Hỏi','Lắng nghe','Thuyết phục','Khóc']);
      for(let wrong=0;wrong<4;wrong++){
        if(wrong===correct)continue;
        choose(state,wrong,()=>state.pc===pc);
        expect(state.party.includes('zhuge_liang')).toBe(false);
      }
      choose(state,correct,()=>next===null?state.party.includes('zhuge_liang'):state.pc===next);
    }
    expect(state.party.filter(id=>id==='zhuge_liang')).toHaveLength(1);
  });
  it.each([[3930,0,'c2_s3_b3','orig_route_c2_s3_b1',1],[3930,1,'c2_s3_b2','orig_route_c2_s3_b1',0],[4199,0,'c2_s3_b6','orig_route_c2_s3_b5',0],[4199,1,'c2_s3_b7','orig_route_c2_s3_b5',1]] as const)('keeps original choice %i option %i → %s',(pc,answer,battle,flag,want)=>{
    const state=choiceState(pc);
    state.flags[flag]=0;
    choose(state,answer,()=>state.resume?.t==='camp');
    expect(state.resume?.id).toBe(battle);
    expect(state.flags[flag]).toBe(want);
    const saved=JSON.parse(JSON.stringify(state)) as Story;
    saved.pc=-1;
    expect(restoreStoryPosition(SCRIPT,saved)).toBe(true);
    expect(saved).toEqual(state);
  });
});

describe('All native battles in both combat modes — deterministic continuation',()=>{
  it('has exactly 70 unique battle definitions',()=>{
    expect(ids).toHaveLength(70);
    expect(new Set(ids).size).toBe(70);
  });
  it.each(ids.flatMap((id,n)=>modes.map(mode=>({id,mode,seed:n+1}))))('$id / $mode: initializes, advances, restores and continues',async ({id,mode,seed})=>{
    const lv=level(id)!;
    const deploy=defaultDeploy(id,Object.keys(roster),roster);
    expect(deploy.length).toBeGreaterThan(0);
    const {b}=newBattle(lv,seed,roster,{deploy,combatMode:mode});
    expect(b.combatMode).toBe(mode);
    expect(b.terrain).toHaveLength(b.w*b.h);
    expect(new Set(b.units.map(u=>u.slot)).size).toBe(b.units.length);
    const live= b.units.filter(u=>u.on);
    expect(new Set(live.map(u=>u.x+','+u.y)).size).toBe(live.length);
    // Exercise the real manual wait command before enemy/ally phases, then
    // take a serialized snapshot at the next phase boundary.
    const manual=b.units.find(u=>canCommand(b,u));
    if(manual)doWait(b,manual.slot);
    const advance=(state:Battle)=>state.stage==='player'?endPhase(state):autoPhase(state)?aiStep(state):[];
    let n=0;
    while(b.round<2&&(b.stage==='player'||autoPhase(b))&&n++<3000)advance(b);
    expect(n).toBeLessThan(3000);
    const saved=JSON.stringify(b);
    const restored=JSON.parse(await decryptSaveText(await encryptSaveText(saved))) as Battle;
    restoreBattleControl(restored);
    expect(JSON.stringify(restored)).toBe(saved);
    // The same canonical state must emit the same next events after restore.
    for(let i=0;i<25&&(b.stage==='player'||autoPhase(b));i++){
      expect(advance(restored)).toEqual(advance(b));
      expect(restored).toEqual(b);
    }
    expect(Number.isFinite(b.rng)).toBe(true);
    for(const u of b.units){
      expect([u.hp,u.mp,u.morale].every(Number.isFinite)).toBe(true);
    }
  },15000);
});
