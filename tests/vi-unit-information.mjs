// Information-completeness acceptance on the real Web game. No state mutation.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { assertReadableLines } from './vi-dom-audit.mjs';

function evidence(shots,tag,value){
  mkdirSync(shots,{recursive:true});
  writeFileSync(shots+'/'+tag+'.json',JSON.stringify(value,null,2));
}

export async function assertUnitMeters(page,shots,tag,expectedMode){
  const root=page.locator('#unit .unit-meters');
  await root.waitFor({state:'visible'});
  await page.evaluate(()=>document.fonts.ready);
  const actual=await root.evaluate(dl=>{
    const panel=dl.closest('#unit'), rect=el=>el.getBoundingClientRect().toJSON();
    const textRects=el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>r.toJSON());};
    const scrollTop=panel.scrollTop;
    const before=rect(dl), frame=rect(panel);
    // A long warning/name may legitimately require ordinary inspector scroll.
    if(before.top<frame.top||before.bottom>frame.bottom)dl.scrollIntoView({block:'nearest',inline:'nearest'});
    const rows=[...dl.querySelectorAll('dd[data-meter]')].map(dd=>{
      const label=dd.previousElementSibling, value=dd.querySelector('.unit-meter-value'), bar=dd.querySelector('.bar'), fill=bar?.querySelector('i');
      const cs=bar?getComputedStyle(bar):null;
      return {key:dd.dataset.meter,label:label.textContent,value:value?.textContent??null,
        row:rect(dd),labelRect:rect(label),labelText:textRects(label),valueRect:value?rect(value):null,
        valueText:value?textRects(value):[],bar:bar?rect(bar):null,fill:fill?rect(fill):null,
        percent:fill?.style.width??null,barVisible:!!bar&&cs.display!=='none'&&cs.visibility!=='hidden'};
    });
    const result={mode:document.querySelector('#stage').dataset.combatMode,panel:rect(panel),dl:rect(dl),rows};
    panel.scrollTop=scrollTop;
    return result;
  });
  evidence(shots,tag+'-meters',actual);
  if(expectedMode)assert.equal(actual.mode,expectedMode);
  assert.deepEqual(actual.rows.map(r=>r.key),['hp','morale','mp']);
  assert.deepEqual(actual.rows.map(r=>r.label),['Binh lực','Sĩ khí','Mưu lực']);
  const within=(r,p,t=1.5)=>r.left>=p.left-t&&r.right<=p.right+t&&r.top>=p.top-t&&r.bottom<=p.bottom+t;
  for(const row of actual.rows){
    assert.ok(row.valueRect&&row.valueText.length===1&&row.labelText.length===1,tag+' missing or wrapped numeric row '+JSON.stringify(row));
    assert.ok(within(row.row,actual.panel)&&within(row.labelRect,actual.panel)&&within(row.valueRect,row.row),tag+' clipped meter '+JSON.stringify(row));
    assert.ok(row.labelText.every(r=>within(r,row.labelRect))&&row.valueText.every(r=>within(r,row.valueRect)),tag+' clipped label/value '+JSON.stringify(row));
    assert.ok(row.valueRect.left-row.labelRect.right>=3,tag+' label and number collide '+JSON.stringify(row));
    assert.ok(Math.abs(row.valueRect.right-actual.rows[0].valueRect.right)<=1.5,tag+' numeric columns not aligned '+JSON.stringify(actual));
    const m=row.value.match(row.key==='morale'?/^(\d+)$/:/^(\d+)\/(\d+)$/);
    assert.ok(m,tag+' incomplete numeric value '+JSON.stringify(row));
    // Special-mode HP omission is original Web behavior, not a lost gauge.
    const needsBar=row.key!=='hp'||actual.mode==='normal';
    assert.equal(!!row.bar,needsBar,tag+' wrong mode-specific gauge '+JSON.stringify(row));
    if(needsBar){
      const max=row.key==='morale'?100:Number(m[2]), value=Number(m[1]);
      const percent=max?Math.round(100*value/max):0;
      assert.ok(row.barVisible&&row.bar.width>=10&&row.bar.height>2,tag+' collapsed gauge '+JSON.stringify(row));
      assert.ok(within(row.bar,row.row)&&row.bar.left>=row.labelRect.right+2&&row.valueRect.left>=row.bar.right+2,tag+' gauge overlap '+JSON.stringify(row));
      assert.equal(row.percent,percent+'%',tag+' wrong gauge fill');
      assert.ok(row.fill&&(percent===0||row.fill.width>0),tag+' gauge fill disappeared');
    }
  }
  console.log('PASS complete visible numeric meter rows',tag,actual.mode,actual.rows.map(r=>r.value).join(' / '));
  return actual;
}

