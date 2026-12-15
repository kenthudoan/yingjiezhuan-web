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

// The explicit surface snapshots above inspect even scrollable offscreen text.
// This independent monitor catches briefly displayed questions, notifications,
// and visible text between those snapshots. Installed by tests only; no
// production DOM, game-state, rendering, or locale changes.
function installRuntimeMonitor(){
  if(window.__viRuntimeMonitor)return;
  const marker='__YJZ_VI_RUNTIME__';
  const han=/\p{Script=Han}/u;
  const attrs=['title','placeholder','alt','aria-label','data-reason','label'];
  const seen=new Set();
  let frames=0,queued=false,finished=false;
  const visible=el=>{
    if(!el||el.closest('script,style,noscript,textarea,[contenteditable],[hidden],dialog:not([open])'))return false;
    if(el instanceof HTMLOptionElement||el instanceof HTMLOptGroupElement)return visible(el.closest('select'));
    const cs=getComputedStyle(el);
    if(cs.display==='none'||cs.visibility!=='visible')return false;
    return [...el.getClientRects()].some(r=>r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight);
  };
  const emit=(kind,value,element,visibleCanvas=false)=>{
    if(document.documentElement?.lang!=='vi-VN'||!han.test(value))return;
    const key=kind+'\0'+value+'\0'+element;
    if(seen.has(key))return;
    seen.add(key);
    console.debug(marker+JSON.stringify({kind,value,element,visibleCanvas}));
  };
  const scan=()=>{
    if(finished||document.documentElement?.lang!=='vi-VN'||!document.body)return;
    frames++;
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const value=node.nodeValue?.trim()??'';
      const el=node.parentElement;
      if(!han.test(value)||!visible(el))continue;
      if(!(el instanceof HTMLOptionElement)){
        const range=document.createRange();range.selectNode(node);
        if(![...range.getClientRects()].some(r=>r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight))continue;
      }
      emit('text',value,el.id?'#'+el.id:el.tagName.toLowerCase());
    }
    for(const el of document.querySelectorAll(attrs.map(a=>'['+a+']').join(','))){
      if(!attrs.some(a=>han.test(el.getAttribute(a)??''))||!visible(el))continue;
      for(const a of attrs)emit(a,el.getAttribute(a)??'',el.id?'#'+el.id:el.tagName.toLowerCase());
    }
    emit('title',document.title,'document');
  };
  const schedule=()=>{
    if(queued||finished)return;
    queued=true;requestAnimationFrame(()=>{queued=false;scan();});
  };
  const observer=new MutationObserver(schedule);
  observer.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['hidden','open','lang','class','style',...attrs]});
  // Phaser may render text to an intermediate texture canvas. Record those
  // separately; only text actually painted to a visible canvas is a hard gate.
  for(const method of ['fillText','strokeText']){
    const original=CanvasRenderingContext2D.prototype[method];
    CanvasRenderingContext2D.prototype[method]=function(text,...args){
      const canvas=this.canvas;
      if(han.test(String(text))){
        const shown=canvas.isConnected&&visible(canvas);
        emit(shown?'canvas-visible':'canvas-texture',String(text),canvas.id||'canvas',shown);
      }
      return original.call(this,text,...args);
    };
  }
  window.__viRuntimeMonitor={get frames(){return frames;},flush:scan,stop(){scan();finished=true;observer.disconnect();}};
  document.addEventListener('DOMContentLoaded',schedule,{once:true});
  schedule();
}

export async function watchVietnameseRuntime(page,shots,tag){
  const rows=new Map(),marker='__YJZ_VI_RUNTIME__';
  const onConsole=msg=>{
    const text=msg.text();
    if(!text.startsWith(marker))return;
    try{
      const row=JSON.parse(text.slice(marker.length));
      rows.set(row.kind+'\0'+row.element+'\0'+row.value,row);
    }catch{ /* unrelated browser diagnostics are not localization evidence */ }
  };
  page.on('console',onConsole);
  await page.addInitScript(installRuntimeMonitor);
  return async()=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const frames=await page.evaluate(()=>{window.__viRuntimeMonitor?.stop();return window.__viRuntimeMonitor?.frames??0;});
    const observed=[...rows.values()];
    const misses=observed.filter(row=>row.kind!=='canvas-texture');
    const textureCandidates=observed.filter(row=>row.kind==='canvas-texture');
    const evidence={tag,frames,misses,textureCandidates,limitations:'Mutation/paint sampling of actual browser interactions. Does not OCR bitmap assets or certify offscreen Phaser textures and all possible game paths.'};
    mkdirSync(shots,{recursive:true});
    writeFileSync(shots+'/'+tag+'-runtime-vi-text.json',JSON.stringify(evidence,null,2));
    page.off('console',onConsole);
    assert.ok(frames>0,tag+' runtime monitor did not inspect Vietnamese frames');
    assert.deepEqual(misses,[],tag+' runtime Vietnamese leakage: '+JSON.stringify(misses));
    console.log('PASS live Vietnamese DOM and visible canvas text',tag,frames,'frames; texture candidates',textureCandidates.length);
  };
}
