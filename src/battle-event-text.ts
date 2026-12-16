// Canonical event presentation extracted from main.ts, not game rules.
// Keep existing Chinese report strings and saved data; localization occurs
// at the rendering boundary. This module also permits actual engine auditing.
import { strategyName } from './data/strategies';
import { TB, bySlot, itemName, weatherName } from './rules/core';
import { PASSIVE_SKILLS } from './rules/skills';
import type { Battle, Ev } from './rules/types';

export function battleSpawnTitle(b: Battle, ev: Extract<Ev, { t: 'spawn' }>): string {
  const unit = bySlot(b, ev.slots[0]);
  return unit ? ['我軍增援', '友軍增援', '敵軍增援'][unit.slot >= 15 ? 2 : unit.mode === 7 ? 0 : 1] : '援軍';
}

export function describeBattleEvent(b: Battle, ev: Ev): string {
  const name = (slot: number) => bySlot(b, slot)?.name ?? '';
  switch (ev.t) {
    case 'round': return `—— 第 ${ev.round} 回合，${weatherName(ev.weather)} ——`;
    case 'stage': return ev.stage === 'ally' ? '友军行动。' : ev.stage === 'enemy' ? '敌军行动。' : '我军行动。';
    case 'move': return `${name(ev.slot)}移动至（${ev.path.at(-1)?.join('，')}）。`;
    case 'castbegin': return `${name(ev.slot)}施放「${strategyName(ev.id)}」。`;
    case 'talk': return `${ev.who ? ev.who + '：' : ''}${ev.text}`;
    case 'drama': return '战场剧情。';
    case 'terrain': return `（${ev.x}，${ev.y}）变为${TB.terrainNames[ev.code] ?? '新地形'}。`;
    case 'duel': return `${name(ev.a)}与${name(ev.d)}单挑。`;
    case 'hit': return `${name(ev.a)}${ev.counter ? '反击' : '攻击'}${name(ev.d)}：兵力 -${ev.dmg}${ev.morale ? `，士气 -${ev.morale}` : ''}`;
    case 'block': return `${name(ev.d)}格挡了${name(ev.a)}的${ev.counter ? '反击' : '攻击'}。`;
    case 'cast': return ev.ok
      ? `${name(ev.a)}使出「${strategyName(ev.id)}」：${name(ev.d)}兵力 -${ev.dmg}`
      : `${name(ev.a)}的「${strategyName(ev.id)}」被${name(ev.d)}识破`;
    case 'aid': return ev.ok
      ? `${name(ev.a)}使出「${strategyName(ev.id)}」：${name(ev.d)}${[ev.hp ? `兵力 +${ev.hp}` : '', ev.morale ? `士气 ${ev.morale > 0 ? '+' : ''}${ev.morale}` : ''].filter(Boolean).join('，') || '毫无变化'}`
      : `${name(ev.a)}的「${strategyName(ev.id)}」被${name(ev.d)}识破`;
    case 'exp': return name(ev.slot) + [ev.gain ? `经验 +${ev.gain}` : '', ev.levels ? `升到 ${bySlot(b, ev.slot)!.level} 级` : ''].filter(Boolean).join('，') +
      (ev.learned.length ? `，学会「${ev.learned.map(strategyName).join('、')}」` : '');
    case 'recover': return `${name(ev.slot)}休整：${[ev.hp ? `兵力 +${ev.hp}` : '', ev.morale ? `士气 +${ev.morale}` : ''].filter(Boolean).join('，')}`;
    case 'hp': return `${name(ev.slot)}兵力 ${ev.delta}`;
    case 'confuse': return ev.on ? `${name(ev.slot)}陷入混乱！` : `${name(ev.slot)}恢复了秩序。`;
    case 'retreat': return `${name(ev.slot)}撤退。`;
    case 'spawn': return `${battleSpawnTitle(b, ev)}赶到！`;
    case 'objective': return `胜利条件：${ev.text}`;
    case 'gain': return `${name(ev.slot)}${ev.text}`;
    case 'skill': return `${name(ev.slot)}触发「${PASSIVE_SKILLS[ev.skill].name}」。`;
    case 'skill-book': return `缴获技能书「${PASSIVE_SKILLS[ev.skill].name}」，获胜后入库。`;
    case 'give': return `${name(ev.a)}把「${itemName(ev.item)}」交给${name(ev.d)}。`;
    case 'drop': return `${name(ev.slot)}丢掉了「${itemName(ev.item)}」。`;
    case 'end': return ev.text;
    default: return '';
  }
}
