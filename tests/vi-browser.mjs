// Real frontend acceptance on title and first battle (no fake game state).
import assert from 'node:assert/strict';
import { assertVietnameseSurface, watchVietnameseRuntime, assertReachableControl, assertReadableLines } from './vi-dom-audit.mjs';
import { assertUnitInformation, assertUnitDetailInformation } from './vi-unit-information.mjs';
import { assertCampLayout } from './vi-camp-layout.mjs';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { executablePath } from '../tools/browser.mjs';
import { boardPoint } from './board-point.mjs';
const base = process.env.BASE ?? 'http://127.0.0.1:5273';
const browser = await chromium.launch({ executablePath, args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const shots = process.env.SHOTS ?? 'artifacts/vi';
mkdirSync(shots,{recursive:true});
const ready = async page => {
  await page.locator('#screen .title-card').waitFor();
  await page.evaluate(() => document.fonts.ready);
};
const boxCheck = async (page, selector, parentSelector, touch=false) => {
  const rows = await page.evaluate(({selector,parentSelector}) => {
    const parent=document.querySelector(parentSelector).getBoundingClientRect();
    return [...document.querySelectorAll(selector)].filter(e=>e.getClientRects().length).map(e=>{
      const b=e.getBoundingClientRect(), range=new Range();
      range.selectNodeContents(e);
      return {name:e.innerText, inside:b.left>=parent.left-.6&&b.right<=parent.right+.6&&b.top>=parent.top-.6&&b.bottom<=parent.bottom+.6,
        visible:b.left>=-.6&&b.right<=innerWidth+.6&&b.top>=-.6&&b.bottom<=innerHeight+.6,
        width:b.width,height:b.height,
        textFits:[...range.getClientRects()].every(t=>t.left>=b.left-.6&&t.right<=b.right+.6&&t.top>=b.top-.6&&t.bottom<=b.bottom+.6)};
    });
  },{selector,parentSelector});
  assert.ok(rows.length,selector);
  for (const row of rows) {
    assert.ok(row.inside&&row.visible&&row.textFits,JSON.stringify(row));
    if(touch) assert.ok(row.width>=43.5&&row.height>=43.5,JSON.stringify(row));
  }
};
try {
  for (const [tag,width,height,touch,dpr] of [['desktop',1280,800,false,1],['wide',1920,1080,false,1],['portrait',390,844,true,2],['small',320,568,true,2],['landscape',844,390,true,2]]) {
    const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:dpr});
    const page=await context.newPage();
    await page.goto(base);
    await ready(page);
    const language=page.locator('[data-go=script]');
    await language.click();
    await language.click();
    await page.waitForFunction(()=>document.documentElement.lang==='vi-VN');
    await page.locator('#screen h1').filter({hasText:'Tam Quốc Chí Anh Kiệt Truyện'}).waitFor();
    await page.reload();
    await ready(page);
    assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
    assert.equal(await page.title(),'Tam Quốc Chí Anh Kiệt Truyện');
    assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'/manifest.vi.webmanifest');
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'),'Anh Kiệt Truyện');
    assert.ok(await page.evaluate(()=>document.fonts.check('20px PixelVN','Tiếng Việt đầy đủ dấu: Ắ Ề Ỡ Ự')));
    const cdp=await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const {root}=await cdp.send('DOM.getDocument');
    const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#screen h1'});
    const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
    assert.ok(fonts.length&&fonts.every(f=>f.isCustomFont&&/VT323/i.test(f.familyName)),JSON.stringify(fonts));
    await cdp.detach();
    await boxCheck(page,'#screen .title-card button','#screen .title-card',touch);
    await page.screenshot({path:shots+'/'+tag+'-title.png'});
    await assertVietnameseSurface(page,'#screen .title-card',shots,tag+'-title');
    await page.locator('[data-go=mode]').filter({hasText:'Chế độ thường'}).waitFor();
    await page.locator('[data-go=mode]').click();
    await page.getByRole('dialog',{name:'Chế độ',exact:true}).waitFor();
    await boxCheck(page,'#mode-picker .mode-choice','#mode-picker',touch);
    await page.screenshot({path:shots+'/'+tag+'-mode.png'});
    await assertVietnameseSurface(page,'#mode-picker',shots,tag+'-mode');
    await page.locator('#mode-picker [data-mode-choice="special"]').click();
    await page.locator('[data-go=mode]').filter({hasText:'Chế độ đặc biệt'}).waitFor();
    await page.locator('[data-go=mode]').click();
    assert.equal(await page.locator('#mode-picker [data-mode-choice="special"]').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    if(tag==='desktop'){
      await page.locator('[data-go="import"]').click();
      await page.locator('#save-list:not([hidden]) .archive-file').setInputFiles({
        name:'invalid-test-save.json',mimeType:'application/json',buffer:Buffer.from('{invalid-json')
      });
      await page.locator('#save-notice:not([hidden])').filter({hasText:'Không thể nhập bản lưu: Tệp không phải bản lưu JSON hợp lệ.'}).waitFor();
      await assertVietnameseSurface(page,'#save-notice',shots,'invalid-save');
      await page.locator('#save-list [data-act="close"]').click();
    }
    await language.click();
    assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
    assert.equal(await page.locator('#screen h1').textContent(),'三国志英杰传');
    assert.equal(await page.locator('link[rel="manifest"]').getAttribute('href'),'/manifest.webmanifest');
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'),'英傑傳');
    console.log('PASS title / VT323 / persistence / mode / original fallback',tag);
    await context.close();
  }

  // Exercise the real encrypted-storage failure on an isolated browser profile.
  // Never modify or clear a player's actual saves.
  const corrupt=await browser.newPage({viewport:{width:1280,height:800}});
  await corrupt.addInitScript(()=>{
    localStorage.setItem('yjz.script','vi');
    localStorage.setItem('yjz.saves.v1','YJZENC1:AA==');
  });
  await corrupt.goto(base);
  await ready(corrupt);
  const corruptNotice=corrupt.locator('#screen .title-note');
  await corruptNotice.filter({hasText:'Không thể giải mã bản lưu cục bộ. Hãy thử nhập bản sao lưu.'}).waitFor();
  await assertVietnameseSurface(corrupt,'#screen .title-card',shots,'damaged-save-startup');
  await corrupt.screenshot({path:shots+'/damaged-save-startup.png'});
  assert.equal(await corrupt.evaluate(()=>localStorage.getItem('yjz.saves.v1')),'YJZENC1:AA==');
  await corrupt.close();

  // A visible original opening dialogue, not fast mode or a synthetic panel.
  const narrative=await browser.newPage({viewport:{width:1280,height:800}});
  const finishNarrativeAudit=await watchVietnameseRuntime(narrative,shots,'opening');
  await narrative.addInitScript(()=>localStorage.setItem('yjz.script','vi'));
  await narrative.goto(base+'/?seed=3');
  await ready(narrative);
  await narrative.locator('[data-go=start]').click();
  await narrative.locator('.chapter-band').waitFor();
  await narrative.keyboard.press('Enter');
  await narrative.locator('#talk p').filter({hasText:'Bấy giờ là cuối thời Đông Hán'}).waitFor();
  await narrative.screenshot({path:shots+'/opening.png'});
  await assertVietnameseSurface(narrative,'#talk',shots,'opening-dialogue');
  const openingState=await narrative.evaluate(()=>JSON.stringify(window.__yjz.story));
  await narrative.setViewportSize({width:800,height:600});
  await narrative.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const reading=await narrative.locator('#talk').evaluate(el=>{
    const card=el.getBoundingClientRect(), copy=el.querySelector('.talk-copy'), cr=copy.getBoundingClientRect();
    const next=el.querySelector('.talk-next').getBoundingClientRect();
    return {inside:cr.top>=card.top-1&&cr.bottom<=next.top+1&&next.bottom<=card.bottom+1,
      readable:copy.clientHeight>0&&copy.scrollWidth<=copy.clientWidth+1,overflow:copy.scrollHeight-copy.clientHeight};
  });
  assert.ok(reading.inside&&reading.readable,JSON.stringify(reading));
  await assertReachableControl(narrative,'#talk .talk-next',shots,'desktop-continue',{parent:'#talk'});
  assert.equal(await narrative.evaluate(()=>JSON.stringify(window.__yjz.story)),openingState);
  await narrative.screenshot({path:shots+'/opening-800x600.png'});
  // Repeated Continue must finish the original text before moving to the
  // next native line; clicking it must not require scrolling the whole card.
  for(let n=0;n<12;n++){
    if(!(await narrative.locator('#talk p').innerText()).includes('Bấy giờ là cuối thời Đông Hán'))break;
    await narrative.locator('#talk .talk-next').click();
  }
  await narrative.locator('#talk p').filter({hasText:'Đổng Trác thao túng triều đình'}).waitFor();
  await assertVietnameseSurface(narrative,'#talk',shots,'opening-next-dialogue');
  await finishNarrativeAudit();
  await narrative.close();

  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  const finishGameplayAudit=await watchVietnameseRuntime(page,shots,'desktop-gameplay');
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>localStorage.setItem('yjz.script','vi'));
  await page.goto(base+'/?fast&seed=3');
  await ready(page);
  await page.locator('[data-go=start]').click();
  await page.waitForSelector('.room-controls');
  // Stage-only actors can have localized accessible names even if they never speak.
  await assertVietnameseSurface(page,'#screen .scene',shots,'opening-room-actors');
  await page.click('.actor[data-who="374"]');
  await page.waitForSelector('.camp');
  await page.waitForFunction(()=>document.querySelector('.camp .camp-cols').scrollHeight>0);
  const campGeometry=await page.evaluate(()=>{
    const card=document.querySelector('.camp').getBoundingClientRect(), cols=document.querySelector('.camp-cols').getBoundingClientRect(), footer=document.querySelector('[data-go="camp-go"]').getBoundingClientRect();
    return {card:card.height,body:cols.height,footer:footer.top>=card.top&&footer.bottom<=card.bottom+.6};
  });
  assert.ok(campGeometry.body>220&&campGeometry.footer,JSON.stringify(campGeometry));
  await assertCampLayout(page,'desktop-1280x800');
  const campResizeState=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
  await page.setViewportSize({width:962,height:393});
  await assertCampLayout(page,'desktop-962x393');
  await page.screenshot({path:shots+'/camp-962x393.png'});
  await page.setViewportSize({width:1280,height:800});
  await assertCampLayout(page,'desktop-restored');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),campResizeState);
  // Preserve the original panel texture; the owner removed the added shortcut bar.
  const campSurface=await page.locator('.card.camp').evaluate(el=>getComputedStyle(el).backgroundImage);
  assert.ok(campSurface.includes('/assets/ui/blue.png'),campSurface);
  await page.screenshot({path:shots+'/camp.png'});
  // All three original sections remain reachable through ordinary panel scrolling.
  const beforeCampScroll=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
  const rosterScroll=await page.locator('.camp-cols > section').first().evaluate(el=>el.scrollTop);
  for(const id of ['camp-items-anchor','camp-info-anchor','camp-shop-anchor','camp-items-anchor']){
    const heading=page.locator('#'+id);
    await heading.scrollIntoViewIfNeeded();
    const geometry=await heading.evaluate(el=>{
      const [left,right]=document.querySelectorAll('.camp-cols > section');
      const r=el.getBoundingClientRect(), panel=right.getBoundingClientRect();
      return {left:left.scrollTop,right:right.scrollTop,reachable:r.top>=panel.top-2&&r.bottom<=panel.bottom+2};
    });
    assert.ok(geometry.left===rosterScroll&&geometry.reachable,JSON.stringify({id,...geometry}));
    if(id==='camp-shop-anchor'){
      assert.ok(geometry.right>0,JSON.stringify(geometry));
      await page.screenshot({path:shots+'/camp-shop-scroll.png'});
    }
  }
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),beforeCampScroll);
  assert.equal(await page.locator('.camp [data-toggle="guan_yu"]').isDisabled(),true);
  // Owner-reported screens: use actual camp controls and expanded panels.
  await page.locator('[data-go="default-deploy"]').click();
  await page.locator('.camp-lineup-note').filter({hasText:'Ưu tiên tướng bắt buộc'}).waitFor();
  await page.locator('#camp-equipment summary').click();
  await page.locator('#camp-equipment strong').filter({hasText:'Công 0→12%'}).first().waitFor();
  await page.locator('#camp-history summary').click();
  await page.waitForFunction(()=>!/\p{Script=Han}/u.test(document.querySelector('.camp').innerText));
  await page.screenshot({path:shots+'/camp-comparison.png'});
  await assertVietnameseSurface(page,'.camp',shots,'camp-comparison');
  const scrollResult=await page.evaluate(()=>{
    const [roster,shop]=document.querySelectorAll('.camp-cols > section');
    shop.scrollTop=shop.scrollHeight;
    const row=roster.querySelector('[data-pick="liu_bei"]').getBoundingClientRect(), rr=roster.getBoundingClientRect();
    return {shop:shop.scrollTop,roster:roster.scrollTop,visible:row.top>=rr.top-1&&row.bottom<=rr.bottom+1};
  });
  assert.ok(scrollResult.shop>0&&scrollResult.roster===0&&scrollResult.visible,JSON.stringify(scrollResult));
  await page.screenshot({path:shots+'/camp-shop-independent-scroll.png'});
  const buy=page.locator('.camp [data-buy="30"]');
  const purchaseState=()=>page.evaluate(()=>({
    gold:window.__yjz.story.gold,
    bag:window.__yjz.story.bag.filter(id=>id===30).length,
    held:window.__yjz.story.roster.liu_bei.items
  }));
  const startPurchase=await purchaseState();
  assert.ok(startPurchase.gold>=100);
  await buy.click();
  await page.waitForFunction(gold=>window.__yjz.story.gold===gold-100,startPurchase.gold);
  const firstPurchase=await purchaseState();
  assert.equal(firstPurchase.bag,startPurchase.bag+1);
  await page.locator('.camp [data-pick="liu_bei"]').click();
  const give=page.locator('.camp [data-bag="30"]');
  const heldCount=firstPurchase.held.length;
  assert.ok(heldCount<8);
  await give.click();
  const given=await purchaseState();
  assert.equal(given.gold,firstPurchase.gold);
  assert.equal(given.bag,firstPurchase.bag-1);
  assert.deepEqual(given.held,[...firstPurchase.held,30]);
  await page.locator('.camp [data-drop="'+heldCount+'"]').click();
  assert.deepEqual(await purchaseState(),firstPurchase);
  let current=firstPurchase;
  while(current.gold>=100){
    assert.equal(await buy.isEnabled(),true);
    await buy.click();
    const next=await purchaseState();
    assert.equal(next.gold,current.gold-100);
    assert.equal(next.bag,current.bag+1);
    current=next;
  }
  assert.equal(await buy.isDisabled(),true);
  await page.waitForFunction(()=>document.querySelector('.camp [data-buy="30"]').title==='Không đủ quân phí');
  assert.equal(await buy.getAttribute('aria-label'),'Mua · 100 vàng: Đậu');
  const finalPriceState=await page.evaluate(async()=>{
    const {priceOf}=await import('/src/data/items.ts');
    return [...document.querySelectorAll('.camp [data-buy]')].map(btn=>({
      id:Number(btn.dataset.buy),disabled:btn.disabled,
      expected:window.__yjz.story.gold<(priceOf(Number(btn.dataset.buy))??100)
    }));
  });
  assert.ok(finalPriceState.length&&finalPriceState.every(row=>row.disabled===row.expected),JSON.stringify(finalPriceState));
  await assertVietnameseSurface(page,'.camp',shots,'camp-purchase-sync');
  await page.screenshot({path:shots+'/camp-insufficient-gold.png'});
  console.log('PASS native camp buy / transfer / return / insufficient gold / live price controls');
  // Use real purchases to exercise a nontrivial inventory in battle details.
  await page.locator('.camp [data-pick="guan_yu"]').click();
  const swordOwnerBefore=await page.evaluate(()=>window.__yjz.story.roster.guan_yu.items.slice());
  assert.ok(current.bag>=2&&swordOwnerBefore.length<=6);
  await give.click();
  await give.click();
  assert.deepEqual(await page.evaluate(()=>window.__yjz.story.roster.guan_yu.items),[...swordOwnerBefore,30,30]);
  await page.locator('[data-go="camp-save"]').click();
  await page.locator('#save-list:not([hidden]) .save-body').waitFor();
  const saveGeometry=await page.evaluate(()=>{
    const card=document.querySelector('#save-list .saves').getBoundingClientRect();
    const head=document.querySelector('#save-list h1'), footer=document.querySelector('#save-list .archive-actions');
    const body=document.querySelector('#save-list .save-body');
    const before=[head.getBoundingClientRect().top,footer.getBoundingClientRect().bottom];
    body.scrollTop=body.scrollHeight;
    const after=[head.getBoundingClientRect().top,footer.getBoundingClientRect().bottom];
    return {fixed:before.every((v,i)=>Math.abs(v-after[i])<1),inside:after[0]>=card.top&&after[1]<=card.bottom+1,scroll:body.scrollTop};
  });
  assert.ok(saveGeometry.fixed&&saveGeometry.inside,JSON.stringify(saveGeometry));
  await page.screenshot({path:shots+'/camp-save-fixed-actions.png'});
  await assertVietnameseSurface(page,'#save-list',shots,'camp-save');
  await page.locator('#save-list [data-act="close"]').click();
  await page.locator('#save-list').waitFor({state:'hidden'});
  await page.click('[data-go="camp-go"]');
  await page.waitForSelector('.room-controls');
  await page.click('.actor[data-who="1"]');
  await page.locator('#talk .ask button').first().click();
  await page.locator('.brief').waitFor();
  await assertVietnameseSurface(page,'.brief',shots,'battle-brief');
  await page.screenshot({path:shots+'/battle-brief.png'});
  const beforeHelp=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
  await (await assertReachableControl(page,'.brief-help summary',shots,'desktop-brief-help',{parent:'.brief-body'})).click();
  await assertVietnameseSurface(page,'.brief-help',shots,'desktop-brief-help-open');
  await assertReadableLines(page,'.brief-body',shots,'desktop-brief-instructions',{content:'.brief-help p'});
  await page.locator('.brief-help summary').click();
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),beforeHelp);
  await page.locator('.brief [data-go="guide"]').click();
  await page.locator('#guide:not([hidden]) .guide-card').waitFor();
  await assertVietnameseSurface(page,'#guide',shots,'battle-brief-guide');
  await page.locator('#guide [data-guide="close"]').click();
  await page.click('[data-go="deploy"]');
  await page.waitForSelector('[data-go="battle"]');
  const beforeFormation=await page.evaluate(()=>JSON.stringify(window.__yjz.story));
  await (await assertReachableControl(page,'[data-deploy-pick="liu_bei"]',shots,'desktop-deploy-officer',{parent:'.deploy-body'})).click();
  assert.equal(await page.locator('[data-deploy-pick="liu_bei"]').getAttribute('aria-pressed'),'true');
  const firstCell=page.locator('.deploy [data-cell]').first();
  await firstCell.click();
  assert.equal(await firstCell.getAttribute('data-officer'),'liu_bei');
  assert.equal(await page.locator('[data-deploy-pick="liu_bei"]').isDisabled(),true);
  assert.equal(await page.locator('[data-go="battle"]').isDisabled(),true);
  await page.screenshot({path:shots+'/formation-manual.png'});
  await firstCell.click();
  assert.equal(await firstCell.getAttribute('data-officer'),'');
  assert.equal(await page.locator('[data-deploy-pick="liu_bei"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.story)),beforeFormation);
  await page.click('[data-go="auto"]');
  assert.ok(await page.locator('.deploy h1').isVisible());
  await page.waitForFunction(()=>document.querySelector('.deploy').scrollTop===0);
  await page.screenshot({path:shots+'/formation.png'});
  await assertVietnameseSurface(page,'.deploy',shots,'formation');
  await page.click('[data-go="battle"]');
  await page.waitForFunction(()=>window.__yjz?.mode==='idle'&&document.querySelector('#screen').hidden);
  await page.locator('#turn-next').click();
  await page.waitForFunction(()=>window.__yjz.mode==='unit');
  const u=await page.evaluate(async()=>{
    const { canCommand }=await import('/src/rules/turn.ts');
    const b=window.__yjz.b;
    const u=b.units.find(u=>canCommand(b,u));
    return {x:u.x,y:u.y};
  });
  const point=await boardPoint(page,u.x,u.y);
  await page.mouse.click(point.x,point.y);
  await page.waitForFunction(()=>window.__yjz.mode==='menu');
  await page.getByRole('menuitem',{name:'Chờ lệnh',exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('#menu .menu-action[title="Kết thúc hành động của đội này trong lượt hiện tại."]'));
  assert.deepEqual(await page.locator('#unit .stats > div > span').allTextContents(),['Công','Thủ','Di chuyển','Võ lực','Trí lực','Thống ngự']);
  await boxCheck(page,'#menu button','#menu');
  await page.waitForFunction(()=>[...document.querySelectorAll('#menu [data-reason]')].every(e=>!/\p{Script=Han}/u.test(e.dataset.reason)));
  const side=await page.evaluate(()=>{
    const unit=document.querySelector('#unit').getBoundingClientRect(), head=document.querySelector('#turn').getBoundingClientRect(), map=document.querySelector('#minimap').getBoundingClientRect(), box=document.querySelector('#minimap-box').getBoundingClientRect();
    return {unit:unit.height,head:head.height,minimap:map.bottom<=box.bottom-4};
  });
  assert.ok(side.unit>=180&&side.head<=160&&side.minimap,JSON.stringify(side));
  await page.screenshot({path:shots+'/battle-menu.png'});
  await assertVietnameseSurface(page,'#side,#menu,#log',shots,'battle-menu');
  await assertUnitInformation(page,shots,'desktop-normal-initial','normal');
  const menuState=await page.evaluate(()=>JSON.stringify(window.__yjz.b));
  await page.locator('#menu').getByRole('menuitem',{name:'Vật phẩm',exact:true}).click();
  await page.locator('#menu').getByRole('menuitem',{name:'Thanh Long Yển Nguyệt Đao',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#menu .submenu-effect')?.textContent.includes('Công +12%'));
  assert.match(await page.locator('#menu .submenu-context').innerText(),/Thanh Long Yển Nguyệt Đao/);
  await assertVietnameseSurface(page,'#menu',shots,'contextual-item-actions');
  await assertReadableLines(page,'#menu .submenu-context',shots,'desktop-item-context');
  assert.ok(await page.locator('#menu .submenu-head').evaluate(el=>{
    const head=getComputedStyle(el), panel=getComputedStyle(el.closest('#menu'));
    return head.backgroundImage.includes('/assets/ui/blue.png')&&head.backgroundImage===panel.backgroundImage&&head.backgroundColor===panel.backgroundColor;
  }));
  await page.screenshot({path:shots+'/contextual-item-actions.png'});
  await assertReachableControl(page,'#menu .menu-action:not(:disabled)',shots,'desktop-submenu-action',{parent:'#menu'});
  await (await assertReachableControl(page,'#menu .submenu-back',shots,'desktop-submenu-back',{parent:'#menu'})).click();
  await page.locator('#menu .submenu-back').click();
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),menuState);
  await page.locator('#menu').getByRole('menuitem',{name:'Chờ lệnh',exact:true}).waitFor();
  const inspectorState=()=>page.evaluate(()=>({battle:JSON.stringify(window.__yjz.b),mode:window.__yjz.mode,cam:[window.__yjz.scene.cameras.main.scrollX,window.__yjz.scene.cameras.main.scrollY]}));
  const beforeDetails=await inspectorState();
  await (await assertReachableControl(page,'#unit [data-unit-details]',shots,'desktop-detail-action',{parent:'#unit'})).click();
  await page.locator('#unit-details[open]').waitFor();
  await assertReachableControl(page,'#unit-details form button',shots,'desktop-detail-close',{parent:'#unit-details'});
  assert.match(await page.locator('#unit-details-content').innerText(),/Vật phẩm|Trang bị|Chiến thuật/);
  const normalDetails=await assertUnitDetailInformation(page,shots,'desktop-normal');
  assert.equal(normalDetails.items.filter(id=>id===30).length,2);
  await assertVietnameseSurface(page,'#unit-details',shots,'unit-details');
  await page.screenshot({path:shots+'/unit-details.png'});
  await page.keyboard.press('Escape');
  await page.locator('#unit-details').waitFor({state:'hidden'});
  assert.deepEqual(await inspectorState(),beforeDetails);
  assert.ok(await page.locator('#unit [data-unit-details]').evaluate(el=>el===document.activeElement));
  // CP13B: real selected unit and command menu, not static fixture markup.
  // Assert every core statistic is visible without scrolling at each desktop
  // geometry. Detailed skills/notes may scroll independently.
  const battleBeforeResize=await page.evaluate(()=>JSON.stringify(window.__yjz.b));
  for(const [width,height] of [[1280,800],[1366,768],[1920,1080],[1024,600],[800,600]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    const hud=await page.evaluate(()=>{
      const rect=el=>el.getBoundingClientRect();
      const within=(r,p,tolerance=1)=>r.left>=p.left-tolerance&&r.right<=p.right+tolerance&&r.top>=p.top-tolerance&&r.bottom<=p.bottom+tolerance;
      const unit=document.querySelector('#unit'), ur=rect(unit), turn=document.querySelector('#turn'), tr=rect(turn);
      const sys=document.querySelector('#sys'), sr=rect(sys), mini=document.querySelector('#minimap'), mr=rect(document.querySelector('#minimap-box'));
      const insideText=(el,parent)=>{
        const range=document.createRange(); range.selectNodeContents(el);
        return [...range.getClientRects()].every(r=>within(r,parent,1.5));
      };
      const status=[...document.querySelectorAll('#turn-status > *,#turn-next:not([hidden])')];
      const primary=[...unit.querySelectorAll('.head,dl,.stats > div')];
      const controls=[...sys.querySelectorAll('button:not([hidden])')];
      const reason=[...document.querySelectorAll('#menu [data-reason]')].map(e=>e.dataset.reason);
      const coreText=[...status,...primary,...controls,...document.querySelectorAll('#log p')].map(e=>e.textContent).join(' ');
      const log=document.querySelector('#log'), lr=rect(log), ls=getComputedStyle(log), scale=parseFloat(getComputedStyle(document.querySelector('#stage')).getPropertyValue('--stage-scale'))||1;
      const content={left:lr.left,right:lr.right,top:lr.top+(parseFloat(ls.borderTopWidth)+parseFloat(ls.paddingTop))*scale,bottom:lr.bottom-(parseFloat(ls.borderBottomWidth)+parseFloat(ls.paddingBottom))*scale};
      const logRows=[...log.querySelectorAll('p')].filter(e=>e.getClientRects().length);
      return {logWhole:logRows.length>0&&logRows.every(e=>within(rect(e),content,2)&&insideText(e,content)),
        stats:unit.querySelectorAll('.stats > div').length,
        primaryFits:primary.every(e=>within(rect(e),ur)&&insideText(e,ur)),
        turnFits:status.every(e=>within(rect(e),tr)&&insideText(e,rect(e))),
        turnOverlap:status.some((a,i)=>status.slice(i+1).some(b=>{const x=rect(a),y=rect(b);return Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1;})),
        systemFits:controls.every(e=>within(rect(e),sr)&&insideText(e,rect(e))),
        minimapFits:within(rect(mini),mr),
        han:/\p{Script=Han}/u.test(coreText+' '+reason.join(' ')),
        unitHorizontal:unit.scrollWidth-unit.clientWidth,
        sysHorizontal:sys.scrollWidth-sys.clientWidth,
        coreText,primaryBounds:primary.map(e=>({text:e.textContent,top:rect(e).top,bottom:rect(e).bottom})),unitBounds:{top:ur.top,bottom:ur.bottom}};
    });
    await page.screenshot({path:shots+'/hud-'+width+'x'+height+'.png'});
    assert.equal(hud.stats,6,JSON.stringify(hud));
    assert.ok(hud.logWhole&&hud.primaryFits&&hud.turnFits&&!hud.turnOverlap&&hud.systemFits&&hud.minimapFits&&!hud.han&&hud.unitHorizontal<=1&&hud.sysHorizontal<=1,JSON.stringify({width,height,...hud}));
    await boxCheck(page,'#menu button','#menu');
    await assertUnitInformation(page,shots,'desktop-normal-'+width+'x'+height,'normal');
    console.log('PASS Vietnamese core HUD, six stats, complete commands, status/minimap bounds, real menu',width,height);
  }
  await page.setViewportSize({width:1280,height:800});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),battleBeforeResize);
  await page.getByRole('menuitem',{name:'Chờ lệnh',exact:true}).click();
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  const before=await page.evaluate(()=>JSON.stringify(window.__yjz.b));
  await page.locator('#sys .script-toggle').click();
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  await page.locator('#sys .script-toggle').click();
  await page.locator('#sys .script-toggle').click();
  assert.equal(await page.locator('html').getAttribute('lang'),'vi-VN');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),before);
  await page.locator('#report-open').click();
  await page.locator('#battle-report[open]').waitFor();
  await page.waitForFunction(()=>document.querySelector('#report-title').textContent==='Chiến báo trận này');
  await page.screenshot({path:shots+'/battle-report.png'});
  await assertVietnameseSurface(page,'#battle-report',shots,'battle-report');
  const recentCount=await page.locator('#log p').count();
  await (await assertReachableControl(page,'#report-recent summary',shots,'desktop-recent-toggle',{parent:'#battle-report'})).click();
  assert.equal(await page.locator('#report-recent-lines p').count(),recentCount);
  assert.deepEqual(await page.locator('#report-recent-lines p').allTextContents(),await page.locator('#log p').allTextContents());
  if(recentCount)await assertReadableLines(page,'#report-recent-lines',shots,'desktop-recent-full');
  await assertVietnameseSurface(page,'#report-recent',shots,'recent-notifications');
  await page.screenshot({path:shots+'/recent-notifications.png'});
  await page.keyboard.press('Escape');
  const saveButton=page.locator('#sys').getByRole('button',{name:'Lưu game',exact:true});
  await saveButton.click();
  await page.locator('#save-list:not([hidden])').waitFor();
  await page.waitForFunction(()=>document.querySelector('#save-list .save-slot:not(.auto-slot) .slot-no').textContent==='Ô 1');
  await page.screenshot({path:shots+'/save-list.png'});
  await assertVietnameseSurface(page,'#save-list',shots,'battle-save');
  await page.locator('#save-list [data-act="write"][data-slot="0"]').click();
  await page.locator('#save-list').waitFor({state:'hidden'});
  await page.locator('#sys').getByRole('button',{name:'Tải bản lưu',exact:true}).click();
  await page.locator('#save-list [data-act="read"][data-slot="0"]').click();
  await page.waitForFunction(()=>window.__yjz.mode==='idle'&&document.querySelector('#save-list').hidden);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),before);
  // Real mode selector and original Guan Yu skill, not injected game state.
  await page.locator('#sys [data-open-mode]').click();
  await page.locator('#mode-picker [data-mode-choice="special"]').click();
  await page.locator('#mode-picker').waitFor({state:'hidden'});
  const guan=await page.evaluate(()=>{const u=window.__yjz.b.units.find(u=>u.key==='guan_yu');return {x:u.x,y:u.y};});
  const gp=await boardPoint(page,guan.x,guan.y);
  await page.mouse.click(gp.x,gp.y);
  const specialBefore=await inspectorState();
  await assertUnitInformation(page,shots,'desktop-special','special');
  await page.locator('#unit [data-unit-details]').click();
  await assertUnitDetailInformation(page,shots,'desktop-special');
  await page.locator('#unit-details [data-unit-skill="counter-double"]').click();
  await page.locator('#unit-skill[open]').waitFor();
  await assertVietnameseSurface(page,'#unit-skill',shots,'special-skill-details');
  await page.screenshot({path:shots+'/special-skill-details.png'});
  await page.keyboard.press('Escape');
  await page.locator('#unit-skill').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.unitSkill),'counter-double');
  await page.keyboard.press('Escape');
  await page.locator('#unit-details').waitFor({state:'hidden'});
  assert.deepEqual(await inspectorState(),specialBefore);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  // Runtime prompts are not campaign story records. Inspect actual text
  // before answering, including the automatic last-unit confirmation.
  const endTurnButton=page.locator('#sys').getByRole('button',{name:'Kết thúc lượt',exact:true});
  const beforeEndTurn=await page.evaluate(()=>JSON.stringify(window.__yjz.b));
  await endTurnButton.click();
  await page.locator('#talk .talk-copy').filter({hasText:'Vẫn còn quân chưa hành động. Kết thúc lượt này?'}).waitFor();
  await assertVietnameseSurface(page,'#talk',shots,'end-turn-units-remaining');
  await page.locator('#talk .ask').getByRole('button',{name:'Không',exact:true}).click();
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),beforeEndTurn);
  const remaining=()=>page.evaluate(async()=>{
    const {canCommand}=await import('/src/rules/turn.ts');
    const b=window.__yjz.b;
    return b.units.filter(u=>canCommand(b,u)).length;
  });
  const total=await remaining();
  assert.ok(total>0&&total<=15);
  for(let left=total;left>0;left--){
    await page.locator('#turn-next').click();
    await page.waitForFunction(()=>window.__yjz.mode==='unit');
    const current=await page.evaluate(async()=>{
      const {canCommand}=await import('/src/rules/turn.ts');
      const {convert}=await import('/src/zh.ts');
      const b=window.__yjz.b, name=document.querySelector('#unit h2').textContent;
      const u=b.units.find(u=>canCommand(b,u)&&convert(u.name)===name);
      if(!u)throw Error('Selected unit not found: '+name);
      return {x:u.x,y:u.y};
    });
    const point=await boardPoint(page,current.x,current.y);
    await page.mouse.click(point.x,point.y);
    await page.waitForFunction(()=>window.__yjz.mode==='menu');
    await page.locator('#menu').getByRole('menuitem',{name:'Chờ lệnh',exact:true}).click();
    if(left>1){
      await page.waitForFunction(()=>window.__yjz.mode==='idle');
      assert.equal(await remaining(),left-1);
    }
  }
  await page.locator('#talk .talk-copy').filter({hasText:'Toàn quân đã hành động xong. Kết thúc lượt này?'}).waitFor();
  await assertVietnameseSurface(page,'#talk',shots,'end-turn-all-acted');
  await page.screenshot({path:shots+'/end-turn-all-acted.png'});
  assert.equal(await remaining(),0);
  const allActed=await page.evaluate(()=>JSON.stringify(window.__yjz.b));
  await page.locator('#talk .ask').getByRole('button',{name:'Không',exact:true}).click();
  await page.waitForFunction(()=>window.__yjz.mode==='idle');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__yjz.b)),allActed);
  await page.locator('#sys').getByRole('button',{name:'Rút toàn quân',exact:true}).click();
  await assertVietnameseSurface(page,'#talk',shots,'withdraw-confirm');
  await page.locator('#talk .ask button').first().click();
  await page.locator('.result').waitFor();
  assert.equal(await page.evaluate(()=>window.__yjz.b.stage),'lost');
  await assertVietnameseSurface(page,'.result',shots,'actual-defeat');
  assert.equal(await page.locator('.result .squad tbody tr').count(),3);
  const resultLayout=await page.locator('.result').evaluate(el=>{
    const r=el.getBoundingClientRect(),footer=el.querySelector('.result-actions').getBoundingClientRect();
    return footer.top>=r.top&&footer.bottom<=r.bottom+1&&el.scrollWidth<=el.clientWidth+1;
  });
  assert.ok(resultLayout);
  await page.screenshot({path:shots+'/actual-defeat.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS first story, camp, deployment, real battle menu, locale roundtrip, save/load and state preservation, special skill and actual defeat');
  await finishGameplayAudit();
  await page.close();
} finally { await browser.close(); }
