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

// Real interaction targets only. Scroll the original container as a player
// would, then verify the actual viewport, clipping and hit testing.
export async function assertReachableControl(page,selector,shots,tag,{touch=false,parent}={}){
  const control=page.locator(selector).first();
  await control.waitFor({state:'visible'});
  await control.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const viewport=page.viewportSize();
  assert.ok(viewport,tag+' configured viewport required');
  const geometry=await control.evaluate((el,parent)=>{
    const r=el.getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    const owner=parent?el.closest(parent):null;
    const text=[];
    if(!(el instanceof HTMLSelectElement)){
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        if(!node.nodeValue?.trim())continue;
        const range=document.createRange();range.selectNode(node);
        for(const line of range.getClientRects())if(line.width>0&&line.height>0)text.push(line.toJSON());
      }
    }
    const cs=getComputedStyle(el);
    const panel=el.closest('#unit-details,#battle-report,#talk,#menu,#side,.card');
    // The native Web baseline has two intentional surfaces. The briefing,
    // deployment/result cards rendered by screen(..., false) sit over the
    // original title illustration, not over the repeated blue texture.
    // Classify by the actual screen/card role, never by a missing texture.
    const artworkOverlay=!!panel?.matches('#screen.scroll .card:is(.brief,.deploy,.result)');
    const panelCss=panel?getComputedStyle(panel):null;
    const screen=artworkOverlay?panel.closest('#screen.scroll'):null;
    const palette=getComputedStyle(document.documentElement);
    const ctx=document.createElement('canvas').getContext('2d');
    const color=value=>{ctx.fillStyle=value.trim();return ctx.fillStyle;};
    const style={font:cs.fontFamily,background:color(cs.backgroundColor),ink:color(cs.color),
      border:color(cs.borderTopColor),borderWidth:parseFloat(cs.borderTopWidth),
      image:cs.backgroundImage,panelImage:panelCss?.backgroundImage??null,
      panelBackground:panelCss?color(panelCss.backgroundColor):null,
      panelKind:artworkOverlay?'native-artwork-overlay':'native-textured-panel',
      screenImage:screen?getComputedStyle(screen).backgroundImage:null,
      expectedOverlay:color('rgba(12, 20, 48, 0.94)'),
      palette:{blue:color(palette.getPropertyValue('--blue')),gold:color(palette.getPropertyValue('--gold')),
        border:color(palette.getPropertyValue('--blue-hi')),ink:color(palette.getPropertyValue('--ink'))},
      nativeAction:el.matches('.vi-aux-action,.deploy-officer'),
      compact:el.matches('.vi-aux-action'),disclosure:el.matches('summary'),display:cs.display,
      localeField:el.id==='game-locale',
      peer:el.id==='game-locale'?(()=>{
        const native=getComputedStyle(document.querySelector('#battle-unit-size'));
        return {font:native.fontFamily,background:color(native.backgroundColor),border:color(native.borderTopColor),height:native.minHeight};
      })():null,minHeight:cs.minHeight};
    const name=el.querySelector('.deploy-identity b');
    let nameLines=[];
    if(name){const range=document.createRange();range.selectNodeContents(name);nameLines=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>r.toJSON());}
    return {label:el instanceof HTMLSelectElement?el.selectedOptions[0]?.textContent:el.innerText,
      rect:r.toJSON(),parent:owner?.getBoundingClientRect().toJSON()??null,text,style,
      officerName:name?.textContent??null,nameLines,
      disabled:el.matches(':disabled'),hit:!!hit&&el.contains(hit)};
  },parent);
  const evidence={selector,tag,viewport,geometry};
  mkdirSync(shots,{recursive:true});
  writeFileSync(shots+'/'+tag+'-control.json',JSON.stringify(evidence,null,2));
  const r=geometry.rect, inside=(a,b,t=1)=>a.left>=b.left-t&&a.top>=b.top-t&&a.right<=b.right+t&&a.bottom<=b.bottom+t;
  assert.ok(r.width>0&&r.height>0&&!geometry.disabled&&geometry.hit,tag+' control not reachable '+JSON.stringify(evidence));
  assert.ok(inside(r,{left:0,top:0,right:viewport.width,bottom:viewport.height}),tag+' control outside viewport '+JSON.stringify(evidence));
  if(parent)assert.ok(geometry.parent&&inside(r,geometry.parent),tag+' control clipped by parent '+JSON.stringify(evidence));
  if(touch)assert.ok(r.width>=43.5&&r.height>=43.5,tag+' touch target '+JSON.stringify(evidence));
  assert.ok(geometry.text.every(line=>inside(line,r,2)),tag+' text clipped '+JSON.stringify(evidence));
  const s=geometry.style;
  if(s.nativeAction||s.disclosure||s.localeField){
    assert.ok(s.font.includes('PixelVN'),tag+' inconsistent Vietnamese control font '+JSON.stringify(evidence));
    if(s.panelKind==='native-artwork-overlay'){
      assert.equal(s.panelImage,'none',tag+' unexpected background on native artwork overlay '+JSON.stringify(evidence));
      assert.equal(s.panelBackground,s.expectedOverlay,tag+' native translucent card background changed '+JSON.stringify(evidence));
      assert.ok(s.screenImage?.includes('/assets/title.png'),tag+' original title artwork missing '+JSON.stringify(evidence));
    }else{
      assert.ok(s.panelImage?.includes('/assets/ui/blue.png'),tag+' native panel texture missing '+JSON.stringify(evidence));
    }
  }
  if(s.nativeAction){
    assert.ok([s.palette.blue,s.palette.gold].includes(s.background)&&s.image==='none',tag+' non-native action skin '+JSON.stringify(evidence));
    assert.ok([s.palette.border,s.palette.gold].includes(s.border)&&s.borderWidth>0,tag+' non-native button border '+JSON.stringify(evidence));
    if(s.background===s.palette.gold)assert.equal(s.ink,s.palette.ink,tag+' unreadable highlighted button');
  }
  if(s.compact||s.disclosure){
    assert.ok(geometry.text.length&&geometry.text.every(line=>Math.abs(line.top-geometry.text[0].top)<=2),tag+' short label wrapped '+JSON.stringify(evidence));
  }
  if(s.disclosure)assert.equal(s.display,'list-item',tag+' native disclosure marker lost');
  if(s.localeField)assert.deepEqual({font:s.font,background:s.background,border:s.border,height:s.minHeight},s.peer,tag+' inconsistent native selector');
  if(['Lưu Bị','Quan Vũ','Trương Phi'].includes(geometry.officerName))
    assert.ok(geometry.nameLines.length===1,tag+' familiar officer name wrapped '+JSON.stringify(evidence));
  console.log('PASS added control reachable / native visual style',tag,geometry.label);
  return control;
}

