import { describe, expect, it } from 'vitest';
import translations from '../src/i18n/vi-story.json';
import { storyText } from '../src/i18n/story-localization';
import { SCRIPT } from '../src/data/game';

describe('Full native campaign localization contract', () => {
  it('resolves every source-guarded record and preserves the traditional source', () => {
    let count = 0;
    for (const [scope, entries] of Object.entries(translations as Record<string, Record<string, {source:string;vi:string}>>)) {
      for (const [index, entry] of Object.entries(entries)) {
        const id = scope + '#' + index;
        expect(entry.vi.trim(), id).not.toBe('');
        expect(entry.vi, id).not.toMatch(/\p{Script=Han}/u);
        expect(storyText('vi-VN',scope,Number(index),entry.source), id).toBe(entry.vi);
        expect(storyText('zh-TW',scope,Number(index),entry.source), id).toBe(entry.source);
        count++;
      }
    }
    expect(count).toBe(5351);
  });
  it('localizes the original ending screens and never rewrites the script', () => {
    const endings = SCRIPT.steps.flatMap((s,i) => s.t === 'ending' && s.text.trim() ? [{i,text:s.text}] : []);
    expect(endings.length).toBeGreaterThanOrEqual(5);
    for (const {i,text} of endings) {
      const translated = storyText('vi-VN','campaign:yingjiezhuan',i,text);
      expect(translated.trim()).not.toBe('');
      expect(translated).not.toMatch(/\p{Script=Han}/u);
      expect(storyText('zh-TW','campaign:yingjiezhuan',i,text)).toBe(text);
      expect(SCRIPT.steps[i]).toMatchObject({t:'ending',text});
    }
  });
});
