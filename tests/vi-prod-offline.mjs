// Production PWA acceptance using only real visible controls. No dev hooks.
import assert from 'node:assert/strict';
import { assertVietnameseSurface, watchVietnameseRuntime, assertReadableLines } from './vi-dom-audit.mjs';
import { assertUnitMeters } from './vi-unit-information.mjs';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5274';
const shots=process.env.SHOTS??'artifacts/vi-production';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
const page=await context.newPage(), errors=[];
const finishAudit=await watchVietnameseRuntime(page,shots,'offline-gameplay');
page.on('pageerror',e=>errors.push(String(e)));
const txt=selector=>page.locator(selector).textContent();
const advance=async (until,limit=180000)=>{
  const started=Date.now();
  while(Date.now()-started<limit){
    if(await page.locator(until).isVisible())return;
    const choices=page.locator('#talk:not([hidden]) .ask button');
    const next=page.locator('#talk:not([hidden]) .talk-next');
    if(await choices.count()){await choices.first().click();continue;}
    if(await next.isVisible()){await next.click();continue;}
    if(await page.locator('#talk:not([hidden])').isVisible()){await page.locator('#talk').click();continue;}
    if(await page.locator('#screen .chapter').isVisible()){await page.locator('#screen').click();continue;}
    await page.waitForTimeout(25);
  }
  throw Error('Timed out advancing actual game to '+until);
};
try {
  await page.goto(base+'/?seed=3');
  await page.locator('#screen .title-card').waitFor();
  await page.locator('[data-go="script"]').click();
  await page.locator('[data-go="script"]').click();
  await page.waitForFunction(()=>document.documentElement.lang==='vi-VN');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:120000});
  const cacheEvidence=await page.evaluate(async()=>{
    const cacheName=(await caches.keys()).find(k=>k.startsWith('yingjiezhuan-'));
    if(!cacheName)return [];
    const cache=await caches.open(cacheName);
    const assets=['/index.html','/assets/title.png','/assets/bgm/title.mp3','/assets/font/vt323/VT323-Regular.ttf','/manifest.webmanifest','/manifest.vi.webmanifest'];
    return Promise.all(assets.map(async p=>[p,!!await cache.match(p)]));
  });
  assert.equal(cacheEvidence.length,6);
  assert.ok(cacheEvidence.every(row=>row[1]),JSON.stringify(cacheEvidence));
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#screen .title-card').waitFor();
  assert.equal(await page.evaluate(()=>typeof window.__yjz),'undefined');
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.fonts.check('20px PixelVN','Tiếng Việt: Ắ Ề Ỡ Ự')));
  const installation=await page.evaluate(async()=>{
    const link=document.querySelector('link[rel="manifest"]');
    const localized=await (await fetch(link.href)).json();
    const original=await (await fetch('/manifest.webmanifest')).json();
    return {localized,original,title:document.title,apple:document.querySelector('meta[name="apple-mobile-web-app-title"]').content};
  });
  assert.equal(installation.localized.lang,'vi-VN');
  assert.equal(installation.localized.name,'Tam Quốc Chí Anh Kiệt Truyện');
  assert.equal(installation.title,installation.localized.name);
  assert.equal(installation.apple,installation.localized.short_name);
  for(const key of ['id','start_url','scope','icons','display','orientation','background_color','theme_color','categories'])assert.deepEqual(installation.localized[key],installation.original[key],key);
  await page.screenshot({path:shots+'/offline-title.png'});
  await assertVietnameseSurface(page,'#screen .title-card',shots,'offline-title');
  await page.locator('#screen [data-open-mode]').click();
  await page.locator('#mode-picker [data-mode-choice="special"]').click();
  await page.locator('#screen [data-go="start"]').click();
  await advance('.room-controls');
  assert.equal(await page.locator('.actor').count(),10);
  await page.locator('.actor[data-who="374"]').click();
  await page.locator('.camp').waitFor();
  await page.waitForFunction(()=>document.querySelector('.camp').textContent.includes('Quân phí 500 vàng'));
  await page.locator('[data-buy="30"]').click();
  await page.waitForFunction(()=>document.querySelector('.camp').textContent.includes('Quân phí 400 vàng'));
  await page.locator('[data-go="skill-books"]').click();
  await page.locator('#skill-books[open]').waitFor();
  assert.equal(await page.locator('#skill-books [data-book]').count(),15);
  await page.locator('[data-skill-tab="guide"]').click();
  assert.match(await txt('#skill-books [data-book="critical"]'),/15%/);
  assert.ok(!(await txt('#skill-books [data-book="breakthrough"]')).match(/\p{Script=Han}/u));
  await page.screenshot({path:shots+'/offline-skills.png'});
  await assertVietnameseSurface(page,'#skill-books',shots,'offline-skills');
  const bookLayout=await page.locator('#skill-books').evaluate(el=>{
    const list=el.querySelector('.skill-books-list'), header=el.querySelector('.skill-books-head'),status=el.querySelector('.skill-books-status');
    const before=[header.getBoundingClientRect().top,status.getBoundingClientRect().bottom];
    list.scrollTop=list.scrollHeight;
    const after=[header.getBoundingClientRect().top,status.getBoundingClientRect().bottom];
    const scroll=list.scrollTop;
    list.scrollTop=0;
    return {scroll,fixed:before.every((v,i)=>Math.abs(v-after[i])<1),inside:after[0]>=el.getBoundingClientRect().top&&after[1]<=el.getBoundingClientRect().bottom+1};
  });
  assert.ok(bookLayout.scroll>0&&bookLayout.fixed&&bookLayout.inside,JSON.stringify(bookLayout));
  await page.locator('[data-skill-tab="buy"]').click();
  await page.locator('[data-key="march"][data-skill-action="buy"]').click();
  await page.locator('[data-skill-tab="learn"]').click();
  await page.selectOption('#skill-learner','guan_yu');
  await page.locator('[data-key="march"][data-skill-action="learn"]').click();
  await page.locator('#skill-books-status').filter({hasText:'Quan Vũ'}).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('.camp').textContent.includes('Quân phí 140 vàng'));
  await page.screenshot({path:shots+'/offline-camp.png'});
  await assertVietnameseSurface(page,'.camp',shots,'offline-camp');
  // Spending on books must refresh ordinary item affordability too.
  await page.locator('.camp [data-buy="30"]').click();
  await page.waitForFunction(()=>document.querySelector('.camp').textContent.includes('Quân phí 40 vàng'));
  assert.equal(await page.locator('.camp [data-buy="30"]').isDisabled(),true);
  await page.waitForFunction(()=>document.querySelector('.camp [data-buy="30"]').title==='Không đủ quân phí');
  await assertVietnameseSurface(page,'.camp',shots,'offline-shop-affordability');
  await page.screenshot({path:shots+'/offline-shop-affordability.png'});
  await page.locator('[data-go="camp-go"]').click();
  await page.locator('.room-controls').waitFor();
  await page.locator('.actor[data-who="1"]').click();
  await page.locator('#talk .ask button').first().click();
  await advance('[data-go="deploy"]');
  await page.locator('[data-go="deploy"]').click();
  await page.locator('[data-go="auto"]').click();
  await page.screenshot({path:shots+'/offline-formation.png'});
  await assertVietnameseSurface(page,'.deploy',shots,'offline-formation');
  await page.locator('[data-go="battle"]').click();
  // Wait for a real encrypted autosave, which happens at the end of the opening scene.
  const started=Date.now();
  while(Date.now()-started<90000){
    if(await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:')))break;
    const choice=page.locator('#talk:not([hidden]) .ask button').first();
    const next=page.locator('#talk:not([hidden]) .talk-next');
    if(await choice.isVisible())await choice.click();
    else if(await next.isVisible())await next.click();
    else if(await page.locator('#talk:not([hidden])').isVisible())await page.locator('#talk').click();
    else await page.waitForTimeout(40);
  }
  await page.waitForFunction(()=>localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:'),null,{timeout:15000});
  await page.waitForFunction(()=>document.getElementById('turn').textContent.includes('Lượt 1'));
  const auto=await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1'));
  await page.screenshot({path:shots+'/offline-battle.png'});
  await assertVietnameseSurface(page,'#side,#log',shots,'offline-battle');
  await page.locator('#turn-next').click();
  await page.locator('#unit h2').filter({hasText:'Quan Vũ'}).waitFor();
  const offlineMeters=await assertUnitMeters(page,shots,'offline-special','special');
  assert.deepEqual(offlineMeters.rows.map(r=>r.value),['500/500','100','22/22']);
  await page.locator('#unit [data-unit-details]').click();
  await page.locator('#unit-details[open]').waitFor();
  assert.equal(await txt('#unit-details-owner'),'Quan Vũ');
  assert.deepEqual(await page.locator('#unit-details-content > .note').allTextContents(),['Vật phẩm: Thanh Long Yển Nguyệt Đao','Trang bị: Công +12%']);
  assert.deepEqual(await page.locator('#unit-details [data-unit-skill]').evaluateAll(els=>els.map(el=>el.dataset.unitSkill)),['counter-double','march']);
  assert.deepEqual(await page.locator('#unit-details [data-unit-skill] b').allTextContents(),['Phản kích liên hoàn','Tật hành']);
  await assertReadableLines(page,'#unit-details-content',shots,'offline-complete-details');
  await assertVietnameseSurface(page,'#unit-details',shots,'offline-complete-details');
  await page.screenshot({path:shots+'/offline-complete-details.png'});
  await page.locator('#unit-details form button').click();
  await page.locator('#unit-details').waitFor({state:'hidden'});
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1')),auto);
  await page.locator('#sys').getByRole('button',{name:'Kết thúc lượt',exact:true}).click();
  const ask=page.locator('#talk .ask button').first();
  await ask.waitFor();
  await page.locator('#talk .talk-copy').filter({hasText:'Vẫn còn quân chưa hành động. Kết thúc lượt này?'}).waitFor();
  await assertVietnameseSurface(page,'#talk',shots,'offline-end-turn-confirm');
  await page.screenshot({path:shots+'/offline-end-turn-confirm.png'});
  await ask.click();
  await page.waitForFunction(previous=>document.getElementById('turn').textContent.includes('Lượt 2')&&localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:')&&localStorage.getItem('yjz.autosave.v1')!==previous,auto,{timeout:90000});
  await page.screenshot({path:shots+'/offline-round-2.png'});
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.deepEqual(errors,[]);
  // Cold reload while still offline. Restore through the actual title's load
  // screen, never a dev hook or a newly constructed state.
  const round2=await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1'));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#screen .title-card').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1')),round2);
  await page.locator('#screen [data-go="load"]').click();
  await page.locator('#save-list [data-slot="auto"][data-act="read"]').click();
  await page.waitForFunction(()=>document.querySelector('#screen').hidden&&document.querySelector('#save-list').hidden&&document.getElementById('turn').textContent.includes('Lượt 2'),null,{timeout:90000});
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
  assert.equal(await page.evaluate(()=>typeof window.__yjz),'undefined');
  await page.screenshot({path:shots+'/offline-restored-round-2.png'});
  // The restored battle must still accept real commands and write an autosave.
  const restoredAuto=await page.evaluate(()=>localStorage.getItem('yjz.autosave.v1'));
  await page.locator('#sys').getByRole('button',{name:'Kết thúc lượt',exact:true}).click();
  if(await ask.isVisible()){
    await assertVietnameseSurface(page,'#talk',shots,'offline-restored-end-turn-confirm');
    await ask.click();
  }
  await page.waitForFunction(previous=>document.getElementById('turn').textContent.includes('Lượt 3')&&localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:')&&localStorage.getItem('yjz.autosave.v1')!==previous,restoredAuto,{timeout:90000});
  await page.screenshot({path:shots+'/offline-restored-round-3.png'});
  await assertVietnameseSurface(page,'#side,#log',shots,'offline-restored-round-3');
  assert.deepEqual(errors,[]);
  await finishAudit();
  console.log('PASS production offline: localized installation metadata, native campaign, shop/skills/deployment, encrypted autosave, cold reload, restore and next round');
} finally {await browser.close();}
