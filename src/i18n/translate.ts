import { UI } from './catalog';
import data from './vi-data.json';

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
  return out;
}

/** Transitional renderer for existing DOM/canvas literals. Exact labels only; no
 * substring replacement of prose, IDs, save files, or rules. Unknown prose stays
 * Chinese until reviewed translations are connected to stable story IDs. */
export function vietnameseText(text: string, simplify: (s: string) => string): string {
  if (!/\p{Script=Han}/u.test(text)) return text;
  index ??= buildIndex(simplify);
  const raw = text.trim();
  const lookup = (s: string): string | undefined => index!.get(s) ?? index!.get(simplify(s));
  let vi = lookup(raw);
  const canonical = simplify(raw);
  const pair = canonical.match(/^等级\s*(\d+)\s*经验\s*(\d+)$/);
  if (!vi && pair) vi = 'Cấp ' + pair[1] + ' · KN ' + pair[2];
  const round = canonical.match(/^第\s*(\d+)\s*回合$/);
  if (!vi && round) vi = 'Lượt ' + round[1];
  const limit = canonical.match(/^限\s*(\d+)\s*回$/);
  if (!vi && limit) vi = 'Giới hạn ' + limit[1] + ' lượt';
  const ready = canonical.match(/^定位并选择下一支可行动部队，剩余\s*(\d+)\s*支$/);
  if (!vi && ready) vi = 'Chọn đội tiếp theo, còn ' + ready[1] + ' đội';
  const defense = canonical.match(/^防御\s*(\d+)%$/);
  if (!vi && defense) vi = 'Phòng thủ ' + defense[1] + '%';
  const speed = canonical.match(/^移动速度\s+(.+)$/);
  if (!vi && speed) vi = 'Tốc độ: ' + (lookup(speed[1]) ?? speed[1]);
  const list = raw.match(/^([^：]+)：(.+)$/s);
  if (!vi && list && ['道具','装备','策略'].includes(simplify(list[1]))) {
    vi = (lookup(list[1]) ?? list[1]) + ': ' + list[2].split('、').map(s => lookup(s) ?? s).join(', ');
  }
  if (!vi && /[・、　]/.test(raw)) {
    const parts = raw.split(/([・、　])/);
    if (parts.filter((_, i) => i % 2 === 0).every(s => lookup(s) !== undefined)) {
      vi = parts.map((s, i) => i % 2 ? ' · ' : lookup(s)).join('');
    }
  }
  if (!vi) return text;
  return text.slice(0, text.indexOf(raw)) + vi + text.slice(text.indexOf(raw) + raw.length);
}
