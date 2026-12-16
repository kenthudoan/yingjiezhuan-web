import assert from 'node:assert/strict';
import { assertVietnameseSurface, assertReachableControl } from './vi-dom-audit.mjs';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
const base=process.env.BASE??'http://127.0.0.1:5273';
const shots=process.env.SHOTS??'artifacts/vi-settings';
mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
try {
  for(const [name,width,height,touch] of [['desktop',1280,800,false],['portrait',390,844,true],['landscape',844,390,true]]){
    const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(base);
    await page.locator('#screen .title-card').waitFor();
    await page.locator('#screen [data-go="more"]').click();
    const dialog=page.locator('#more');
    await dialog.waitFor();
    await page.locator('#game-locale').selectOption('vi');
    await page.waitForFunction(()=>document.documentElement.lang==='vi-VN');
    assert.equal(await page.locator('#more-title').textContent(),'Tùy chọn');
    await assertReachableControl(page,'#game-locale',shots,name+'-locale',{touch,parent:'#more'});
    assert.equal(await page.locator('#game-locale').evaluate(el=>el.labels.length),1);
    assert.equal(await page.locator('#locale-setting-title').textContent(),'Ngôn ngữ');
    assert.equal(await page.locator('#game-locale').inputValue(),'vi');
    await page.locator('#webdav-url').fill('http://example.invalid/dav/');
    await page.locator('#webdav-username').fill('test-user');
    await page.locator('#webdav-password').fill('test-local-only');
    // Invalid HTTP must be rejected before any network action. Changing locale
    // is display-only: never replace input values or selected IDs.
    await page.locator('#game-locale').selectOption('hant');
    assert.equal(await page.locator('html').getAttribute('lang'),'zh-TW');
    await page.locator('#game-locale').selectOption('vi');
    assert.equal(await page.locator('#webdav-url').inputValue(),'http://example.invalid/dav/');
    assert.equal(await page.locator('#webdav-username').inputValue(),'test-user');
    assert.equal(await page.locator('#webdav-password').inputValue(),'test-local-only');
    await page.locator('#webdav-download').click();
    await page.locator('#more-status').filter({hasText:'Địa chỉ WebDAV bắt buộc dùng HTTPS.'}).waitFor();
    const geometry=await dialog.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return {width:r.width,height:r.height,inside:r.left>=-.5&&r.top>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,overflow:el.scrollWidth>el.clientWidth+2,controls:[...el.querySelectorAll('select,input:not([type=checkbox]),.webdav-actions button')].filter(x=>x.getClientRects().length).map(x=>x.getBoundingClientRect().height)};
    });
    assert.ok(geometry.inside&&!geometry.overflow,JSON.stringify(geometry));
    if(touch) assert.ok(geometry.controls.every(h=>h>=43.5),JSON.stringify(geometry));
    // Screenshot has only synthetic, non-sensitive values; clear the password.
    await page.locator('#webdav-password').fill('');
    await dialog.evaluate(el=>el.scrollTop=0);
    await page.screenshot({path:shots+'/'+name+'-settings.png'});
    await assertVietnameseSurface(page,'#more',shots,name+'-settings');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.reload();
    await page.locator('#screen .title-card').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
    await page.locator('#screen [data-go="support"]').click();
    await page.locator('#support[open]').waitFor();
    assert.ok(!(await page.locator('#support-intro').textContent()).match(/\p{Script=Han}/u));
    await assertVietnameseSurface(page,'#support',shots,name+'-support');
    await page.keyboard.press('Escape');
    await page.locator('#support').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS direct locale / persistence / input integrity / local WebDAV validation / support',name);
    await context.close();
  }
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.addInitScript(()=>localStorage.setItem('yjz.script','vi'));
  await page.goto(base+'/?fast&seed=3');
  await page.locator('#screen [data-go="start"]').click();
  await page.locator('.room-controls').waitFor();
  await page.locator('.actor[data-who="374"]').click();
  await page.locator('.camp').waitFor();
  const corner=await page.locator('#stage').boundingBox();
  assert.ok(corner);
  for(let i=0;i<3;i++) await page.mouse.click(corner.x+8,corner.y+8);
  await page.locator('#gate-pass').waitFor();
  await page.locator('#gate-pass').fill('1122');
  await page.locator('#gate [data-gate="ok"]').click();
  await page.locator('#trainer .trainer').waitFor();
  assert.equal(await page.locator('#trainer h1').textContent(),'Trainer');
  const groups=await page.locator('#tr-item optgroup').evaluateAll(els=>els.map(e=>e.label));
  assert.deepEqual(groups,['Vũ khí','Giáp','Ngựa','Vật phẩm khác']);
  assert.ok(await page.locator('#trainer .tr-row').count()>=3);
  const before=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
  const layout=await page.locator('#trainer .trainer').evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {inside:r.left>=-.5&&r.top>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,overflow:el.scrollWidth>el.clientWidth+2};
  });
  assert.ok(layout.inside&&!layout.overflow,JSON.stringify(layout));
  await page.screenshot({path:shots+'/trainer.png'});
  await assertVietnameseSurface(page,'#trainer',shots,'trainer');
  await page.locator('#trainer [data-tr="close"]').click();
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),before);
  console.log('PASS actual Trainer, localized option groups, layout, no state change on viewing');
  await page.close();
} finally {await browser.close();}
