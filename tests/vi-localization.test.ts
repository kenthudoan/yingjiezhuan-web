import { afterEach, describe, expect, it, vi } from 'vitest';
import { convert, currentLocale, toSimplified } from '../src/zh';
import { message, sourceText, UI } from '../src/i18n/catalog';
import { dataLabel, vietnameseText } from '../src/i18n/translate';
import data from '../src/i18n/vi-data.json';
import game from '../src/data/game.json';
import items from '../src/data/items.json';
import strategies from '../src/data/strategies.json';

afterEach(() => vi.unstubAllGlobals());
describe('Vietnamese foundation', () => {
  it('keeps semantic keys and restores original source for Chinese', () => {
    for (const key of Object.keys(UI) as (keyof typeof UI)[]) {
      expect(message(key, 'zh-TW', toSimplified)).toBe(sourceText(key));
      expect(message(key, 'vi-VN', toSimplified)).not.toBe('');
    }
  });
  it('covers all original officer, item, strategy, battle and speaker IDs', () => {
    for (const [group, original] of [['officer',game.officers], ['item',items.items],
      ['strategy',strategies.strategies], ['battle',game.battles]] as const) {
      expect(Object.keys(data[group]).sort()).toEqual(Object.keys(original).sort());
      for (const [id, obj] of Object.entries(original)) {
        const entry = dataLabel(group, id);
        expect(entry?.source).toBe(obj.name);
        expect(entry?.vi).toBeTruthy();
      }
    }
    expect(Object.keys(data.speaker).sort()).toEqual(Object.keys(game.speakers).sort());
    for (const [id, source] of Object.entries(game.speakers)) expect(dataLabel('speaker',id)?.source).toBe(source);
  });
  it('covers all 70 battle objectives and names appearing in original units', () => {
    for (const [id, battle] of Object.entries(game.battles)) {
      expect(dataLabel('objective', id)?.source).toBe(battle.goal);
      expect(dataLabel('objective', id)?.vi).toBeTruthy();
      for (const unit of [...battle.units, ...Object.values(battle.groups).flat()]) {
        expect(vietnameseText(unit.name, toSimplified), unit.name).not.toMatch(/\p{Script=Han}/u);
      }
    }
  });
  it('localizes exact labels, numbers and names without modifying source or unknown prose', () => {
    const vn = (s: string) => vietnameseText(s, toSimplified);
    expect(vn('劉備')).toBe('Lưu Bị');
    expect(vn('刘备')).toBe('Lưu Bị');
    expect(vn('汜水關之戰')).toBe('Trận Tỵ Thủy Quan');
    expect(vn('第28回合')).toBe('Lượt 28');
    expect(vn('等级 5　经验 20')).toBe('Cấp 5 · KN 20');
    expect(vn('道具：豆、米')).toBe('Vật phẩm: Đậu, Gạo');
    expect(vn('未知劇情的完整句子。')).toBe('未知劇情的完整句子。');
    expect(vn('liu_bei')).toBe('liu_bei');
  });
  it('uses legacy persisted script value, no save/schema mutation', () => {
    for (const [stored, locale, text] of [['hans','zh-CN','刘备'],['hant','zh-TW','劉備'],['vi','vi-VN','Lưu Bị']]) {
      vi.stubGlobal('localStorage',{getItem: () => stored});
      expect(currentLocale()).toBe(locale);
      expect(convert('劉備')).toBe(text);
    }
  });
});
