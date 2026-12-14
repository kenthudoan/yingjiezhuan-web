// Count real localization records, not the README's historical totals.
import { readFileSync } from 'node:fs';
const load = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const game = load('src/data/game.json'), vi = load('src/i18n/vi-story.json');
const surfaces = [];
const scan = (scope, steps) => {
  const lines = steps.flatMap((s, i) => typeof s.text === 'string' ? [{ i, source: s.text }] : []);
  const translated = lines.filter(l => vi[scope]?.[l.i]?.source === l.source);
  surfaces.push({ scope, steps: steps.length, textSteps: lines.length, localized: translated.length });
};
scan('campaign:yingjiezhuan', game.steps);
for (const [id, steps] of Object.entries(game.scenes)) scan('scene:' + id, steps);
const summary = { campaign: surfaces[0], scenes: { count: surfaces.length - 1,
  textSteps: surfaces.slice(1).reduce((n,s) => n+s.textSteps,0),
  localized: surfaces.slice(1).reduce((n,s) => n+s.localized,0) },
  roomRecords: Object.entries(vi).filter(([k])=>k.startsWith('room:')).reduce((n,[,x])=>n+Object.keys(x).length,0),
  note: 'Text steps include chapter titles; separate exact UI/chapter dictionary, room choices, prompts, artwork and auxiliary UI are not counted here.' };
console.log(JSON.stringify(summary,null,2));