async function expectedUnit(page){
  return page.evaluate(async()=>{
    const core=await import('/src/rules/core.ts');
    const items=await import('/src/data/items.ts');
    const {strategyName}=await import('/src/data/strategies.ts');
    const skills=await import('/src/rules/skills.ts');
    const {readLearnedSkills}=await import('/src/skill-books.ts');
    const {unitWarnings}=await import('/src/battle-report.ts');
    const {levelOf}=await import('/src/rules/turn.ts');
    const {convert}=await import('/src/zh.ts');
    const b=window.__yjz.b, slot=Number(document.querySelector('#unit .head').dataset.unitSlot);
    const u=b.units.find(unit=>unit.slot===slot);
    if(!u)throw Error('Inspector is not bound to a live unit slot '+slot);
    const notes=[
      u.acted&&u.mode===7?'本回合已行动':'',
      u.items.length?'道具：'+u.items.map(core.itemName).join('、'):'',
      u.items.filter(items.isEquipment).length?'装备：'+u.items.filter(items.isEquipment).map(items.itemEffect).join('、'):'',
      core.knownStrategies(u).length?'策略：'+core.knownStrategies(u).map(strategyName).join('、'):''
    ].filter(Boolean).map(s=>convert(s));
    const innate=skills.defaultSkillsFor(u);
    const known=b.combatMode==='special'?[...new Set([...innate,...readLearnedSkills(u.learnedSkills)])]:[];
    const passives=known.map(id=>({id,name:convert(skills.PASSIVE_SKILLS[id].name),tag:convert(innate.includes(id)?'天赋':'已学')}));
    return {slot,mode:b.combatMode,name:convert(u.name),level:convert('等级 '+u.level+'　经验 '+u.exp),
      affiliation:convert((u.slot>=15?'敌军':u.mode===7?'我军':'友军')+'　'+core.TB.classNames[u.cls]),
      meters:[u.hp+'/'+core.maxHp(u.cls,u.level),String(u.morale),u.mp+'/'+core.maxMp(u)],
      stats:[core.atk(u),core.def(u),core.moveBudget(u,b),u.str,u.int,u.lead].map(String),
      warnings:convert(unitWarnings(levelOf(b),u).join(' · ')),notes,items:u.items.slice(),passives,
      block:b.combatMode==='special'?convert('格挡 '+skills.blockChance(u.lead,u.confused)+'%'):null,
      noPassives:convert('这支部队没有被动技能'),empty:convert('暂无附加情报。')};
  });
}

export async function assertUnitInformation(page,shots,tag,expectedMode){
  const geometry=await assertUnitMeters(page,shots,tag,expectedMode);
  const expected=await expectedUnit(page);
  const actual=await page.locator('#unit').evaluate(el=>({
    slot:Number(el.querySelector('.head').dataset.unitSlot),
    name:el.querySelector('h2').textContent,level:el.querySelector('.unit-level').textContent,
    affiliation:el.querySelector('.unit-affiliation').textContent,
    stats:[...el.querySelectorAll('.stats > div')].map(row=>[...row.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.nodeValue).join('').trim()),
    labels:[...el.querySelectorAll('.stats > div > span')].map(n=>n.textContent),
    warnings:el.querySelector('.unit-warnings')?.textContent??'',
    notes:[...el.querySelectorAll(':scope > .note')].map(n=>n.textContent)
  }));
  evidence(shots,tag+'-unit-information',{expected,actual});
  assert.equal(actual.slot,expected.slot);
  assert.equal(actual.name,expected.name);
  assert.equal(actual.level,expected.level);
  assert.equal(actual.affiliation,expected.affiliation);
  assert.deepEqual(geometry.rows.map(r=>r.value),expected.meters);
  assert.deepEqual(actual.stats,expected.stats);
  assert.deepEqual(actual.labels,['Công','Thủ','Di chuyển','Võ lực','Trí lực','Thống ngự']);
  assert.equal(actual.warnings,expected.warnings);
  assert.deepEqual(actual.notes,expected.notes);
  console.log('PASS selected-unit values / all original note fields',tag,expected.name);
  return expected;
}

export async function assertUnitDetailInformation(page,shots,tag){
  await page.locator('#unit-details[open]').waitFor();
  const expected=await expectedUnit(page);
  const actual=await page.locator('#unit-details').evaluate(el=>({
    owner:el.querySelector('#unit-details-owner').textContent,
    notes:[...el.querySelectorAll('#unit-details-content > .note')].map(n=>n.textContent),
    passives:[...el.querySelectorAll('[data-unit-skill]')].map(btn=>({id:btn.dataset.unitSkill,name:btn.querySelector('b').textContent,tag:btn.querySelector('small').textContent})),
    block:el.querySelector('.unit-block')?.textContent??null,
    emptySkills:el.querySelector('.unit-skill-empty')?.textContent??null
  }));
  evidence(shots,tag+'-details-information',{expected,actual});
  assert.equal(actual.owner,expected.name);
  assert.deepEqual(actual.notes,expected.notes.length||expected.mode==='special'?expected.notes:[expected.empty]);
  assert.deepEqual(actual.passives,expected.passives);
  assert.equal(actual.block,expected.block);
  assert.equal(actual.emptySkills,expected.mode==='special'&&!expected.passives.length?expected.noPassives:null);
  await assertReadableLines(page,'#unit-details-content',shots,tag+'-details-readable');
  console.log('PASS all original items / equipment / strategies / passive skills available in Details',tag,expected.name);
  return expected;
}
