// Assert the rendered Vietnamese presentation, including offscreen scroll
// content and native select options, not canonical data or user input values.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
export async function assertVietnameseSurface(page, selector, shots, tag) {
  await page.locator(selector).first().waitFor({state:'visible'});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const audit=await page.evaluate(selector=>{
    const han=/\p{Script=Han}/u;
    const attrs=['title','placeholder','alt','aria-label','data-reason','label'];
    const roots=[...document.querySelectorAll(selector)];
    const visible=el=>{
      if(el.closest('script,style,noscript,textarea,[hidden]'))return false;
      if(el instanceof HTMLOptionElement||el instanceof HTMLOptGroupElement){
        const select=el.closest('select');
        return !!select&&visible(select);
      }
      const style=getComputedStyle(el);
      return style.display!=='none'&&style.visibility!=='hidden'&&style.visibility!=='collapse'&&el.getClientRects().length>0;
    };
    const misses=[];
    let strings=0;
    const check=(el,kind,value)=>{
      if(!value||!value.trim())return;
      strings++;
      if(han.test(value))misses.push({element:el.id?'#'+el.id:el.tagName.toLowerCase(),kind,value:value.trim()});
    };
    for(const root of roots){
      for(const el of [root,...root.querySelectorAll('*')]){
        if(!visible(el))continue;
        for(const attr of attrs)check(el,attr,el.getAttribute(attr));
        for(const node of el.childNodes){
          if(node.nodeType!==Node.TEXT_NODE)continue;
          if(!(el instanceof HTMLOptionElement)){
            const range=document.createRange(); range.selectNode(node);
            if(!range.getClientRects().length)continue;
          }
          check(el,'text',node.textContent);
        }
        // Dynamic CSS captions use attr(data-reason); also catch literal
        // generated strings in other pseudo-elements, if any.
        for(const pseudo of ['::before','::after']){
          const content=getComputedStyle(el,pseudo).content;
          if(content&&content!=='none'&&content!=='normal')check(el,pseudo,content);
        }
      }
    }
    return {locale:document.documentElement.lang,selector,roots:roots.length,strings,misses};
  },selector);
  mkdirSync(shots,{recursive:true});
  writeFileSync(shots+'/'+tag+'-vi-text.json',JSON.stringify(audit,null,2));
  assert.equal(audit.locale,'vi-VN',tag);
  assert.ok(audit.roots&&audit.strings,tag+' must inspect actual text');
  assert.deepEqual(audit.misses,[],tag+': '+JSON.stringify(audit.misses));
  console.log('PASS Vietnamese DOM/tooltip/accessibility',tag,audit.strings);
  return audit;
}
