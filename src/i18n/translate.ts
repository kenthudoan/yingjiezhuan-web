import { UI } from './catalog';
import data from './vi-data.json';
import tables from '../data/tables.json';
import game from '../data/game.json';
import { formatRuntime, itemEffectText, type TextSurface } from './runtime-text';

type Entry = { source: string; vi: string };
type Group = Record<string, Entry>;
export type DataGroup = keyof typeof data;
export const dataLabel = (group: DataGroup, id: string): Entry | undefined =>
  (data[group] as Group)[id];

let index: Map<string, string> | undefined;
function buildIndex(simplify: (s: string) => string) {
  const out = new Map<string, string>();
  const add = (source: string, vi: string) => {
    for (const key of [source, simplify(source)]) {
      if (!out.has(key)) out.set(key, vi);
    }
  };
  for (const [source, vi] of Object.values(UI)) add(source, vi);
  for (const group of Object.values(data)) for (const entry of Object.values(group)) add(entry.source, entry.vi);
  // A camp title is derived from the canonical battle identity, not guessed
  // from a place name. Variants can share a source title only when the
  // localized battle names agree (checked by the native inventory test).
  const battles = game.battles as Record<string, { name: string }>;
  for (const step of game.steps) {
    if (step.t !== 'camp' || !step.battle || !step.title?.endsWith(' — 出兵準備')) continue;
    const entry = dataLabel('battle', step.battle);
    if (entry && entry.source === battles[step.battle]?.name) {
      add(step.title, entry.vi.replace(/^Trận /, '') + ' — Chuẩn bị xuất quân');
    }
  }
  // The runtime uses TB.items[id].name, while the extracted item spec may use a
  // different historical name. Resolve both by the same original numeric ID.
  for (const [id, entry] of Object.entries(data.item)) {
    const runtimeName = tables.items[Number(id)]?.name;
    if (runtimeName) add(runtimeName, entry.vi);
  }
  return out;
}

/** Transitional renderer for existing DOM/canvas literals. Exact labels only; no
 * substring replacement of prose, IDs, save files, or rules. Unknown prose stays
 * Chinese until reviewed translations are connected to stable story IDs. */
