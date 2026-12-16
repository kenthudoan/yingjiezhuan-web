// Actual Vietnamese special-mode battle, portrait and landscape touch.
// Test-only reads locate the original units and verify state; no game-state
// injection, forced translation, or bypass of the original campaign controls.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
import { assertVietnameseSurface, watchVietnameseRuntime, assertReachableControl, assertReadableLines } from './vi-dom-audit.mjs';
import { assertUnitInformation, assertUnitDetailInformation } from './vi-unit-information.mjs';
import { assertCampLayout } from './vi-camp-layout.mjs';
const base=process.env.BASE??'http://127.0.0.1:5273';
const shots=process.env.SHOTS??'artifacts/vi-mobile';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const state=p=>p.evaluate(()=>({battle:JSON.stringify(window.__yjz.b),mode:window.__yjz.mode}));
// Use the configured device viewport, not innerWidth: mobile Chromium can
// inflate innerWidth and visualViewport after a wide-to-narrow resize.
const assertStageViewport=async(p,tag)=>{
  const expected=p.viewportSize();
  assert.ok(expected);
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  const actual=await p.evaluate(()=>{
    const root=document.documentElement,v=window.visualViewport;
    const stage=document.querySelector('#stage'),side=document.querySelector('#side');
    return {layout:{width:root.clientWidth,height:root.clientHeight,scrollWidth:root.scrollWidth},
      inner:{width:innerWidth,height:innerHeight},
      visual:{width:v?.width??innerWidth,height:v?.height??innerHeight,scale:v?.scale??1,x:v?.offsetLeft??0,y:v?.offsetTop??0},
      stage:stage.getBoundingClientRect().toJSON(),side:side.getBoundingClientRect().toJSON()};
  });
  const evidence={expected,actual};
  writeFileSync(shots+'/'+tag+'-viewport.json',JSON.stringify(evidence,null,2));
  const fits=r=>r.left>=-1&&r.top>=-1&&r.right<=expected.width+1&&r.bottom<=expected.height+1;
  assert.ok(Math.abs(actual.layout.width-expected.width)<=1&&Math.abs(actual.layout.height-expected.height)<=1,tag+' layout '+JSON.stringify(evidence));
  assert.ok(actual.inner.width<=expected.width+1&&actual.visual.width<=expected.width+1&&actual.visual.height<=expected.height+1&&Math.abs(actual.visual.scale-1)<.01,tag+' mobile viewport overflow '+JSON.stringify(evidence));
  assert.ok(fits(actual.stage),tag+' stage outside device viewport '+JSON.stringify(evidence));
  console.log('PASS actual device viewport',tag,expected.width,expected.height);
  return actual;
};
// Real selected officer: the detail touch target must not create an empty
// line between name, affiliation/class and level, or overlap their text.
const assertUnitIdentity=async(p,tag)=>{
  const expected=p.viewportSize();
  assert.ok(expected);
  await p.evaluate(()=>document.fonts.ready);
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const actual=await p.locator('#unit .head').evaluate(head=>{
    const name=head.querySelector('h2'), affiliation=head.querySelector('.unit-affiliation');
    const level=head.querySelector('.unit-level'), details=head.querySelector('[data-unit-details]');
    const face=head.querySelector('.face'), panel=head.closest('#unit');
    const rect=el=>el.getBoundingClientRect().toJSON();
    const lines=el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>r.toJSON());};
    const hit=details.getBoundingClientRect();
    const target=document.elementFromPoint(hit.left+hit.width/2,hit.top+hit.height/2);
    return {name:name.textContent,affiliation:affiliation.textContent,level:level.textContent,
      header:rect(head),panel:rect(panel),portrait:rect(face),nameBox:rect(name),affiliationBox:rect(affiliation),levelBox:rect(level),detail:rect(details),
      text:[...lines(name),...lines(affiliation),...lines(level)],
      reachable:!!target&&details.contains(target)};
  });
  writeFileSync(shots+'/'+tag+'-identity.json',JSON.stringify({expected,actual},null,2));
  const fits=(child,parent)=>child.left>=parent.left-1&&child.right<=parent.right+1&&child.top>=parent.top-1&&child.bottom<=parent.bottom+1;
  const disjoint=(a,b)=>a.right<=b.left+1||a.left>=b.right-1||a.bottom<=b.top+1||a.top>=b.bottom-1;
  assert.equal(actual.name,'Quan Vũ');
  assert.match(actual.affiliation,/Quân ta.*Khinh kỵ binh/);
  assert.match(actual.level,/Cấp.*KN/);
  assert.ok(Math.abs(actual.nameBox.top-actual.portrait.top)<=1&&Math.abs(actual.nameBox.top-actual.detail.top)<=1,tag+' identity top alignment '+JSON.stringify(actual));
  assert.ok(actual.affiliationBox.top>=actual.nameBox.bottom-1&&actual.affiliationBox.top-actual.nameBox.bottom<=2,tag+' button pushed affiliation down '+JSON.stringify(actual));
  assert.ok(actual.levelBox.top>=actual.affiliationBox.bottom-1&&actual.levelBox.top-actual.affiliationBox.bottom<=2,tag+' level spacing '+JSON.stringify(actual));
  assert.ok([actual.nameBox,actual.affiliationBox,actual.levelBox,actual.detail,actual.portrait].every(r=>fits(r,actual.header)&&fits(r,actual.panel)),tag+' identity bounds '+JSON.stringify(actual));
  assert.ok(actual.text.every(r=>fits(r,actual.header)&&disjoint(r,actual.detail)&&disjoint(r,actual.portrait)),tag+' identity text overlap '+JSON.stringify(actual));
  assert.ok(actual.detail.width>=43.5&&actual.detail.height>=43.5&&actual.reachable,tag+' identity detail touch target '+JSON.stringify(actual));
  assert.ok(actual.detail.right<=expected.width+.6&&actual.detail.bottom<=expected.height+.6);
  console.log('PASS compact Vietnamese unit identity / accessible detail',tag);
};
const bounds=async (p,selector,touch=false)=>{
  const r=await p.locator(selector).boundingBox(), v=p.viewportSize();
  assert.ok(r&&r.x>=-.6&&r.y>=-.6&&r.x+r.width<=v.width+.6&&r.y+r.height<=v.height+.6,selector+' '+JSON.stringify(r));
  if(touch)assert.ok(r.width>=43.5&&r.height>=43.5,selector+' '+JSON.stringify(r));
};
try {
  for(const [tag,width,height] of [['portrait',390,844],['landscape',844,390]]){
    const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2,reducedMotion:'reduce'});
    // Actual unskipped opening: verify the added Continue control on touch.
    const narrative=await context.newPage();
    await narrative.addInitScript(()=>localStorage.setItem('yjz.script','vi'));
    await narrative.goto(base+'/?seed=3');
    await narrative.locator('#screen [data-go="start"]').tap();
    await narrative.locator('.chapter-band').tap();
    await narrative.locator('#talk p').filter({hasText:'Bấy giờ là cuối thời Đông Hán'}).waitFor();
    for(let n=0;n<20;n++){
      const line=await narrative.locator('#talk p').textContent();
      if(!line.includes('Bấy giờ là cuối thời Đông Hán'))break;
      const next=await assertReachableControl(narrative,'#talk .talk-next',shots,tag+'-continue-'+n,{touch:true,parent:'#talk'});
      const reading=await narrative.locator('#talk .talk-copy').evaluate(el=>({top:el.scrollTop,remaining:el.scrollHeight-el.clientHeight-el.scrollTop}));
      if(n===0)await narrative.screenshot({path:shots+'/'+tag+'-opening-continue.png'});
      await next.tap();
      if(reading.remaining>4){
        const after=await narrative.locator('#talk .talk-copy').evaluate(el=>({text:el.textContent,top:el.scrollTop}));
        assert.equal(after.text,line,'Continue must not skip unread text');
        assert.ok(after.top>reading.top,'Continue must reveal unread text');
      }
    }
    await narrative.locator('#talk p').filter({hasText:'Đổng Trác thao túng triều đình'}).waitFor();
    await assertVietnameseSurface(narrative,'#talk',shots,tag+'-opening-next-dialogue');
    await narrative.close();
    const page=await context.newPage(), errors=[];
    const finishAudit=await watchVietnameseRuntime(page,shots,tag+'-gameplay');
    page.on('pageerror',e=>errors.push(String(e)));
    await page.addInitScript(()=>localStorage.setItem('yjz.script','vi'));
    await page.goto(base+'/?fast&seed=3');
    await page.locator('#screen [data-open-mode]').click();
    await page.locator('#mode-picker [data-mode-choice="special"]').click();
    await page.locator('#screen [data-go="start"]').click();
    await page.locator('.room-controls').waitFor();
    await assertVietnameseSurface(page,'#screen .scene',shots,tag+'-opening-room-actors');
    await page.locator('.actor[data-who="374"]').click();
    await page.locator('.camp').waitFor();
    await assertVietnameseSurface(page,'.camp',shots,tag+'-camp');
    await assertCampLayout(page,tag+'-camp',true);
    await assertStageViewport(page,tag+'-camp');
    await page.screenshot({path:shots+'/'+tag+'-camp.png'});
    if(tag==='landscape'){
      const beforeCampResize=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
      await page.setViewportSize({width:962,height:393});
      await assertStageViewport(page,'landscape-camp-962x393');
      await assertCampLayout(page,'touch-962x393',true);
      await page.screenshot({path:shots+'/landscape-camp-962x393.png'});
      await page.setViewportSize({width,height});
      await assertStageViewport(page,'landscape-camp-restored');
      await assertCampLayout(page,'touch-landscape-restored',true);
      assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),beforeCampResize);
    }
    await page.locator('[data-go="camp-go"]').click();
    await page.locator('.room-controls').waitFor();
    await page.locator('.actor[data-who="1"]').click();
    const choice=page.locator('#talk .ask button').first();
    await choice.waitFor();
    // A rendered choice is not usable if the fixed rotate control covers it.
    // Inspect hit testing before actual tap, without force or scripted click.
    await choice.scrollIntoViewIfNeeded();
    const hit=await choice.evaluate(el=>{
      const r=el.getBoundingClientRect();
      const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {reachable:!!target&&el.contains(target),target:target?.id??target?.tagName};
    });
    await page.screenshot({path:shots+'/'+tag+'-departure-choice.png'});
    assert.ok(hit.reachable,JSON.stringify(hit));
    await choice.tap();
    await assertVietnameseSurface(page,'.brief',shots,tag+'-brief');
    await page.screenshot({path:shots+'/'+tag+'-brief.png'});
    const briefState=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
    const help=await assertReachableControl(page,'.brief-help summary',shots,tag+'-brief-help',{touch:true,parent:'.brief-body'});
    await help.tap();
    await page.locator('.brief-help[open] p').waitFor();
    await assertVietnameseSurface(page,'.brief-help',shots,tag+'-brief-help-open');
    await assertReadableLines(page,'.brief-body',shots,tag+'-brief-instructions',{content:'.brief-help p'});
    await page.screenshot({path:shots+'/'+tag+'-brief-help-open.png'});
    await (await assertReachableControl(page,'.brief-help summary',shots,tag+'-brief-help-close',{touch:true,parent:'.brief-body'})).tap();
    assert.equal(await page.locator('.brief-help').getAttribute('open'),null);
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),briefState);
    await page.locator('[data-go="deploy"]').click();
    const beforeFormation=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
    const officer=await assertReachableControl(page,'[data-deploy-pick="liu_bei"]',shots,tag+'-select-officer',{touch:true,parent:'.deploy-body'});
    await officer.tap();
    assert.equal(await officer.getAttribute('aria-pressed'),'true');
    const cell=page.locator('.deploy [data-cell]').first();
    await cell.tap();
    assert.equal(await cell.getAttribute('data-officer'),'liu_bei');
    assert.equal(await officer.isDisabled(),true);
    await cell.tap();
    assert.equal(await cell.getAttribute('data-officer'),'');
    assert.equal(await officer.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),beforeFormation);
    await page.locator('[data-go="auto"]').click();
    await assertVietnameseSurface(page,'.deploy',shots,tag+'-formation');
    await bounds(page,'[data-go="battle"]',true);
    await page.screenshot({path:shots+'/'+tag+'-formation.png'});
    await page.locator('[data-go="battle"]').click();
    await page.waitForFunction(()=>window.__yjz.mode==='idle'&&document.querySelector('#screen').hidden);
    await assertStageViewport(page,tag+'-battle-start');
    if(tag==='landscape'){
      const mapLayout=await page.evaluate(()=>{
        const box=document.querySelector('#minimap-box'), canvas=document.querySelector('#minimap'), nav=document.querySelector('#touch-controls');
        const r=box.getBoundingClientRect(), c=canvas.getBoundingClientRect(), stage=document.querySelector('#stage').getBoundingClientRect();
        const buttons=[...nav.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
        const hit=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);
        return {docked:box.parentElement===nav,below:r.top>=stage.bottom-1,inside:r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
          noOverlap:buttons.every(b=>r.right<=b.left+1||r.left>=b.right-1||r.bottom<=b.top+1||r.top>=b.bottom-1),hit:hit===canvas,canvasWidth:c.width,canvasHeight:c.height};
      });
      assert.ok(mapLayout.docked&&mapLayout.below&&mapLayout.inside&&mapLayout.noOverlap&&mapLayout.hit&&mapLayout.canvasWidth>0&&mapLayout.canvasHeight>0,JSON.stringify(mapLayout));
      const beforeMap=await state(page);
      await page.locator('#minimap').tap();
      assert.deepEqual(await state(page),beforeMap,'minimap navigation must not modify battle state');
    }
    await page.locator('#turn-next').tap();
    await page.waitForFunction(()=>window.__yjz.mode==='unit');
    await page.locator('#unit h2').filter({hasText:'Quan Vũ'}).waitFor();
    if(tag==='landscape'){
      // Repeat the failing resize sequence during a live selected unit, too.
      const beforeResize=await state(page);
      await page.setViewportSize({width:962,height:393});
      await assertStageViewport(page,'landscape-battle-962x393');
      await assertUnitIdentity(page,'landscape-battle-962x393');
      await assertUnitInformation(page,shots,'landscape-special-962x393','special');
      await bounds(page,'#unit [data-unit-details]',true);
      await page.screenshot({path:shots+'/landscape-battle-962x393.png'});
      // Exact dimensions of the owner's reported mobile screenshot.
      await page.setViewportSize({width:964,height:451});
      await assertStageViewport(page,'owner-battle-964x451');
      await assertUnitIdentity(page,'owner-battle-964x451');
      await assertUnitInformation(page,shots,'owner-special-964x451','special');
      await page.screenshot({path:shots+'/owner-battle-964x451.png'});
      await page.setViewportSize({width,height});
      await assertStageViewport(page,'landscape-battle-restored');
      assert.deepEqual(await state(page),beforeResize,'resize must not change selected battle state');
    }
    await assertVietnameseSurface(page,'#side,#touch-controls',shots,tag+'-hud');
    await assertUnitIdentity(page,tag+'-hud');
    await assertUnitInformation(page,shots,tag+'-special-initial','special');
    assert.deepEqual(await page.locator('#unit .stats > div > span').allTextContents(),['Công','Thủ','Di chuyển','Võ lực','Trí lực','Thống ngự']);
    assert.equal(await page.locator('#unit .stats > div').count(),6);
    assert.ok(await page.locator('#unit').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    {
      await page.screenshot({path:shots+'/'+tag+'-hud-initial.png'});
      const core=await page.locator('#unit').evaluate(el=>{
        const panel=el.getBoundingClientRect();
        return [...el.querySelectorAll('.head,dl,.stats > div')].map(row=>{
          const r=row.getBoundingClientRect();return {text:row.innerText,visible:r.top>=panel.top-1&&r.bottom<=panel.bottom+1,top:r.top,bottom:r.bottom,panelTop:panel.top,panelBottom:panel.bottom};
        });
      });
      assert.ok(core.every(row=>row.visible),JSON.stringify(core));
    }
    for(const stat of await page.locator('#unit .stats > div').all()){
      await stat.scrollIntoViewIfNeeded();
      assert.ok(await stat.evaluate(el=>{
        const r=el.getBoundingClientRect(),p=el.closest('#unit').getBoundingClientRect();
        return r.top>=p.top-1&&r.bottom<=p.bottom+1;
      }));
    }
    const details=page.locator('#unit [data-unit-details]');
    await details.scrollIntoViewIfNeeded();
    await assertStageViewport(page,tag+'-detail-control');
    await bounds(page,'#unit [data-unit-details]',true);
    const detailHit=await details.evaluate(el=>{
      const r=el.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return !!hit&&el.contains(hit);
    });
    assert.ok(detailHit,tag+' detail button is not reachable by touch');
    await page.screenshot({path:shots+'/'+tag+'-hud.png'});
    const before=await state(page);
    await (await assertReachableControl(page,'#unit [data-unit-details]',shots,tag+'-detail-action',{touch:true,parent:'#unit'})).tap();
    await page.locator('#unit-details[open]').waitFor();
    await assertReachableControl(page,'#unit-details form button',shots,tag+'-detail-close',{touch:true,parent:'#unit-details'});
    await bounds(page,'#unit-details');
    await assertVietnameseSurface(page,'#unit-details',shots,tag+'-details');
    await assertUnitDetailInformation(page,shots,tag+'-special');
    await page.screenshot({path:shots+'/'+tag+'-details.png'});
    const skill='#unit-details [data-unit-skill="counter-double"]';
    await page.locator(skill).scrollIntoViewIfNeeded();
    await bounds(page,skill,true);
    await page.locator(skill).tap();
    await page.locator('#unit-skill[open]').waitFor();
    await bounds(page,'#unit-skill');
    await assertVietnameseSurface(page,'#unit-skill',shots,tag+'-skill');
    await page.locator('#unit-skill form button').tap();
    await page.locator('#unit-skill').waitFor({state:'hidden'});
    await (await assertReachableControl(page,'#unit-details form button',shots,tag+'-detail-close-return',{touch:true,parent:'#unit-details'})).tap();
    await page.locator('#unit-details').waitFor({state:'hidden'});
    assert.deepEqual(await state(page),before);
    await page.locator('#touch-log').tap();
    await page.locator('#battle-report[open]').waitFor();
    await (await assertReachableControl(page,'#report-recent summary',shots,tag+'-recent-toggle',{touch:true,parent:'#battle-report'})).tap();
    await bounds(page,'#battle-report');
    await page.locator('#report-recent[open]').waitFor();
    assert.equal(await page.locator('#report-recent-lines p').count(),await page.locator('#log p').count());
    assert.deepEqual(await page.locator('#report-recent-lines p').allTextContents(),await page.locator('#log p').allTextContents());
    if(await page.locator('#report-recent-lines p').count())await assertReadableLines(page,'#report-recent-lines',shots,tag+'-recent-full');
    assert.ok(await page.locator('#report-lines').evaluate(el=>el.getBoundingClientRect().height>=47));
    await assertVietnameseSurface(page,'#battle-report',shots,tag+'-report');
    await page.screenshot({path:shots+'/'+tag+'-report.png'});
    await (await assertReachableControl(page,'#report-recent summary',shots,tag+'-recent-collapse',{touch:true,parent:'#battle-report'})).tap();
    assert.equal(await page.locator('#report-recent').getAttribute('open'),null);
    await (await assertReachableControl(page,'#battle-report form button',shots,tag+'-report-close',{touch:true,parent:'#battle-report'})).tap();
    assert.deepEqual(await state(page),before);
    const guan=await page.evaluate(()=>{const u=window.__yjz.b.units.find(u=>u.key==='guan_yu');return {x:u.x,y:u.y};});
    const point=await boardPoint(page,guan.x,guan.y);
    await page.touchscreen.tap(point.x,point.y);
    await page.waitForFunction(()=>window.__yjz.mode==='menu');
    await assertVietnameseSurface(page,'#menu',shots,tag+'-menu');
    await page.locator('#menu').getByRole('menuitem',{name:'Vật phẩm',exact:true}).tap();
    await page.locator('#menu').getByRole('menuitem',{name:'Thanh Long Yển Nguyệt Đao',exact:true}).tap();
    await assertVietnameseSurface(page,'#menu',shots,tag+'-item-actions');
    await page.screenshot({path:shots+'/'+tag+'-item-actions.png'});
    assert.match(await page.locator('#menu .submenu-context').innerText(),/Thanh Long Yển Nguyệt Đao/);
    assert.match(await page.locator('#menu .submenu-effect').innerText(),/Công \+12%/);
    await assertReadableLines(page,'#menu .submenu-context',shots,tag+'-item-context');
    await assertReachableControl(page,'#menu .menu-action:not(:disabled)',shots,tag+'-submenu-action',{touch:true,parent:'#menu'});
    await (await assertReachableControl(page,'#menu .submenu-back',shots,tag+'-submenu-back',{touch:true,parent:'#menu'})).tap();
    await page.locator('#touch-cancel').tap();
    await page.locator('#menu').getByRole('menuitem',{name:'Chờ lệnh',exact:true}).tap();
    await page.waitForFunction(()=>window.__yjz.mode==='idle');
    assert.equal(await page.evaluate(()=>window.__yjz.b.units.find(u=>u.key==='guan_yu').acted),true);
    await page.locator('#touch-system').tap();
    await assertVietnameseSurface(page,'#sys',shots,tag+'-system');
    await page.locator('#sys').getByRole('button',{name:'Kết thúc lượt',exact:true}).tap();
    await page.locator('#sys').waitFor({state:'hidden'});
    assert.equal(await page.locator('#touch-system').getAttribute('aria-expanded'),'false');
    const confirm=page.locator('#talk .ask button').first();
    await confirm.waitFor();
    await page.locator('#talk .talk-copy').filter({hasText:'Vẫn còn quân chưa hành động. Kết thúc lượt này?'}).waitFor();
    await assertVietnameseSurface(page,'#talk',shots,tag+'-end-turn-confirm');
    await confirm.scrollIntoViewIfNeeded();
    const confirmHit=await confirm.evaluate(el=>{
      const r=el.getBoundingClientRect(), target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {reachable:!!target&&el.contains(target),target:target?.id??target?.tagName};
    });
    await page.screenshot({path:shots+'/'+tag+'-end-turn-choice.png'});
    assert.ok(confirmHit.reachable,JSON.stringify(confirmHit));
    await confirm.tap();
    await page.waitForFunction(()=>window.__yjz.mode==='idle'&&window.__yjz.b.round===2,{},{timeout:90000});
    await assertVietnameseSurface(page,'#side,#touch-controls',shots,tag+'-round2');
    await page.screenshot({path:shots+'/'+tag+'-round2.png'});
    // The original mode picker also works in a live battle. Verify the
    // normal-mode HP gauge and no loss of detailed information on touch.
    await page.locator('#touch-system').tap();
    await page.locator('#sys [data-open-mode]').tap();
    await page.locator('#mode-picker [data-mode-choice="normal"]').tap();
    await page.locator('#mode-picker').waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.__yjz.b.combatMode==='normal');
    if(await page.locator('#touch-system').getAttribute('aria-expanded')==='true')await page.locator('#touch-system').tap();
    await page.locator('#turn-next').tap();
    await page.waitForFunction(()=>window.__yjz.mode==='unit');
    await assertUnitInformation(page,shots,tag+'-normal','normal');
    await page.screenshot({path:shots+'/'+tag+'-normal-hud.png'});
    const normalState=await state(page);
    await (await assertReachableControl(page,'#unit [data-unit-details]',shots,tag+'-normal-detail-action',{touch:true,parent:'#unit'})).tap();
    await assertUnitDetailInformation(page,shots,tag+'-normal');
    await page.screenshot({path:shots+'/'+tag+'-normal-details.png'});
    await (await assertReachableControl(page,'#unit-details form button',shots,tag+'-normal-detail-close',{touch:true,parent:'#unit-details'})).tap();
    await page.locator('#unit-details').waitFor({state:'hidden'});
    assert.deepEqual(await state(page),normalState);
    assert.deepEqual(errors,[]);
    console.log('PASS Vietnamese actual touch battle, detail/skill/report, item menu, wait and second round',tag);
    await finishAudit();
    await context.close();
  }
} finally {await browser.close();}