// Verify that every rendered line in an existing scroll surface can actually
// be read, not just that its textContent exists somewhere in the DOM.
// Test-only scrolling follows the real scroll container, then restores it.
export async function assertReadableLines(page,selector,shots,tag,{content}={}){
  const host=page.locator(selector).first();
  await host.waitFor({state:'visible'});
  await host.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const viewport=page.viewportSize();
  assert.ok(viewport,tag+' viewport required');
  const actual=await host.evaluate((root,{content,viewport})=>{
    const scope=content?root.querySelector(content):root;
    if(!scope)throw Error('Missing scroll content '+content);
    const start=root.scrollTop, nodes=[];
    const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      if(n.nodeValue?.trim()&&n.parentElement?.getClientRects().length)nodes.push(n);
    }
    const frame=()=>{
      const r=root.getBoundingClientRect(), sx=r.width/Math.max(1,root.offsetWidth), sy=r.height/Math.max(1,root.offsetHeight);
      return {left:Math.max(0,r.left+root.clientLeft*sx),top:Math.max(0,r.top+root.clientTop*sy),
        right:Math.min(viewport.width,r.left+(root.clientLeft+root.clientWidth)*sx),
        bottom:Math.min(viewport.height,r.top+(root.clientTop+root.clientHeight)*sy),sy};
    };
    const rows=[];
    const read=range=>[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);
    try{
      for(const node of nodes){
        const range=document.createRange();range.selectNodeContents(node);
        const count=read(range).length;
        for(let i=0;i<count;i++){
          let line=read(range)[i], clip=frame();
          if(line.top<clip.top-1||line.bottom>clip.bottom+1){
            root.scrollTop+=(line.top+line.height/2-(clip.top+clip.bottom)/2)/clip.sy;
            line=read(range)[i];clip=frame();
          }
          if(!line){rows.push({text:node.nodeValue,index:i,readable:false,reason:'line disappeared'});continue;}
          const hit=document.elementFromPoint(line.left+line.width/2,line.top+line.height/2);
          const fits=line.left>=clip.left-2&&line.right<=clip.right+2&&line.top>=clip.top-2&&line.bottom<=clip.bottom+2;
          const visible=!!hit&&root.contains(hit)&&(node.parentElement.contains(hit)||hit.contains(node.parentElement));
          rows.push({text:node.nodeValue,index:i,rect:line.toJSON(),clip,scroll:root.scrollTop,readable:fits&&visible});
        }
      }
    }finally{root.scrollTop=start;}
    return {clientWidth:root.clientWidth,scrollWidth:root.scrollWidth,rows};
  },{content,viewport});
  mkdirSync(shots,{recursive:true});
  writeFileSync(shots+'/'+tag+'-lines.json',JSON.stringify(actual,null,2));
  assert.ok(actual.rows.length>0,tag+' no readable text lines');
  assert.ok(actual.scrollWidth<=actual.clientWidth+2,tag+' horizontal overflow '+JSON.stringify(actual));
  assert.ok(actual.rows.every(r=>r.readable),tag+' unreadable / covered text '+JSON.stringify(actual.rows.filter(r=>!r.readable)));
  console.log('PASS all rendered lines reachable',tag,actual.rows.length);
}
