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
  it('never rewrites original language or mismatched source', () => {
    const entry = locale['campaign:yingjiezhuan']['5'];
    expect(storyText('zh-TW','campaign:yingjiezhuan',5,entry.source)).toBe(entry.source);
    expect(storyText('vi-VN','campaign:yingjiezhuan',5,'different source')).toBe('different source');
    expect(storyText('vi-VN','campaign:independent',5,entry.source)).toBe(entry.source);
  });
});
