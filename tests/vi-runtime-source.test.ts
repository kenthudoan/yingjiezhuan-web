/// <reference types="node" />
// Strict source-derived inventory for the Web presentation, not canonical game data.
// Dynamic interpolations require representative runtime tests; native OS-only
// widgets are tracked separately and cannot be certified by the Web converter.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { vietnameseText } from '../src/i18n/translate';
import { toSimplified } from '../src/zh';
import { PASSIVE_SKILLS, SKILL_IDS } from '../src/rules/skills';
import { TB } from '../src/rules/core';
import type { TextSurface } from '../src/i18n/runtime-text';

const han=/\p{Script=Han}/u;
const root = new URL('../', import.meta.url);
const files = [
  'index.html','src/main.ts','src/skill-books-ui.ts','src/skill-books.ts',
  'src/battle-event-text.ts','src/battle-report.ts','src/battle-forecast.ts',
  'src/scene.ts','src/save-archive.ts','src/save-crypto.ts','src/webdav.ts',
  'src/trainer.ts','src/support.ts','src/result.ts','src/stage.ts','src/story.ts',
  'src/battle-display.ts','src/battle-meter.ts','src/auto-save-backups.ts','src/pwa.ts'
];
const bridgeFiles=[
  'desktop/main.cjs','desktop/webdav-credentials.cjs',
  'android/app/src/main/java/dev/vitta/yingjiezhuan/MainActivity.java',
  'android/app/src/main/java/dev/vitta/yingjiezhuan/WebDavCredentialVault.java'
];
type Row={file:string;line:number;source:string;surface:TextSurface;rendered?:string;reason?:string};
// Exempt fragments only in the exact owning source, not broad text families.
const fragments:Record<string,string> = {
  'src/main.ts:· 我军限定':'prefix in a generated passive-skill detail row',
  'src/main.ts:· 当前不可发动':'prefix in a generated passive-skill detail row',
  'src/main.ts:音效':'source prefix used to bind the sound control',
  'src/main.ts:镜头跟随':'source prefix used to bind the camera control',
  'src/main.ts:移动速度':'source prefix used to bind the movement-speed control',
  'src/main.ts:横屏':'suffix in the complete orientation label',
  'src/main.ts:竖屏':'suffix in the complete orientation label',
  'src/main.ts:[save] 找不到 #stage，存档浮层挂到 body':'developer console diagnostic',
  'src/battle-forecast.ts:，可能被识破':'suffix in the full strategy forecast',
  'src/pwa.ts:离线支持未启用：':'console.warn diagnostic only; no player-visible DOM or canvas sink',
  'index.html:简体中文':'locale chooser is explicitly updated by refreshScript',
  'index.html:繁體中文':'locale chooser is explicitly updated by refreshScript',
};
for(const numeral of ['一','二','三','四','五','六'])fragments['src/main.ts:'+numeral]='canonical save-slot identifier; formatted in complete slot labels';

