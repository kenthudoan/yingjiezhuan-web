// Production PWA acceptance using only real visible controls. No dev hooks.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5274';
const shots=process.env.SHOTS??'artifacts/vi-production';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
const page=await context.newPage(), errors=[];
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
    const assets=['/index.html','/assets/title.png','/assets/bgm/title.mp3','/assets/font/vt323/VT323-Regular.ttf'];
    return Promise.all(assets.map(async p=>[p,!!await cache.match(p)]));
  });
  assert.equal(cacheEvidence.length,4);
  assert.ok(cacheEvidence.every(row=>row[1]),JSON.stringify(cacheEvidence));
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#screen .title-card').waitFor();
  assert.equal(await page.evaluate(()=>typeof window.__yjz),'undefined');
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.fonts.check('20px PixelVN','Tiếng Việt: Ắ Ề Ỡ Ự')));
  await page.screenshot({path:shots+'/offline-title.png'});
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
  await page.locator('[data-skill-tab="buy"]').click();
  await page.locator('[data-key="march"][data-skill-action="buy"]').click();
  await page.locator('[data-skill-tab="learn"]').click();
  await page.selectOption('#skill-learner','guan_yu');
  await page.locator('[data-key="march"][data-skill-action="learn"]').click();
  await page.locator('#skill-books-status').filter({hasText:'Quan Vũ'}).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('.camp').textContent.includes('Quân phí 140 vàng'));
  await page.screenshot({path:shots+'/offline-camp.png'});
  await page.locator('[data-go="camp-go"]').click();
  await page.locator('.room-controls').waitFor();
  await page.locator('.actor[data-who="1"]').click();
  await page.locator('#talk .ask button').first().click();
  await advance('[data-go="deploy"]');
  await page.locator('[data-go="deploy"]').click();
  await page.locator('[data-go="auto"]').click();
  await page.screenshot({path:shots+'/offline-formation.png'});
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
  await page.locator('#sys').getByRole('button',{name:'Kết thúc lượt',exact:true}).click();
  const ask=page.locator('#talk .ask button').first();
  if(await ask.isVisible())await ask.click();
  await page.waitForFunction(previous=>document.getElementById('turn').textContent.includes('Lượt 2')&&localStorage.getItem('yjz.autosave.v1')?.startsWith('YJZENC1:')&&localStorage.getItem('yjz.autosave.v1')!==previous,auto,{timeout:90000});
  await page.screenshot({path:shots+'/offline-round-2.png'});
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.deepEqual(errors,[]);
  console.log('PASS production offline: cached original assets and VT323, localized title, story, shop, 15 skills, buy/learn, deployment, real battle and encrypted round-2 autosave');
} finally {await browser.close();}