export function vietnameseText(text: string, simplify: (s: string) => string, surface: TextSurface = 'ui'): string {
  if (!/\p{Script=Han}/u.test(text)) return text;
  index ??= buildIndex(simplify);
  const raw = text.trim();
  const lookup = (s: string): string | undefined => index!.get(s) ?? index!.get(simplify(s));
  let vi = lookup(raw);
  const canonical = simplify(raw);
  // The same source word names a command in menus and a numeric stat in the HUD.
  // Keep compact combat labels consistent with equipment, without changing actions.
  if (surface === 'battle-stat' && canonical === '攻击') vi = UI.attackStat[1];
  if (surface === 'battle-stat' && canonical === '防御') vi = UI.defenseStat[1];
  if (surface === 'camp-status' && canonical === '待命') vi = 'Dự bị';
  if (surface === 'camp-action' && canonical === '待命') vi = 'Cho dự bị';
  const pair = canonical.match(/^等级\s*(\d+)\s*经验\s*(\d+)$/);
  if (!vi && pair) vi = 'Cấp ' + pair[1] + ' · KN ' + pair[2];
  const round = canonical.match(/^第\s*(\d+)\s*回合$/);
  if (!vi && round) vi = 'Lượt ' + round[1];
  const limit = canonical.match(/^限\s*(\d+)\s*回$/);
  if (!vi && limit) vi = 'Giới hạn ' + limit[1] + ' lượt';
  const ready = canonical.match(/^定位并选择下一支可行动部队，剩余\s*(\d+)\s*支$/);
  if (!vi && ready) vi = 'Chọn đội tiếp theo · Còn ' + ready[1] + ' đội có thể hành động';
  const defense = canonical.match(/^防御\s*(\d+)%$/);
  if (!vi && defense) vi = 'Phòng thủ ' + defense[1] + '%';
  const speed = canonical.match(/^移动速度\s+(.+)$/);
  if (!vi && speed) vi = 'Tốc độ: ' + (lookup(speed[1]) ?? speed[1]);
  const list = raw.match(/^([^：]+)：(.+)$/s);
  if (!vi && list && ['道具','装备','策略'].includes(simplify(list[1]))) {
    vi = (lookup(list[1]) ?? list[1]) + ': ' + list[2].split('、').map(s => lookup(s) ?? itemEffectText(simplify(s),lookup) ?? s).join(', ');
  }
  if (!vi && /[・、　]/.test(raw)) {
    const parts = raw.split(/([・、　])/);
    if (parts.filter((_, i) => i % 2 === 0).every(s => lookup(s) !== undefined)) {
      vi = parts.map((s, i) => i % 2 ? ' · ' : lookup(s)).join('');
    }
  }
  const known = (s: string): string | undefined => {
    const direct = lookup(s);
    if (direct) return direct;
    const parts = s.split(/[、・]/);
    return parts.length > 1 && parts.every(p => lookup(p)) ? parts.map(p => lookup(p)).join(', ') : undefined;
  };
  const heading = canonical.match(/^(胜利|失败|出征|敌情|情报)[：・](.+)$/s);
  if (!vi && heading) {
    const part = known(heading[2]);
    if (part) vi = (({胜利:'Thắng',失败:'Thua',出征:'Xuất quân',敌情:'Tình hình địch',情报:'Thông tin'} as Record<string,string>)[heading[1]]) + ': ' + part;
  }
  const intel = canonical.match(/^敌军\s*(\d+)\s*队(?:・主将\s*(.+?))?\s*回合上限\s*(\d+)$/);
  if (!vi && intel) vi = 'Quân địch: ' + intel[1] + ' đội' + (intel[2] ? ' · Chủ tướng ' + (lookup(intel[2]) ?? intel[2]) : '') + ' · Giới hạn ' + intel[3] + ' lượt';
  const intelHeading = canonical.match(/^敌情：敌军\s*(\d+)\s*队(?:・主将\s*(.+?))?\s*回合上限\s*(\d+)$/);
  if (!vi && intelHeading) vi = 'Quân địch: ' + intelHeading[1] + ' đội' + (intelHeading[2] ? ' · Chủ tướng ' + (lookup(intelHeading[2]) ?? intelHeading[2]) : '') + ' · Giới hạn ' + intelHeading[3] + ' lượt';
  const prep = raw.match(/^(.+) — 出兵準備$/);
  if (!vi && prep && known(prep[1])) vi = known(prep[1]) + ' — Chuẩn bị xuất quân';
  const gold = canonical.match(/^军资\s*(\d+)\s*金(?:\s*出征\s*(\d+)\/(\d+)\s*名)?$/);
  if (!vi && gold) vi = 'Quân phí ' + gold[1] + ' vàng' + (gold[2] ? ' · Xuất quân ' + gold[2] + '/' + gold[3] : '');
  const classLevel = raw.match(/^Lv(\d+)\s+(.+)$/);
  if (!vi && classLevel && lookup(classLevel[2])) vi = 'Cấp ' + classLevel[1] + ' · ' + lookup(classLevel[2]);
  const qty = raw.match(/^(.+?)(\s*×\s*\d+)$/);
  if (!vi && qty && lookup(qty[1])) vi = lookup(qty[1]) + qty[2];
  // Victory/defeat loot renders several skill-book quantities as one text
  // node, unlike single-item shop labels. Translate only fully known lists.
  if (!vi && raw.includes('、')) {
    const quantities = raw.split('、').map(part => {
      const match = part.match(/^(.+?)(\s*×\s*\d+)$/);
      const name = match && lookup(match[1]);
      return name && match ? name + match[2] : undefined;
    });
    if (quantities.every(part => part !== undefined)) vi = quantities.join(', ');
  }
  const price = canonical.match(/^(\d+)\s*金$/);
  if (!vi && price) vi = price[1] + ' vàng';
  const must = canonical.match(/^(出阵|待命)（必须）$/);
  if (!vi && must) vi = (lookup(must[1]) ?? must[1]) + ' (bắt buộc)';
  const assign = canonical.match(/^点蓝色格摆放「(.+?)」，点已摆好的部队收回。\s*(\d+)\/(\d+)$/);
  if (!vi && assign) vi = 'Chọn ô xanh để bố trí ' + (lookup(assign[1]) ?? assign[1]) + '; bấm quân đã đặt để thu lại. ' + assign[2] + '/' + assign[3];
  const done = canonical.match(/^全军配置完毕。\s*(\d+)\/(\d+)$/);
  if (!vi && done) vi = 'Đã bố trí toàn quân. ' + done[1] + '/' + done[2];
  const numName = raw.match(/^(\d+\. )(.+)$/);
  if (!vi && numName && lookup(numName[2])) vi = numName[1] + lookup(numName[2]);
  if (!vi) vi = formatRuntime(canonical,lookup,surface);
  if (!vi) return text;
  return text.slice(0, text.indexOf(raw)) + vi + text.slice(text.indexOf(raw) + raw.length);
}