function sourceRows():{rows:Row[];excluded:Row[]}{
  const rows:Row[]=[],excluded:Row[]=[];
  const seen=new Set<string>();
  for(const file of [...files,...bridgeFiles]){
    const bridge=bridgeFiles.includes(file);
    const content=readFileSync(new URL(file,root),'utf8');
    for(const [index,line] of content.split(/\r?\n/).entries()){
      if(/^\s*(?:\/\/|\/\*|\*|<!--)/.test(line))continue;
      const add=(raw:string,surface:TextSurface='ui')=>{
        const source=raw.replace(/\\n/g,'\n').replace(/\\t/g,'\t').trim();
        if(!han.test(source)||/[<>{}$\x60]/.test(source)||source.includes("' +")||source.includes('" +'))return;
        const key=file+'\0'+surface+'\0'+source;
        if(seen.has(key))return;
        seen.add(key);
        const row:Row={file,line:index+1,source,surface};
        const reason=fragments[file+':'+source];
        if(reason){excluded.push({...row,reason});return;}
        rows.push(row);
      };
      if(bridge){
        // These messages are delivered to the Web settings surface by the
        // existing bridge; OS-only alert titles/toasts are not counted here.
        for(const m of line.matchAll(/\b(?:Error|IllegalArgumentException)\(\s*(['"])((?:\\.|(?!\1)[^\\\r\n])*?)\1/g))add(m[2]);
        for(const m of line.matchAll(/credentialWarning\s*=\s*(['"])(.*?)\1/g))add(m[2]);
        if(file==='desktop/webdav-credentials.cjs'){
          for(const m of line.matchAll(/const missing\s*=\s*(['"])(.*?)\1/g))add(m[2]);
        }
        if(line.includes('"连接失败，请检查网络、地址和 HTTPS 证书。"'))add('连接失败，请检查网络、地址和 HTTPS 证书。');
        continue;
      }
      for(const m of line.matchAll(/\b(log|forecast|banner|showSaveNotice|confirmBox|showTitle|notice|alert|confirm|Error|RangeError)\(\s*(['"])((?:\\.|(?!\2)[^\\\r\n])*?)\2/g))add(m[3],m[1]==='log'?'report':m[1]==='forecast'?'forecast':'ui');
      for(const m of line.matchAll(/\b(?:innerText|textContent|title|placeholder)\s*=\s*(['"])((?:\\.|(?!\1)[^\\\r\n])*?)\1/g))add(m[2]);
      for(const m of line.matchAll(/\b(?:title|aria-label|placeholder|alt|data-reason|label)="([^"{}$]+)"/g))add(m[1]);
      for(const m of line.matchAll(/>((?:[^<>{}$\x60"'\r\n])+)</g))add(m[1]);
      if(file.endsWith('.ts')){
        // Includes literal branches in ternaries and actual canvas labels.
        // Mark grammar fragments above instead of silently dropping them.
        for(const m of line.matchAll(/(['"])((?:\\.|(?!\1)[^\\\r\n])*?)\1/g)){
          const s=m[2].trim();
          if(s.includes('=>')||s.includes('(')&&s.includes(')')&&/^[A-Za-z]/.test(s))continue;
          add(s,file==='src/battle-event-text.ts'?'report':'ui');
        }
      }
    }
  }
  return {rows,excluded};
}

describe('Web runtime localization inventory',()=>{
  it('translates source literals and emits auditable missing-string evidence',()=>{
    const {rows,excluded}=sourceRows();
    const checked=rows.map(row=>({...row,rendered:vietnameseText(row.source,toSimplified,row.surface)}));
    const missing=checked.filter(row=>han.test(row.rendered));
    const evidence={files:[...files,...bridgeFiles],checked:checked.length,excluded,missing,rows:checked,
      limitations:'Literal and markup inventory only. Interpolated expressions, native-only dialogs and artwork require separate dynamic/platform/visual evidence.'};
    mkdirSync('artifacts',{recursive:true});
    writeFileSync('artifacts/vi-runtime-source.json',JSON.stringify(evidence,null,2));
    console.log('Vietnamese runtime literals',JSON.stringify({checked:checked.length,excluded:excluded.length,missing}));
    expect(checked.length).toBeGreaterThan(300);
    expect(missing,JSON.stringify(missing.slice(0,60))).toEqual([]);
  });
  it('exercises compound runtime text across actual skills, classes and conditional branches',()=>{
    const check=(s:string,surface:TextSurface='ui')=>expect(vietnameseText(s,toSimplified,surface),s).not.toMatch(han);
    for(const id of SKILL_IDS){
      const skill=PASSIVE_SKILLS[id];
      for(const origin of ['天赋','研习']){
        for(const status of ['',' · 当前不可发动']){
          check(origin+(skill.playerOnly?' · 我军限定':'')+status+' · '+skill.description);
        }
      }
      check('被动技能：'+skill.name);
      check('「'+skill.name+'」已放入技能书库。');
    }
    for(const name of TB.classNames){
      check('Lv12　'+name);
      check('劉備 轉職為'+name+'。','report');
    }
    const samples:[string,TextSurface][]=[
      ['全部队行动完毕。结束本回合吗？','ui'],
      ['还有部队没有行动。结束本回合吗？','ui'],
      ['出征 → 戰後','ui'],['擊退','ui'],
      ['成長與戰績 · 3 勝 · 擊退 12','ui'],
      ['劉備的勝場','ui'],
      ['戰役進度 · 已勝 5 關','ui'],
      ['最近一勝　汜水關之戰 · 9 回合','ui'],
      ['已勝　汜水關之戰','ui'],
      ['已按本關限制編成 3 名，還可選 2 名。','ui'],
      ['检测到无法解密的本地存档；可尝试导入备份。','ui'],
      ['保存失败：无法读取文件','ui'],
      ['自动档的数据格式无效。','ui'],
      ['檔 六','ui'],
      ['读取自动档备份三','ui'],
      ['第 23 回合','ui'],
      ['胜利条件变更 · 擊破敵軍主將','ui'],
      ['再点同一指令确认\n可攻击 2 队\n華雄、呂布','forecast'],
      ['移至此处可攻击\n華雄、呂布','forecast'],
      ['士气+10','ui'],
      ['劉備使出「援助」：關羽毫无变化','report'],
      ['击破敌军主将','ui'],
      ['剧本里的人 person_999 在武将表里没有，加入这一步略过。','report'],
      ['同步已完成，但系统未能保存密码。','ui'],
      ['WebDAV 请求失败（HTTP 503），请检查地址、账号和服务器权限。','ui']
    ];
    for(const [s,surface] of samples)check(s,surface);
  });
});
