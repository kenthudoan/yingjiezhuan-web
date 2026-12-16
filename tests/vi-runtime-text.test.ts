import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { toSimplified } from '../src/zh';
import { vietnameseText, dataLabel } from '../src/i18n/translate';
import { PASSIVE_SKILLS, SKILL_IDS } from '../src/rules/skills';
import { ITEM_SPEC, itemEffect } from '../src/data/items';
import { itemName } from '../src/rules/core';

describe('Vietnamese dynamic presentation',()=>{
  const vi = (text:string, surface:'ui'|'report'|'forecast'='ui') => vietnameseText(text,toSimplified,surface);
  it('localizes every literal runtime confirmBox prompt, including both end-turn paths',()=>{
    const main=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
    const prompts=[...main.matchAll(/\bconfirmBox\('([^']+)'\)/g)].map(match=>match[1]);
    expect(prompts).toContain('全部队行动完毕。结束本回合吗？');
    expect(prompts).toContain('还有部队没有行动。结束本回合吗？');
    expect(prompts.length).toBeGreaterThanOrEqual(4);
    for(const source of prompts)expect(vi(source),source).not.toMatch(/\p{Script=Han}/u);
    expect(vi('全部队行动完毕。结束本回合吗？')).toBe('Toàn quân đã hành động xong. Kết thúc lượt này?');
    expect(vi('还有部队没有行动。结束本回合吗？')).toBe('Vẫn còn quân chưa hành động. Kết thúc lượt này?');
    expect(vi('全部隊行動完畢。結束本回合嗎？')).toBe('Toàn quân đã hành động xong. Kết thúc lượt này?');
  });
  it('localizes the late-campaign history table and damaged-save startup warning',()=>{
    expect(vi('出征 → 戰後')).toBe('Cấp xuất trận → Sau trận');
    expect(vi('出征 → 战后')).toBe('Cấp xuất trận → Sau trận');
    expect(vi('擊退')).toBe('Đánh lui');
    expect(vi('检测到无法解密的本地存档；可尝试导入备份。')).toBe('Không thể giải mã bản lưu cục bộ. Hãy thử nhập bản sao lưu.');
    expect(vi('保存失败：无法读取文件')).toBe('Không thể lưu tệp: Không thể đọc tệp');
    expect(vi('剧本里的人 person_999 在武将表里没有，加入这一步略过。','report')).toBe('Không tìm thấy nhân vật person_999 trong danh sách võ tướng; bỏ qua bước gia nhập.');
    expect(vi('保存失败：未收录的原始错误。')).toBe('保存失败：未收录的原始错误。');
  });
  it('covers every passive skill source name and actual balance description',()=>{
    for(const id of SKILL_IDS){
      const spec=PASSIVE_SKILLS[id];
      expect(dataLabel('skill',id)?.source).toBe(spec.name);
      expect(dataLabel('skillDescription',id)?.source).toBe(spec.description);
      expect(vi(spec.name)).not.toMatch(/\p{Script=Han}/u);
      expect(vi(spec.description)).not.toMatch(/\p{Script=Han}/u);
    }
  });
  it('localizes the actual multi-book battle-result quantity node without partial guesses',()=>{
    const ids=SKILL_IDS.slice(0,3);
    const source=ids.map((id,i)=>PASSIVE_SKILLS[id].name+' ×'+(i+1)).join('、');
    const want=ids.map((id,i)=>dataLabel('skill',id)!.vi+' ×'+(i+1)).join(', ');
    expect(vi(source)).toBe(want);
    expect(vi(PASSIVE_SKILLS[ids[0]].name+' ×1、未知物品 ×2')).toBe(PASSIVE_SKILLS[ids[0]].name+' ×1、未知物品 ×2');
  });
  it('keeps numeric effects and translates original item-effect combinations',()=>{
    for(const id of Object.keys(ITEM_SPEC)){
      const source=itemEffect(Number(id));
      expect(vi(source),source).not.toMatch(/\p{Script=Han}/u);
    }
    expect(vi('攻擊 +20%')).toBe('Công +20%');
    expect(vi('每回合兵力 +150～250')).toBe('Mỗi lượt binh lực +150–250');
  });
  it('translates every actual runtime item label, including extracted-table aliases',()=>{
    for (const id of Object.keys(ITEM_SPEC)) {
      const translated = dataLabel('item', id)?.vi;
      expect(translated,id).toBeTruthy();
      expect(vi(itemName(Number(id))),id).toBe(translated);
    }
    expect(vi('老酒')).toBe('Rượu Bạch Càn');
    expect(vi('0 條')).toBe('0 chiến thuật');
  });
  it('translates original round-loss summaries in both report and notification surfaces',()=>{
    const raw='第2回合 · 敌军造成兵力损失 125 · 危急：劉備、關羽';
    expect(vi(raw)).toBe('Lượt 2 · Tổn thất binh lực do địch: 125 · Nguy cấp: Lưu Bị, Quan Vũ');
    expect(vi(raw,'report')).toBe(vi(raw));
    expect(vi('第2回合 · 敌军造成兵力损失 0','report')).toBe('Lượt 2 · Tổn thất binh lực do địch: 0');
  });
  it('translates canonical combat reports without changing stored strings',()=>{
    const text='關羽攻击華雄：兵力 -125，士气 -8';
    expect(vi(text,'report')).toBe('Quan Vũ tấn công Hoa Hùng: binh lực −125 · sĩ khí −8');
    expect(vi('—— 第 12 回合，雨 ——','report')).toBe('— Lượt 12 · Mưa —');
    expect(vi('張飛经验 +25，升到 6 级，学会「焦熱」','report')).toBe('Trương Phi · KN +25 · Lên cấp 6 · Học «Tiêu Nhiệt»');
    expect(vi('劉備恢復了秩序。','report')).toBe('Lưu Bị đã hết hỗn loạn.');
    expect(vi('未收錄的一段劇情。','report')).toBe('未收錄的一段劇情。');
    expect(text).toBe('關羽攻击華雄：兵力 -125，士气 -8');
  });
  it('preserves calculated preview damage, morale, cost and target labels',()=>{
    expect(vi('華雄 · 基础伤害 42\n士气 −8 · 可能反击\n剩余兵力 123','forecast')).toBe('Hoa Hùng · Sát thương cơ bản 42\nSĩ khí −8 · Có thể phản kích\nBinh lực còn 123');
    expect(vi('焦熱 · 策略值 −4\n单体伤害 · 1 队，可能被识破\n華雄','forecast')).toBe('Tiêu Nhiệt · Mưu lực −4\nĐơn thể · Sát thương · 1 đội, có thể bị hóa giải\nHoa Hùng');
  });
  it('uses concise contextual combat reasons and consistent resisted-strategy language',()=>{
    expect(vi('识破')).toBe('Hóa giải');
    expect(vi('劉備的「焦熱」被華雄识破','report')).toBe('«Tiêu Nhiệt» của Lưu Bị bị Hoa Hùng hóa giải.');
    expect(vi('装备自动生效')).toBe('Trang bị tự có hiệu lực');
    expect(vi('身边无可接收部队')).toBe('Không có quân kề bên nhận được');
    expect(vi('使用，装备自动生效')).not.toBe('');
  });
  it('localizes auxiliary controls without rewriting their values',()=>{
    expect(vi('WebDAV 地址必须使用 HTTPS。')).toBe('Địa chỉ WebDAV bắt buộc dùng HTTPS.');
    expect(vi('WebDAV 请求失败（HTTP 403），请检查地址、账号和服务器权限。')).toContain('HTTP 403');
    expect(vi('同步文件：yingjiezhuan-campaign-saves.yjzsave')).toBe('Tệp đồng bộ: yingjiezhuan-campaign-saves.yjzsave');
    expect(vi('武將（12）')).toBe('Võ tướng (12)');
    expect(vi('包袱：（空）')).toBe('Hành trang: (Trống)');
    expect(vi('已研习 1/3，天赋不占名额。')).toContain('1/3');
    expect(vi('兵器')).toBe('Vũ khí');
    expect(vi('歷時 12345 金軍資，17 名武將。')).toBe('Quân phí cuối chiến dịch: 12345 vàng · 17 võ tướng.');
  });
  it('covers tactical command costs, preview targeting, event loot and battle completion reasons',()=>{
    expect(vi('焦熱　4')).toBe('Tiêu Nhiệt · 4 ML');
    expect(vi('焦熱　4，策略值不足')).toBe('Tiêu Nhiệt · 4 ML — Không đủ mưu lực');
    expect(vi('焦熱 · 策略值 −4\n可选 2 队 · 十字','forecast')).toBe('Tiêu Nhiệt · Mưu lực −4\nCó thể chọn 2 đội · Hình chữ thập');
    expect(vi('劉備得到 100 金','report')).toBe('Lưu Bị nhận được 100 vàng');
    expect(vi('劉備得到「豆」','report')).not.toMatch(/\p{Script=Han}/u);
    expect(vi('劉備道具已满，放弃了「豆」','report')).not.toMatch(/\p{Script=Han}/u);
    expect(vi('击破華雄')).toBe('Đánh bại Hoa Hùng');
    expect(vi('劉備到达目的地')).toBe('Lưu Bị đã đến đích');
    expect(vi('劉備撤退')).toBe('Lưu Bị rút lui');
    expect(vi('超过 30 回合，全军撤退')).toBe('Hết giới hạn 30 lượt, toàn quân rút lui.');
    for(const s of ['识破','恢复','回復','升级','获得','授予','舍弃','我軍增援','友軍增援','敵軍增援','援軍','缴获技能书・疾行','敌军全灭','达成胜利条件','达成失败条件','士气+10']){
      expect(vi(s),s).not.toMatch(/\p{Script=Han}/u);
    }
    expect(vi('未收錄的一段劇情。','report')).toBe('未收錄的一段劇情。');
  });
  it('translates exact camp action and equipment comparison strings reported by the owner',()=>{
    expect(vi('必須出陣者優先，已按等級編成 3 名。')).toBe('Ưu tiên tướng bắt buộc, đã chọn 3 tướng theo cấp.');
    expect(vi('已按本關限制編成 4 名，還可選 2 名。')).toBe('Đã chọn 4 tướng theo giới hạn màn; còn 2 vị trí.');
    expect(vi('沿用預覽　劉備、關羽')).toBe('Đội hình trước: Lưu Bị, Quan Vũ');
    expect(vi('同類取最高。同伴的裝備須先放回包袱。')).not.toMatch(/\p{Script=Han}/u);
    expect(vi('同類取最高。隨身已滿，請先放回一件道具。')).not.toMatch(/\p{Script=Han}/u);
    expect(vi('攻 0→12%')).toBe('Công 0→12%');
    expect(vi('防 0→22%、移 1→3、回兵力、回士氣')).toBe('Thủ 0→22% · Di chuyển 1→3 · Hồi binh lực · Hồi sĩ khí');
    expect(vi('劉備的裝備比較')).toBe('So sánh trang bị: Lưu Bị');
    expect(vi('未知內容、回兵力')).toBe('未知內容、回兵力');
  });
  it('localizes original archive, crypto and native WebDAV failures, including nested context',()=>{
    const cases=[
      ['文件不是有效的 JSON 存档。','Tệp không phải bản lưu JSON hợp lệ.'],
      ['导入失败：文件不是有效的 JSON 存档。','Không thể nhập bản lưu: Tệp không phải bản lưu JSON hợp lệ.'],
      ['导入失败：這份存檔屬於其他劇本，無法導入當前進度。','Không thể nhập bản lưu: Bản lưu thuộc kịch bản khác, không thể nhập vào tiến độ hiện tại.'],
      ['导入失败：檔3的数据格式无效。','Không thể nhập bản lưu: Ô 3: định dạng dữ liệu không hợp lệ.'],
      ['自动档的数据无效或与当前游戏进度不匹配。','Bản lưu tự động: dữ liệu không hợp lệ hoặc không khớp với tiến độ hiện tại.'],
      ['存档失败：存档无法解密或数据已损坏。','Không thể lưu game: Không thể giải mã bản lưu hoặc dữ liệu đã bị hỏng.'],
      ['存档加密初始化失败：当前浏览器不支持存档加密，请使用 HTTPS 或最新版浏览器。','Không thể khởi tạo mã hóa bản lưu: Trình duyệt không hỗ trợ mã hóa bản lưu. Hãy dùng HTTPS hoặc cập nhật trình duyệt.'],
      ['WebDAV 请求来源无效。','Nguồn yêu cầu WebDAV không hợp lệ.'],
      ['武將已在我方隊伍中。','Võ tướng đã có trong đội quân ta.']
    ];
    for(const [source,want] of cases)expect(vi(source),source).toBe(want);
    const unrecognized='导入失败：未收录的原始错误。';
    expect(vi(unrecognized)).toBe(unrecognized);
  });
  it('uses consistent Vietnamese tactical terminology and natural event grammar',()=>{
    for(const source of ['統御','统率'])expect(vi(source)).toBe('Thống ngự');
    for(const source of ['讀取存檔','读档'])expect(vi(source)).toBe('Tải bản lưu');
    expect(vi('我军行动。','report')).toBe('Đến lượt quân ta.');
    expect(vi('敌军行动。','report')).toBe('Đến lượt quân địch.');
    expect(vi('友軍增援赶到！','report')).toBe('Viện quân đồng minh đã tới!');
    expect(vi('敌军援军赶到！','report')).toBe('Viện quân địch đã tới!');
    expect(vi('部队详情')).toBe('Thông tin chi tiết');
    expect(vi('近期通知')).toBe('Thông báo gần đây');
  });
  it('keeps slot IDs, counts and save summary display separate from save schema',()=>{
    expect(vi('檔 三')).toBe('Ô 3');
    expect(vi('已存入檔六。')).toBe('Đã lưu vào ô 6.');
    expect(vi('汜水關之戰 · 第12回合')).toBe('Trận Tỵ Thủy Quan · Lượt 12');
    expect(vi('500 金 · 3 名武將　12/15 02:30')).toBe('500 vàng · 3 võ tướng · 12/15 02:30');
  });
});
