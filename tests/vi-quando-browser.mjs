// Real UI acceptance from original source interpreter room fixtures.
// Skipped battles are fixture preparation, not completed-battle evidence.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5273';
const shots=process.env.SHOTS??'artifacts/vi-quando';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:800}}), errors=[];
page.on('pageerror',e=>errors.push(String(e)));
const ids=['c2_s0_story2:b2g0','c2_s0_story4:b4g0','c2_s0_story12:b12g1'];
const story=()=>page.evaluate(()=>JSON.parse(JSON.stringify(window.__yjz.story)));
const roomButton=()=>page.locator('[data-room="continue"]');
const choices=()=>page.locator('#talk .ask button');
const until=async (kind,value,seconds=60)=>{
  const deadline=Date.now()+seconds*1000;
  while(Date.now()<deadline){
    const reached=await page.evaluate(({kind,value})=>{
      const st=window.__yjz.story;
      if(kind==='choice')return st.pc===value&&!!document.querySelector('#talk:not([hidden]) .ask button');
      if(kind==='room')return st.resume?.id===value&&!!document.querySelector('.room-controls');
      if(kind==='section')return st.section===value;
      if(kind==='fatal')return st.flags.orig_game_over===1;
      return false;
    },{kind,value});
    if(reached)return;
    if(await page.locator('#talk:not([hidden]) .ask button').first().isVisible())throw Error('Unexpected choice while waiting for '+kind+' '+value);
    if(await page.locator('#talk:not([hidden])').isVisible())await page.locator('#talk').click();
    else if(await page.locator('.chapter').isVisible())await page.locator('#screen').click();
    else await page.waitForTimeout(40);
  }
  throw Error('Did not reach '+kind+' '+value);
};
const load=async (slot,id)=>{
  await page.evaluate(()=>window.__yjz.saveStorage.flush());
  await page.reload();
  await page.locator('#screen [data-go="load"]').click();
  await page.locator('#save-list [data-slot="'+slot+'"][data-act="read"]').click();
  await page.waitForFunction(id=>!!document.querySelector('.room-controls')&&window.__yjz.story.resume?.id===id,id);
};
const openChoice=async (pc,labels)=>{
  await roomButton().click();
  await until('choice',pc);
  assert.deepEqual(await choices().allTextContents(),labels);
};
try {
  await page.goto(base+'/?seed=3');
  await page.locator('#screen [data-go="start"]').waitFor();
  const fixtures=await page.evaluate(async ids=>{
    const {SCRIPT,officers}=await import('/src/data/game.ts');
    const {startStory,nextStep}=await import('/src/story.ts');
    const party=['liu_bei','sun_qian','mi_zhu'];
    const st=startStory(SCRIPT,{party});
    const anchor=SCRIPT.steps.findIndex(s=>s.t==='stage'&&s.id==='c2_s0_story0');
    if(anchor<0)throw Error('Missing native Quan Do start');
    st.pc=anchor-1;
    const api={
      join(s,id){if(!s.party.includes(id))s.party.push(id);s.roster[id]??={level:officers[id]?.level??1,exp:0,items:[]};},
      away(s,id){s.party=s.party.filter(x=>x!==id);},
      level(s,id,n){const r=s.roster[id]??={level:officers[id]?.level??1,exp:0,items:[]};r.level+=n;},
      item(s,id){s.bag.push(Number(id));},
    };
    const fixtures={};
    for(let n=0,step=nextStep(SCRIPT,st,0,api);step&&n<5000;n++,step=nextStep(SCRIPT,st,step.t==='choice'&&[2663,2737].includes(st.pc)?1:0,api)){
      if(step.t!=='room'||!ids.includes(step.id))continue;
      const copy=JSON.parse(JSON.stringify(st));
      for(const id of copy.party)copy.roster[id]??={level:officers[id]?.level??1,exp:0,items:[]};
      fixtures[step.id]=copy;
      if(ids.every(id=>fixtures[id]))break;
    }
    const list=JSON.parse(window.__yjz.saveStorage.getItem('yjz.saves.v1')??'{"slots":[],"last":null}');
    ids.forEach((id,i)=>{if(!fixtures[id])throw Error('Missing original fixture '+id);list.slots[i+2]={story:fixtures[id],at:Date.now()};});
    window.__yjz.saveStorage.setItem('yjz.saves.v1',JSON.stringify(list));
    localStorage.setItem('yjz.script','vi');
    localStorage.setItem('yjz.anim-speed','0');
    return Object.keys(fixtures);
  },ids);
  assert.equal(fixtures.length,3);
  await load(2,ids[0]);
  assert.equal(await roomButton().textContent(),'Nói chuyện với Viên Thiệu');
  const baima=['Phải, người đó là Quan Vũ!','Không, người đó không phải Quan Vũ.'];
  await openChoice(2663,baima);
  // Switch the live display through the actual locale API, without advancing
  // the interpreter or rebuilding the choice controls.
  const choiceBefore=await story();
  const changeLocale=async value=>page.evaluate(async value=>{
    const {setScript,refreshScript}=await import('/src/zh.ts');
    setScript(value);refreshScript();
  },value);
  await changeLocale('hant');
  assert.deepEqual(await choices().allTextContents(),['是，那人是關羽！','不，那人不是關羽．']);
  await changeLocale('hans');
  assert.deepEqual(await choices().allTextContents(),['是，那人是关羽！','不，那人不是关羽．']);
  await changeLocale('vi');
  assert.deepEqual(await choices().allTextContents(),baima);
  assert.deepEqual(await story(),choiceBefore);
  assert.deepEqual(await choices().evaluateAll(els=>els.map(el=>el.dataset.i)),['0','1']);
  await page.screenshot({path:shots+'/baima-choice.png'});
  await choices().nth(1).click();
  await until('room','c2_s0_story2:b2g2');
  let st=await story();
  assert.notEqual(st.flags.orig_game_over,1);
  await page.locator('[data-room="save"]').click();
  await page.locator('#save-list [data-slot="5"][data-act="write"]').click();
  await load(5,'c2_s0_story2:b2g2');
  assert.deepEqual(await story(),st);
  await load(2,ids[0]);
  await openChoice(2663,baima);
  await choices().nth(0).click();
  await until('fatal',1);
  assert.equal((await story()).flags.orig_game_over,1);
  console.log('PASS original Bạch Mã choice and saved surviving state');

  await load(3,ids[1]);
  const ye=['Không ổn rồi, mau chạy thôi.','Thực ra đây là kế của Tào Tháo.','Không phải Quan Vũ.'];
  await openChoice(2737,ye);
  await page.screenshot({path:shots+'/ye-choice.png'});
  await choices().nth(1).click();
  await until('room','c2_s0_story4:b4g2');
  assert.notEqual((await story()).flags.orig_game_over,1);
  await load(3,ids[1]);
  await openChoice(2737,ye);
  await choices().nth(2).click();
  await until('fatal',1);
  console.log('PASS original Nghiệp Thành choice semantics');

  const route=['Lánh tới Tương Dương','Đánh Tào Tháo tại Nhữ Nam'];
  await load(4,ids[2]);
  const before=await story();
  await openChoice(3018,route);
  await page.screenshot({path:shots+'/reunion-route.png'});
  await choices().nth(0).click();
  await until('section','c2_s0_story17');
  st=await story();
  assert.equal(st.flags.orig_route_c2_s0_b12,1);
  assert.equal(st.gold,before.gold+2000);
  await load(4,ids[2]);
  await openChoice(3018,route);
  await choices().nth(1).click();
  await until('room','c2_s0_story13:b13g1');
  st=await story();
  assert.equal(st.flags.orig_route_c2_s0_b12,0);
  assert.equal(st.gold,before.gold);
  await page.screenshot({path:shots+'/runan-room.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS original Tương Dương/Nhữ Nam branches, gold and native room');
} finally {await browser.close();}
