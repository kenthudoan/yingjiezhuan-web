// Actual camp geometry, including the owner's short landscape viewport.
import assert from 'node:assert/strict';
export async function assertCampLayout(page,tag,touch=false){
  await page.locator('.card.camp').waitFor();
  // CP14G: no added camp shortcut controls in any desktop or touch layout.
  assert.equal(await page.locator('.camp .camp-jumps, .camp [data-camp-jump]').count(),0,tag);
  for(const id of ['camp-items-anchor','camp-info-anchor','camp-shop-anchor']){
    assert.equal(await page.locator('.camp #'+id).count(),1,tag+' '+id);
  }
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const viewport=page.viewportSize();
  assert.ok(viewport,tag+' requires a known viewport');
  const result=await page.locator('.card.camp').evaluate((card,viewport)=>{
    const rect=e=>e.getBoundingClientRect();
    const rangeRect=e=>{const r=document.createRange();r.selectNodeContents(e);return [...r.getClientRects()];};
    const hFits=(child,parent)=>child.left>=parent.left-1.5&&child.right<=parent.right+1.5;
    const cardRect=rect(card);
    const rows=[...card.querySelectorAll('.camp-cols > section:first-child .row:has(> .name)')].map(row=>{
      const name=row.querySelector('.name'), b=name.querySelector('b'), status=name.querySelector('i'), meta=name.querySelector('span'), toggle=row.querySelector('.tog');
      const nr=rect(name), rr=rect(row), br=rangeRect(b);
      const inside=[b,status,meta].filter(Boolean).every(el=>rangeRect(el).every(r=>hFits(r,nr)));
      return {name:b.textContent,lines:br.length,inside,rowFits:hFits(nr,rr)&&(!toggle||hFits(rect(toggle),rr)),
        noOverlap:!toggle||nr.right<=rect(toggle).left+1,
        touchSize:!toggle||rect(toggle).width>=43.5&&rect(toggle).height>=43.5};
    });
    const info=[...card.querySelectorAll('.info > div')].map(el=>({text:el.innerText,
      fits:[...el.children].every(c=>rangeRect(c).every(r=>hFits(r,rect(el))))}));
    const footer=rect(card.querySelector('.end'));
    const sections=[...card.querySelectorAll('.camp-cols > section')];
    return {rows,info,cardWidth:cardRect.width,viewportWidth:viewport.width,
      cardBounds:cardRect.toJSON(), layoutViewport:{width:document.documentElement.clientWidth,height:document.documentElement.clientHeight},
      visualViewport:{width:visualViewport?.width,height:visualViewport?.height,scale:visualViewport?.scale},
      cardInsideViewport:cardRect.left>=-1&&cardRect.top>=-1&&cardRect.right<=viewport.width+1&&cardRect.bottom<=viewport.height+1,
      footerInside:footer.top>=cardRect.top-1&&footer.bottom<=cardRect.bottom+1,
      noHorizontalOverflow:[card,...sections].every(e=>e.scrollWidth<=e.clientWidth+2)};
  },viewport);
  assert.ok(result.cardInsideViewport,tag+' camp outside actual viewport '+JSON.stringify(result));
  assert.ok(result.rows.length>=3,tag+' '+JSON.stringify(result));
  assert.ok(result.rows.every(r=>r.inside&&r.rowFits&&r.noOverlap&&(!touch||r.touchSize)),tag+' '+JSON.stringify(result));
  for(const name of ['Lưu Bị','Quan Vũ','Trương Phi']){
    const row=result.rows.find(r=>r.name===name);
    assert.ok(row&&row.lines===1,tag+' '+JSON.stringify(result.rows));
  }
  assert.ok(result.info.length&&result.info.every(r=>r.fits)&&result.noHorizontalOverflow,tag+' '+JSON.stringify(result));
  if(result.viewportWidth>=720)assert.ok(result.footerInside,tag+' '+JSON.stringify(result));
  if(tag.includes('962'))assert.ok(result.cardWidth>=result.viewportWidth*.85,tag+' '+JSON.stringify(result));
  console.log('PASS native camp geometry / intact Vietnamese names',tag);
  return result;
}
