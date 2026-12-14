import { describe, expect, it } from 'vitest';
import { storyText } from '../src/i18n/story-localization';
import game from '../src/data/game.json';
import locale from '../src/i18n/vi-story.json';

describe('original script localization overlay', () => {
  it('matches original main script and scene positions', () => {
    for (const [scope, entries] of Object.entries(locale)) {
      const sceneId = scope.startsWith('scene:') ? scope.slice(6) : '';
      const steps = scope === 'campaign:yingjiezhuan' ? game.steps :
        sceneId ? game.scenes[sceneId as keyof typeof game.scenes] : undefined;
      if (!steps) continue;
      for (const [index, entry] of Object.entries(entries)) {
        const step = steps[Number(index)];
        expect(step && 'text' in step ? step.text : undefined).toBe(entry.source);
        expect(storyText('vi-VN',scope,Number(index),entry.source)).toBe(entry.vi);
      }
    }
  });
  it('covers the original prologue and first chapter main narrative', () => {
    for (let i = 0; i < 2610; i++) {
      const step = game.steps[i];
      if ((step.t !== 'say' && step.t !== 'text') || !step.text) continue;
      const entry = locale['campaign:yingjiezhuan'][String(i) as keyof typeof locale['campaign:yingjiezhuan']];
      expect(entry?.source, `step ${i}`).toBe(step.text);
    }
  });
  it('covers the Quan Do main narrative and preserves original choices', () => {
    for (let i = 2610; i < 3149; i++) {
      const step = game.steps[i];
      if ((step.t === 'say' || step.t === 'text' || step.t === 'ending') && step.text) {
        expect(storyText('vi-VN','campaign:yingjiezhuan',i,step.text), 'step '+i).not.toBe(step.text);
        expect(storyText('zh-TW','campaign:yingjiezhuan',i,step.text)).toBe(step.text);
      }
      if (step.t === 'choice' && 'options' in step) {
        for (const [j,o] of (step.options ?? []).entries()) {
          expect(storyText('vi-VN','campaign:yingjiezhuan:choice:'+i,j,o.label), 'choice '+i+':'+j).not.toBe(o.label);
          expect(storyText('zh-TW','campaign:yingjiezhuan:choice:'+i,j,o.label)).toBe(o.label);
        }
      }
    }
    expect(storyText('vi-VN','campaign:yingjiezhuan:choice:2663',0,'是，那人是關羽！')).toBe('Phải, người đó là Quan Vũ!');
    expect(storyText('vi-VN','campaign:yingjiezhuan:choice:3018',1,'在汝南戰曹操')).toBe('Đánh Tào Tháo tại Nhữ Nam');
  });
  it('never rewrites original language or mismatched source', () => {
    const entry = locale['campaign:yingjiezhuan']['5'];
    expect(storyText('zh-TW','campaign:yingjiezhuan',5,entry.source)).toBe(entry.source);
    expect(storyText('vi-VN','campaign:yingjiezhuan',5,'different source')).toBe('different source');
    expect(storyText('vi-VN','campaign:independent',5,entry.source)).toBe(entry.source);
  });
});
