// Real localized browser flow, using source-derived room fixtures to avoid
// pretending that the intervening battles were completed by a player.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5273',shots=process.env.SHOTS??'artifacts/vi-chapter-two';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
page.on('pageerror',e=>errors.push(String(e)));
const rooms=['c2_s2_story3:b3g1','c2_s3_story1:b1g3','c2_s3_story5:b5g4'];
const story=()=>page.evaluate(()=>JSON.parse(JSON.stringify(window.__yjz.story)));
const choices=()=>page.locator('#talk .ask button');
const labels=['Hỏi','Lắng nghe','Thuyết phục','Khóc'];
const until=async(kind,value,seconds=120)=>{
  const deadline=Date.now()+seconds*1000;
  while(Date.now()<deadline){
    const reached=await page.evaluate(({kind,value})=>{
      const st=window.__yjz.story;
      if(kind==='choice')return st.pc===value&&!!document.querySelector('#talk:not([hidden]) .ask button');
      if(kind==='room')return st.resume?.id===value&&!!document.querySelector('.room-controls');
      if(kind==='camp')return st.resume?.id===value&&!!document.querySelector('.camp');
      if(kind==='join')return st.party.includes(value);
      return false;
    },{kind,value});
    if(reached)return;
    if(await page.locator('#talk:not([hidden]) .ask button').first().isVisible())throw Error('Unexpected choice waiting for '+kind+' '+value);
    const next=page.locator('#talk:not([hidden]) .talk-next');
    if(await next.isVisible())await next.click();
    else if(await page.locator('#talk:not([hidden])').isVisible())await page.locator('#talk').click();
    else if(await page.locator('.chapter').isVisible())await page.locator('#screen').click();
    else await page.waitForTimeout(30);
  }
  throw Error('Did not reach '+kind+' '+value);
};
const load=async(slot,id)=>{
  await page.evaluate(()=>window.__yjz.saveStorage.flush());
  await page.reload();
  await page.locator('#screen [data-go="load"]').click();
  await page.locator('#save-list [data-slot="'+slot+'"][data-act="read"]').click();
  await until('room',id);
};
try{
  await page.goto(base+'/?seed=3');
  await page.locator('#screen [data-go="start"]').waitFor();
  await page.evaluate(async rooms=>{
    const {SCRIPT,officers}=await import('/src/data/game.ts');
    const {startStory,nextStep}=await import('/src/story.ts');
    const starts=['c2_s2_story3','c2_s3_story1','c2_s3_story5'];
    const party=['liu_bei','guan_yu','zhang_fei','zhao_yun','sun_qian','mi_zhu','mi_fang','jian_yong','liu_feng','guan_ping','zhou_cang','yi_ji'];
    const fixtures=[];
    for(const [i,id] of rooms.entries()){
      const state=startStory(SCRIPT,{party:i===0?party:[...party,'zhuge_liang']});
      state.pc=SCRIPT.steps.findIndex(s=>s.t==='stage'&&s.id===starts[i])-1;
      const api={join(s,id){if(!s.party.includes(id))s.party.push(id);},away(s,id){s.party=s.party.filter(k=>k!==id);}};
      let step=nextStep(SCRIPT,state,0,api);
      for(let n=0;n<1000&&step&&!(step.t==='room'&&step.id===id);n++)step=nextStep(SCRIPT,state,0,api);
      if(step?.t!=='room'||step.id!==id)throw Error('Missing native room '+id);
      for(const k of state.party)state.roster[k]={level:officers[k]?.level??1,exp:0,items:[]};
      fixtures.push({story:state,at:Date.now()});
    }
    const list=JSON.parse(window.__yjz.saveStorage.getItem('yjz.saves.v1')??'{"slots":[],"last":null}');
    fixtures.forEach((entry,i)=>list.slots[i+2]=entry);
    window.__yjz.saveStorage.setItem('yjz.saves.v1',JSON.stringify(list));
    localStorage.setItem('yjz.script','vi');
    localStorage.setItem('yjz.anim-speed','0');
  },rooms);
  await load(2,rooms[0]);
  await page.locator('[data-room="continue"]').click();
  await until('choice',3749);
  assert.deepEqual(await choices().allTextContents(),labels);
  // A non-progressing option must return to the same original choice.
  await choices().nth(0).click();
  await until('choice',3749);
  for(const [pc,pick,next] of [[3749,2,3768],[3768,0,3784],[3784,1,3803],[3803,0,3820],[3820,3,null]]){
    assert.equal((await story()).pc,pc);
    assert.deepEqual(await choices().allTextContents(),labels);
    if(pc===3784)await page.screenshot({path:shots+'/long-trung-choice.png'});
    await choices().nth(pick).click();
    if(next!==null)await until('choice',next);
    else await until('join','zhuge_liang');
  }
  assert.equal((await story()).party.filter(k=>k==='zhuge_liang').length,1);
  console.log('PASS original Long Trung dialogue loop and recruitment');

  for(const [pick,id,flag] of [[0,'c2_s3_b3',1],[1,'c2_s3_b2',0]]){
    await load(3,rooms[1]);
    await page.locator('[data-room="continue"]').click();
    await until('choice',3930);
    assert.deepEqual(await choices().allTextContents(),['Theo ý Trương Phi','Theo ý Gia Cát Lượng']);
    await choices().nth(pick).click();
    await until('camp',id);
    assert.equal((await story()).flags.orig_route_c2_s3_b1,flag);
    const title=await page.locator('.camp h1').textContent();
    assert.equal(title,(pick===0?'Tân Dã':'Bác Vọng Pha')+' — Chuẩn bị xuất quân');
    await page.screenshot({path:shots+'/'+id+'-camp.png'});
  }
  for(const [pick,id,flag] of [[0,'c2_s3_b6',0],[1,'c2_s3_b7',1]]){
    await load(4,rooms[2]);
    await page.locator('[data-room="continue"]').click();
    await until('choice',4199);
    assert.deepEqual(await choices().allTextContents(),['Tới Tương Dương','Tới Giang Hạ']);
    await choices().nth(pick).click();
    await until('camp',id);
    assert.equal((await story()).flags.orig_route_c2_s3_b5,flag);
    await page.screenshot({path:shots+'/'+id+'-camp.png'});
  }
  assert.deepEqual(errors,[]);
  console.log('PASS original Bác Vọng/Tân Dã and Tương Dương/Giang Hạ route camps');
}finally{await browser.close();}
