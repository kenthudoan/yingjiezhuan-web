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
        expect(entry.vi,id).toBe(entry.vi.normalize('NFC'));
        expect(entry.vi,id).toBe(entry.vi.trim());
        expect(storyText('vi-VN',scope,Number(index),entry.source), id).toBe(entry.vi);
        expect(storyText('zh-TW',scope,Number(index),entry.source), id).toBe(entry.source);
        count++;
      }
    }
    expect(count).toBe(5351);
  });
  it('keeps edited prologue references and in-world narration intact', () => {
    const scope='campaign:yingjiezhuan';
    for(const [id,phrase] of [[5,'cuối thời Đông Hán'],[59,'tề tựu tại Trần Lưu'],[89,'Quan Vũ, tự Vân Trường'],[90,'kết nghĩa huynh đệ'],[180,'quân nhu'],[2498,'Đổng Thừa']] as const){
      const step=SCRIPT.steps[id];
      if(!('text' in step))throw Error('Missing native text '+id);
      const translated=storyText('vi-VN',scope,id,step.text);
      expect(translated,String(id)).toContain(phrase);
      expect(translated,String(id)).not.toContain('theo lời dẫn của game');
      expect(storyText('zh-TW',scope,id,step.text)).toBe(step.text);
    }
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
