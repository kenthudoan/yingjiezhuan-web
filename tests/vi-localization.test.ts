import { afterEach, describe, expect, it, vi } from 'vitest';
import { convert, currentLocale, toSimplified } from '../src/zh';
import { message, sourceText, UI } from '../src/i18n/catalog';
import { dataLabel, vietnameseText } from '../src/i18n/translate';
import data from '../src/i18n/vi-data.json';
import game from '../src/data/game.json';
import stages from '../src/data/stages.json';
import { chapterTitle } from '../src/data/march';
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
  it('enforces consistent exact-source terminology and NFC throughout the UI and data catalog', () => {
    const rows = [...Object.entries(UI).map(([key,[source,vi]])=>({key,source,vi})),
      ...Object.entries(data).flatMap(([group,entries])=>Object.entries(entries).map(([key,entry])=>({key:group+'.'+key,...entry})))];
    const sourceIndex = new Map<string,string>();
    for (const row of rows) {
      expect(row.vi,row.key).not.toMatch(/\p{Script=Han}/u);
      expect(row.vi,row.key).toBe(row.vi.normalize('NFC'));
      expect(sourceIndex.get(row.source) ?? row.vi,row.key+' / '+row.source).toBe(row.vi);
      sourceIndex.set(row.source,row.vi);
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
  it('localizes native campaign captions, room controls and chapter headings', () => {
    const labels = new Set<string>();
    const add = (text?: string) => { if (text?.trim()) labels.add(text); };
    type Op = { op: string; text?: string };
    type RoomOption = { label?: string };
    type StageInfo = { ops?: Op[]; rooms?: Record<string, { next?: RoomOption; options?: RoomOption[] }> };
    type MainStep = { t: string; text?: string; op?: Op; options?: RoomOption[] };
    for (const step of game.steps as unknown as MainStep[]) {
      if (step.t === 'action' && step.op?.op === 'caption') add(step.op.text);
      if (step.t === 'room') for (const option of step.options ?? []) add(option.label);
      if (step.t === 'title' && step.text) {
        const title = chapterTitle(step.text);
        add(title.name); add(title.sub);
      }
    }
    for (const stage of Object.values(stages) as unknown as StageInfo[]) {
      for (const op of stage.ops ?? []) if (op.op === 'caption') add(op.text);
      for (const room of Object.values(stage.rooms ?? {})) {
        add(room.next?.label);
        for (const option of room.options ?? []) add(option.label);
      }
    }
    expect(labels.size).toBeGreaterThan(170);
    for (const label of labels) expect(vietnameseText(label, toSimplified), label).not.toMatch(/\p{Script=Han}/u);
    expect(vietnameseText('與劉辟交談', toSimplified)).toBe('Nói chuyện với Lưu Tích');
    expect(vietnameseText('得到黃金２０００．', toSimplified)).toBe('Nhận được 2.000 vàng.');
  });
  it('localizes every stage actor name, not only speakers and battle units', () => {
    // renderScene consumes StageInfo.names directly for actor titles and
    // accessible names; some people never speak or appear as battle units.
    const all = new Map<string, string[]>();
    for (const [stageId, stage] of Object.entries(stages) as unknown as [string, {names?: Record<string,string>}][]) {
      for (const [who, name] of Object.entries(stage.names ?? {})) {
        if (!name.trim()) continue;
        const refs = all.get(name) ?? [];
        refs.push(stageId + ':' + who);
        all.set(name, refs);
      }
    }
    expect(Object.keys(stages)).toHaveLength(417);
    expect(all.size).toBe(173);
    const missing = [...all].flatMap(([source, refs]) => {
      const rendered = vietnameseText(source, toSimplified);
      return !rendered.trim() || /\p{Script=Han}/u.test(rendered) ? [{source, rendered, refs}] : [];
    });
    expect(missing, JSON.stringify(missing)).toEqual([]);
    for (const [source, expected] of [["李傕","Lý Thôi"],["郭汜","Quách Dĩ"],["夫人","Phu nhân"],["少女","Thiếu nữ"],["嚴雙","Nghiêm Song"],["曹豹","Tào Báo"],["董昭","Đổng Chiêu"],["張繡","Trương Tú"],["程普","Trình Phổ"],["張昭","Trương Chiêu"],["王累","Vương Lũy"],["楊任","Dương Nhậm"]]) {
      expect(vietnameseText(source,toSimplified),source).toBe(expected);
      expect(vietnameseText(toSimplified(source),toSimplified),source).toBe(expected);
    }
  });
  it('distinguishes deployment state from the battle wait command and the roster action', () => {
    expect(vietnameseText('待命',toSimplified)).toBe('Chờ lệnh');
    expect(vietnameseText('待命',toSimplified,'camp-status')).toBe('Dự bị');
    expect(vietnameseText('待命',toSimplified,'camp-action')).toBe('Cho dự bị');
    expect(vietnameseText('出陣',toSimplified,'camp-action')).toBe('Xuất trận');
    expect(vietnameseText('出阵名额已满',toSimplified)).toBe('Đội hình đã đủ quân');
  });
  it('keeps compact combat statistics, commands and help semantically distinct', () => {
    const vn = (s: string) => vietnameseText(s,toSimplified);
    expect(vn('攻击')).toBe('Tấn công');
    expect(vietnameseText('攻擊',toSimplified,'battle-stat')).toBe('Công');
    expect(vietnameseText('防禦',toSimplified,'battle-stat')).toBe('Thủ');
    expect(vn('防禦 100%')).toBe('Phòng thủ 100%');
    expect(vn('攻擊 +12%')).toBe('Công +12%');
    expect(vn('防禦 +22%')).toBe('Thủ +22%');
    expect(vn(sourceText('mp'))).toBe('Mưu lực');
    expect(vn(sourceText('hpPlace'))).toBe('Vị trí thanh binh lực');
    expect(vn(sourceText('waitActionHint'))).toBe('Kết thúc hành động của đội này trong lượt hiện tại.');
    expect(vn('定位并选择下一支可行动部队，剩余 3 支')).toBe('Chọn đội tiếp theo · Còn 3 đội có thể hành động');
    expect(vn('购买 · 100 金：豆')).toBe('Mua · 100 vàng: Đậu');
  });
  it('keeps game-language skill descriptions faithful to the original balance and tactical conditions', () => {
    const vn = (s: string) => vietnameseText(s,toSimplified);
    expect(vn(data.skill.assist.source)).toBe('Hiệp kích');
    for(const [id,numbers] of Object.entries({lifesteal:[20,8],double:[45],"counter-double":[45],assist:[40],guard:[12,1],charge:[15],recovery:[5],focus:[3],critical:[15],bodyguard:[18],insight:[25]})){
      const entry=data.skillDescription[id as keyof typeof data.skillDescription];
      for(const n of numbers)expect(entry.vi,id).toContain(String(n));
    }
    expect(vn('空闲出征位')).toBe('Ô xuất trận trống');
    expect(vn('当前选择')).toBe('Đang chọn');
    expect(vn('開始戰鬥')).toBe('Vào trận');
  });
  it('covers every native camp title and objective changed by battle events', () => {
    const vn = (s: string) => vietnameseText(s, toSimplified);
    type CampStep = { t: string; battle?: string; title?: string };
    const camps = (game.steps as unknown as CampStep[]).filter(s=>s.t==='camp');
    expect(camps).toHaveLength(69);
    const titles = new Map<string,string>();
    for (const s of camps) {
      const entry = dataLabel('battle', s.battle!)!;
      expect(entry).toBeDefined();
      const want = entry.vi.replace(/^Trận /, '')+' — Chuẩn bị xuất quân';
      expect(titles.get(s.title!) ?? want, s.battle).toBe(want);
      titles.set(s.title!,want);
      expect(vn(s.title!), s.battle).toBe(want);
    }
    const objectives: string[] = [];
    const collect = (x: unknown) => {
      if (!x || typeof x !== 'object') return;
      const node = x as Record<string,unknown>;
      if (node.op === 'objective' && typeof node.text === 'string') objectives.push(node.text);
      for (const child of Object.values(node)) collect(child);
    };
    collect(game.battles);
    expect(objectives).toHaveLength(13);
    for (const text of objectives) {
      expect(vn(text),text).not.toMatch(/\p{Script=Han}/u);
      expect(vn('胜利条件变更 · '+text),text).not.toMatch(/\p{Script=Han}/u);
      expect(vietnameseText('胜利条件：'+text,toSimplified,'report'),text).not.toMatch(/\p{Script=Han}/u);
    }
  });
  it('uses legacy persisted script value, no save/schema mutation', () => {
    for (const [stored, locale, text] of [['hans','zh-CN','刘备'],['hant','zh-TW','劉備'],['vi','vi-VN','Lưu Bị']]) {
      vi.stubGlobal('localStorage',{getItem: () => stored});
      expect(currentLocale()).toBe(locale);
      expect(convert('劉備')).toBe(text);
    }
  });
});
