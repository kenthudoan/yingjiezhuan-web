import * as Phaser from 'phaser';
import './style.css';
import './campaign-ui.css';
import './backup.css';
import './battle-ui.css';
import './i18n/vi-layout.css';
import './pwa';
import { playSfx, preloadSfx, sfxDiagnostics, sfxEnabled, sfxLog, toggleSfx, unlockSfx } from './audio';
import { sfxOf } from './sfx-map';
import { DEMO, DEMO_ACTOR, DEMO_LEVELS, drawDemoActor } from './data/demo';
import { SCRIPT, TITLE, battleGuide, defaultDeploy, faceOf, hasLevel, itemId, level, nameOf, officers, restoreBattleControl, scene as gameScene } from './data/game';
import { ITEM_SPEC, PROMOTE, classUse, isEquipment, itemEffect, priceOf, specOf } from './data/items';
import { chapterTitle, marchChapter, marchMap } from './data/march';
import { campaignProgress, compareEquipment, officerHistory, recallDeploy, recordVictory, restoreCampaignRecords } from './campaign-record';
import { AutoSaveBackups } from './auto-save-backups';
import { readReport, reportBatch, unitWarnings, type ReportLine } from './battle-report';
import { describeBattleEvent, battleSpawnTitle } from './battle-event-text';
import { attackForecast, castReason, strategyForecast } from './battle-forecast';
import { strategyName, strategySpec } from './data/strategies';
import { DUEL_BGM, TITLE_BGM, battleBgm, isFighting, resultBgm } from './music';
import { tally } from './result';
import { StageScript, ensureStages, isSceneMap, mapPoint, fieldPoint, moveDirection, mapSrc, stageOf, registerStoryStage, actorFrame, type StageOp, type Crowd, type StageSnapshot } from './stage';
import { TRAINER_PASSWORD, clampExp, clampGold, clampLevel, editTrainerSkill, equipBest, giveItem, maxStats, recruitOfficer, setTrainerSkillBook, syncUnit, trainerSkillLearner } from './trainer';
import { TB, atk, attackTargets, bySlot, def, friendly, itemName, knownStrategies, maxHp, maxMp, moveBudget, rangeCells, terrainAt, terrainDef, unitAt, weatherName } from './rules/core';
import { canStop, reachField } from './rules/move';
import { MAX_BOOK_STACK, MAX_LEARNED_SKILLS, PASSIVE_SKILLS, SKILL_IDS, activeSkills, blockChance, canLearnSkill, defaultSkillsFor, isSkillId, playerSkillEligible, type SkillId } from './rules/skills';
import { addSkillBookLoot, readLearnedSkills, readSkillBooks, totalBooks } from './skill-books';
import { showSkillBooks } from './skill-books-ui';
import { aiStep, autoPhase, canCommand, castTargets, doAttack, doCast, doCastAll, doDrop, doGive, doItem, doItemAll, doMove, doWait, endPhase, giveTargets, harvest, itemTargets, levelById, levelOf, newBattle, registerLevel, undoMove } from './rules/turn';
import type { Battle, CombatMode, Ev, Flag, Unit } from './rules/types';
import { BattleScene, CELL, RES, VIEW_H, VIEW_W, sideOf } from './scene';
import {
  BATTLE_UNIT_SCALE_KEY, battleUnitSize, DEFAULT_BATTLE_UNIT_SIZE,
  BATTLE_ATTACK_RATE_KEY, battleAttackRate, DEFAULT_BATTLE_ATTACK_RATE,
  BATTLE_HP_PLACEMENT_KEY, battleHpPlacement, DEFAULT_BATTLE_HP_PLACEMENT,
} from './battle-display';
import { checkScript, currentStep, nextStep, restoreStoryPosition, startStory, testFlag, type Shown, type Story, type StoryApi, type Step } from './story';
import { bindStoryText, convert, currentLocale, currentScript, initScript, refreshScript, scriptLabel, setScript, toggleScript } from './zh';
import { sourceText } from './i18n/catalog';
import { storyRef, type StoryTextRef } from './i18n/story-localization';
type DisplayText = string | StoryTextRef;
const localizedStory = storyRef;
const displaySource = (text: DisplayText): string => typeof text === 'string' ? text : text.source;
const bindDisplayText = (el: Element, text: DisplayText) => { if (typeof text !== 'string') bindStoryText(el, text); };
import { compileStory } from './story-source';
import { makeSaveArchive, parseSaveArchive } from './save-archive';
import { decryptSaveText, encryptSaveText, EncryptedSaveStorage, isEncryptedSaveText } from './save-crypto';
import { isSupportOpen, openSupport } from './support';
import { forgetWebDavCredential, requestWebDav, webDavArchiveUrl, webDavCredentialState } from './webdav';

declare global {
  interface Window { AndroidOrientation?: { setOrientation(orientation: 'landscape' | 'portrait'): void } }
}

const SAVE_KEY = 'yjz.save.v3'; // 流程进度 + 战斗状态
const CAMERA_FOLLOW_KEY = 'yjz.camera-follow';
const readCameraFollow = () => localStorage.getItem(CAMERA_FOLLOW_KEY) !== '0';
let cameraFollow = readCameraFollow();
/** 演出时长倍率：越小走得越快，0 = 省去演出。系统菜单里循环切换并记住选择。 */
const ANIM_SPEED_KEY = 'yjz.anim-speed';
const ANIM_SPEEDS = [
  { v: 0, label: '瞬时' },
  { v: 0.5, label: '很快' },
  { v: 1, label: '标准' },
  { v: 1.6, label: '慢' },
  { v: 2.5, label: '很慢' },
] as const;
// 一个模式决定反击规则、地图棋子、交锋形式和血条；不能再让两个开关互相矛盾。
const COMBAT_MODE_KEY = 'yjz.combat-mode';
const readCombatMode = (): CombatMode => {
  try {
    const explicit = localStorage.getItem(COMBAT_MODE_KEY);
    if (explicit === 'normal' || explicit === 'special') return explicit;
    return localStorage.getItem('yjz.battle-mode') === 'grid' ? 'special' : 'normal';
  } catch { return 'normal'; }
};
let combatMode = readCombatMode();
let preferredBattleUnitSize = DEFAULT_BATTLE_UNIT_SIZE;
let preferredBattleAttackRate = DEFAULT_BATTLE_ATTACK_RATE;
let preferredBattleHpPlacement = DEFAULT_BATTLE_HP_PLACEMENT;
try {
  preferredBattleUnitSize = battleUnitSize(localStorage.getItem(BATTLE_UNIT_SCALE_KEY));
  preferredBattleAttackRate = battleAttackRate(localStorage.getItem(BATTLE_ATTACK_RATE_KEY));
  preferredBattleHpPlacement = battleHpPlacement(localStorage.getItem(BATTLE_HP_PLACEMENT_KEY));
} catch { /* 无法读存储时用默认值 */ }
const readAnimSpeed = () => {
  const raw = localStorage.getItem(ANIM_SPEED_KEY);
  if (raw === null) return 2; // 没设过就是标准；Number(null) 是 0，别落到「瞬时」档
  const saved = Number(raw);
  const i = ANIM_SPEEDS.findIndex((s) => s.v === saved);
  return i < 0 ? 2 : i;
};
let animSpeedIndex = readAnimSpeed();
/** 仅开发模式：?demo 换成不带任何图的演示流程，用来验证框架本身。 */
const requestedStory = import.meta.env.DEV ? new URLSearchParams(location.search).get('story') : null;
const storyModules = import.meta.glob('/stories/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const importedStories = new Map<string, ReturnType<typeof compileStory>>();
const storyImportErrors = new Map<string, string>();
for (const [path, data] of Object.entries(storyModules)) {
  const name = path.replace(/^.*\//, '').replace(/\.json$/, '');
  try {
    const compiled = compileStory(data);
    if (importedStories.has(compiled.script.id)) {
      console.warn(`剧情文件 ${path} 与已载入的剧本同 ID（${compiled.script.id}），本份忽略`);
      continue;
    }
    Object.entries(compiled.stages).forEach(([id, stage]) => registerStoryStage(id, stage));
    importedStories.set(compiled.script.id, compiled);
  } catch (error) {
    // 一份数据写错不该拖垮原战役：记下原因，按 ID 点名时才报出来。
    const message = `剧情文件 ${path} 导入失败：${error instanceof Error ? error.message : String(error)}`;
    storyImportErrors.set(name, message);
    console.warn(message);
  }
}
const selectedStory = requestedStory ? importedStories.get(requestedStory) : undefined;
if (requestedStory && !selectedStory) throw new Error(storyImportErrors.get(requestedStory) ?? `找不到独立剧情：${requestedStory}`);
const demo = import.meta.env.DEV && !selectedStory && new URLSearchParams(location.search).has('demo');
if (demo) DEMO_LEVELS.forEach(registerLevel);
export const CAMPAIGN = checkScript(selectedStory?.script ?? (demo ? DEMO : SCRIPT), selectedStory ? () => false : demo ? (id) => !!levelById(id) : hasLevel);
const lvOf = (id: string) => (demo ? levelById(id) : level(id));

const SIDE = [['player', '我军'], ['ally', '友军'], ['enemy', '敌军']] as const;
/** 原版开局就在队里的三人。其余武将按剧本里的「加入」逐步入队。 */
const START_PARTY = ['liu_bei', 'guan_yu', 'zhang_fei'];
const params = new URLSearchParams(location.search);

const $ = (id: string) => document.getElementById(id)!;
const moreDialog = $('more') as HTMLDialogElement;
const modePicker = $('mode-picker') as HTMLDialogElement;
const skillBooksDialog = $('skill-books') as HTMLDialogElement;
const unitSkillDialog = $('unit-skill') as HTMLDialogElement;
const unitDetailDialog = $('unit-details') as HTMLDialogElement;
const reportDialog = $('battle-report') as HTMLDialogElement;
$('stage').addEventListener('dragstart', (e) => e.preventDefault());
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 头像路径；杂兵没有武将头像（face 是 clsN），用一张通用像。 */
const faceStyle = (face?: string) => `background-image:url(/assets/${!face || face.startsWith('cls') ? 'portraits/_unknown' : face}.png)`;

let b: Battle;
let report: ReportLine[] = [];
let moveReportStart: number | null = null;
const battleKills = (slot: number) => report.filter(line => line.kill === slot).length;
let story: Story = startStory(CAMPAIGN);
let scene: BattleScene;
/** idle 待选；unit 已选中部队；menu 指令菜单；target 选目标；busy 播放中；over 已结束 */
let mode: 'idle' | 'unit' | 'menu' | 'target' | 'busy' | 'over' = 'busy';
let sel: Unit | null = null;
let shown: Unit | null = null;
/** Explicit map clicks pin this inspector until another click, cancel or an order. */
let inspected: Unit | null = null;
interface TargetChoice {
  targets: Unit[];
  run: (t: Unit) => Ev[];
  back: () => void;
  preview: (t?: Unit) => void;
  confirm: boolean;
  confirmedTarget?: Unit;
}
let pick: TargetChoice | null = null;
let answer: ((i: number) => void) | null = null; // 对话框等待中的回调
let onEsc = 0; // 按 Esc 时回答的选项序号；-1 = 必须自己选
let autoTalk = false; // 仅开发模式的 ?fast：对话不等点击
let aside = false; // 正在点人问话：此时的点击只翻那一句

/** 武将首次入队时带上原版初始装备；已有存档中的道具不重置。 */
const blank = (id: string) => ({
  level: officers[id]?.level ?? 1, exp: 0, items: [...(officers[id]?.items ?? [])],
  lead: officers[id]?.lead ?? 0, str: officers[id]?.str ?? 0, int: officers[id]?.int ?? 0,
});

/** 剧情要改队伍时的落地：加入、离队、升级、得道具、转职。 */
const API: StoryApi = {
  join(st, id) {
    if (!officers[id]) return log(`剧本里的人 ${id} 在武将表里没有，加入这一步略过。`);
    if (!st.party.includes(id)) st.party.push(id);
    st.roster[id] ??= blank(id);
    log(`${nameOf(id)} 加入。`);
  },
  away(st, id) {
    st.party = st.party.filter((x) => x !== id);
    st.deploy = st.deploy.filter((x) => x !== id);
    log(`${nameOf(id)} 离队。`);
  },
  level(st, id, n) {
    const r = (st.roster[id] ??= blank(id));
    r.level = Math.max(1, r.level + n);
    log(`${nameOf(id)} 升到 ${r.level} 级。`);
  },
  item(st, id) {
    const n = itemId(id);
    if (n !== undefined) st.bag.push(n);
  },
  cls(st, id, cls) {
    (st.roster[id] ??= blank(id)).cls = cls;
  },
};

// ---------------------------------------------------------------- 音乐 / 音效 ----
const audio = new Audio();
audio.loop = true;
const BGM_VOLUME = 0.55;
let bgmKey = '';
/** 想放的曲子（即使浏览器暂时不让放也记着，第一次点击后补播）。 */
let bgmWanted = '';
/** 调试 / 自动化用：真正换过的曲目（按顺序）。 */
const bgmLog: string[] = [];
/** 淡入淡出的令牌：换曲时旧的淡出过程不会把新曲的音量再拉回去。 */
let fadeToken = 0;
const fadeTo = (to: number, ms = 220) => {
  const token = ++fadeToken;
  const from = audio.volume;
  const t0 = performance.now();
  return new Promise<void>((done) => {
    const step = () => {
      if (token !== fadeToken) return done();
      const k = ms > 0 ? Math.min(1, (performance.now() - t0) / ms) : 1;
      audio.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
};
/** 换曲：先淡出旧的 160ms，再换源从 0 淡入；同一首不重来。 */
function playBgm(key: string, force = false) {
  if (!key) return;
  bgmWanted = key;
  if (!force && key === bgmKey) return;
  bgmKey = key;
  bgmLog.push(key);
  if (bgmLog.length > 300) bgmLog.shift();
  const start = () => {
    if (key !== bgmKey) return; // 淡出期间又换了曲，这一首就不放了
    audio.src = `/assets/bgm/${key}.mp3`;
    audio.volume = 0;
    void audio.play().then(() => fadeTo(BGM_VOLUME)).catch(() => { /* 等第一次点击 */ });
  };
  if (!audio.paused && audio.volume > 0.01) void fadeTo(0, 160).then(start);
  else start();
}
/** 战斗里按阶段对齐曲子；不在战斗里就什么也不做。 */
function syncBattleMusic() {
  if (b && isFighting(b.stage)) playBgm(battleBgm(levelOf(b), b.stage));
}

preloadSfx();
// 第一次手势解锁出声；UI 按钮统一在捕获阶段给一声确认，指令菜单用更轻的光标音
document.addEventListener('pointerdown', (e) => {
  unlockSfx();
  if (bgmWanted && audio.paused) playBgm(bgmWanted, true); // 自动播放被拦下的曲子在这里补上
  const btn = (e.target as HTMLElement).closest('button');
  if (btn && !(btn as HTMLButtonElement).disabled) playSfx(btn.closest('#menu') ? 'cursor' : 'confirm', 0.75);
}, true);
document.addEventListener('keydown', () => unlockSfx(), { once: true });

// ---------------------------------------------------------------- 画面各栏 ----
const nextUnitButton = $('turn-next') as HTMLButtonElement;
const canCycleUnits = () => b.stage === 'player' && !b.undo && (mode === 'idle' || mode === 'unit');
function renderTurn() {
  const [cls, label] = b.stage === 'ally' ? SIDE[1] : b.stage === 'enemy' ? SIDE[2] : SIDE[0];
  $('turn-status').innerHTML =
    `<b>第${b.round}回合</b><span>限${levelOf(b).turnLimit}回</span>` +
    `<span class="phase-${cls}">${label}行动</span><span>${weatherName(b.weather)}</span>`;
  // 临时移动只锁住下令对象，确认行动前仍计入本回合的待命总数。
  const turn = b.undo ? { ...b, undo: null } : b;
  const count = turn.units.filter((u) => canCommand(turn, u)).length;
  nextUnitButton.hidden = b.stage !== 'player';
  nextUnitButton.disabled = !count || !canCycleUnits();
  $('turn-count').textContent = String(count);
  $('turn-next-label').textContent = count ? `定位并选择下一支可行动部队，剩余 ${count} 支` : '当前没有可行动部队';
  for (const el of $('sys').querySelectorAll('button')) if (!el.dataset.sfx) el.disabled = mode !== 'idle';
  syncBattleMusic(); // 回合 / 阶段事件都会走到这里，曲子跟着阶段换
}

/** 特殊模式只去掉兵力条，数值、士气条和策略条仍按原样显示。 */
const hpBar = (hp: number, max: number) => combatMode === 'special'
  ? ''
  : `<span class="bar hp"><i style="width:${Math.round((100 * hp) / max)}%"></i></span>`;

function passiveDetails(current: CombatMode, unit: Parameters<typeof activeSkills>[1]) {
  if (current !== 'special') return '';
  const innate = defaultSkillsFor(unit), learned = readLearnedSkills(unit.learnedSkills);
  const known = [...new Set([...innate, ...learned])];
  const live = activeSkills(current, unit);
  return known.length ? `<details class="unit-skills"><summary>被动技能：${known.map((id) => esc(PASSIVE_SKILLS[id].name)).join('、')}</summary><ul>` +
    known.map((id) => {
      const spec = PASSIVE_SKILLS[id];
      return `<li><b>${esc(spec.name)}</b><span>${innate.includes(id) ? '天赋' : '研习'}${spec.playerOnly ? ' · 我军限定' : ''}${live.includes(id) ? '' : ' · 当前不可发动'} · ${esc(spec.description)}</span></li>`;
    }).join('') + '</ul></details>' : '';
}
function battleSkillInfo(unit: Unit) {
  const innate = defaultSkillsFor(unit);
  const known = [...new Set([...innate, ...readLearnedSkills(unit.learnedSkills)])];
  return { innate, known, active: activeSkills(b.combatMode, unit) };
}

function battleSkillButtons(u: Unit) {
  if (b.combatMode !== 'special') return '';
  const { innate, known } = battleSkillInfo(u);
  const rule = u.confused ? '混乱中不能格挡' : '由统率决定，必中可绕过格挡';
  const head = `<h3><span>被动技能</span><span class="unit-block" title="${rule}">格挡 ${blockChance(u.lead, u.confused)}%</span></h3>`;
  if (!known.length) return `<div class="unit-skill-actions no-passives">${head}<p class="unit-skill-empty">这支部队没有被动技能</p></div>`;
  return `<div class="unit-skill-actions">${head}<div class="unit-skill-items">` +
    known.map((id) => {
      const label = innate.includes(id) ? '天赋' : '已学';
      return `<button type="button" class="btn unit-skill-button" data-unit-skill="${id}" aria-haspopup="dialog" aria-controls="unit-skill">` +
        `<b>${esc(PASSIVE_SKILLS[id].name)}</b><small class="${innate.includes(id) ? 'innate' : 'learned'}">${label}</small><i aria-hidden="true">›</i></button>`;
    }).join('') + '</div></div>';
}

let unitSkillSource: { slot: number; id: SkillId; details: boolean } | undefined;
function openUnitSkill(event: MouseEvent) {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-unit-skill]');
  const id = button?.dataset.unitSkill;
  if (!button || !isSkillId(id) || !shown || b.combatMode !== 'special' || !$('screen').hidden ||
      mode === 'busy' || mode === 'over' || answer || unitSkillDialog.open || trainerOpen || gateOpen) return;
  const { innate, known, active } = battleSkillInfo(shown);
  if (!known.includes(id)) return;
  const spec = PASSIVE_SKILLS[id];
  unitSkillSource = { slot: shown.slot, id, details: unitDetailDialog.open };
  $('unit-skill-owner').textContent = `${shown.name} · ${SIDE[sideOf(shown)][1]}`;
  $('unit-skill-name').textContent = spec.name;
  $('unit-skill-description').textContent = spec.description;
  $('unit-skill-labels').innerHTML = `<span class="skill-tag">${innate.includes(id) ? '天赋' : '已学'}</span>` +
    (spec.playerOnly ? '<span class="skill-tag skill-scope">我军限定</span>' : '') +
    (active.includes(id) ? '<span class="skill-tag">被动</span>' : '<span class="skill-tag skill-inactive">当前不可发动</span>');
  unitSkillDialog.showModal();
}
$('unit').addEventListener('click', openUnitSkill);
unitDetailDialog.addEventListener('click', openUnitSkill);
unitSkillDialog.addEventListener('click', (event) => {
  if (event.target !== unitSkillDialog) return;
  const { left, right, top, bottom } = unitSkillDialog.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) unitSkillDialog.close();
});
unitSkillDialog.addEventListener('close', () => {
  const origin = unitSkillSource;
  unitSkillSource = undefined;
  if ($('screen').hidden && origin && shown?.slot === origin.slot) {
    const host = origin.details && unitDetailDialog.open ? unitDetailDialog : $('unit');
    (host.querySelector<HTMLElement>(`[data-unit-skill="${origin.id}"]`) ?? host).focus({ preventScroll: true });
  }
});

/** The original note grammar remains shared by the native inspector and the
 * Vietnamese detail dialog. This is a view of the current Unit, not a copy
 * of inventory state or a new gameplay system. */
function unitNotes(u: Unit): string[] {
  return [
    u.acted && u.mode === 7 ? '本回合已行动' : '',
    u.items.length ? `道具：${u.items.map(itemName).join('、')}` : '',
    u.items.filter(isEquipment).length ? `装备：${u.items.filter(isEquipment).map(itemEffect).join('、')}` : '',
    knownStrategies(u).length ? `策略：${knownStrategies(u).map(strategyName).join('、')}` : '',
  ].filter(Boolean);
}
$('unit').addEventListener('click', event => {
  if (!(event.target as Element).closest('[data-unit-details]') || currentLocale() !== 'vi-VN' ||
      !shown || !$('screen').hidden || mode === 'busy' || mode === 'over' || answer ||
      unitDetailDialog.open || unitSkillDialog.open || trainerOpen || gateOpen) return;
  const u = shown;
  $('unit-details-owner').textContent = u.name;
  const notes = unitNotes(u);
  const skills = battleSkillButtons(u);
  $('unit-details-content').innerHTML = notes.map(n => `<p class="note">${esc(n)}</p>`).join('') + skills ||
    '<p class="note">暂无附加情报。</p>';
  unitDetailDialog.showModal();
  $('unit-details-content').scrollTop = 0;
});
unitDetailDialog.addEventListener('close', () => {
  if ($('screen').hidden) $('unit').querySelector<HTMLElement>('[data-unit-details]')?.focus({ preventScroll: true });
});
function renderUnit(u: Unit | null = shown) {
  const resetScroll = shown !== u;
  shown = u;
  if (!u) return void ($('unit').innerHTML = '<p class="empty">把光标移到部队上查看状态。</p>');
  const [cls, label] = SIDE[sideOf(u)];
  const max = maxHp(u.cls, u.level);
  const mpMax = maxMp(u);
  const bar = (kind: string, v: number, m: number) => `<span class="bar ${kind}"><i style="width:${m ? Math.round((100 * v) / m) : 0}%"></i></span>`;
  const notes = unitNotes(u);
  const skills = battleSkillButtons(u);
  const warnings = unitWarnings(levelOf(b), u);
  $('unit').innerHTML =
    `<div class="head" data-unit-slot="${u.slot}"><div class="face" style="${faceStyle(u.face)}"></div><div class="unit-identity">` +
    `<div class="unit-name-row"><h2 class="side-${cls}">${esc(u.name)}</h2><button type="button" class="btn vi-aux-action unit-detail-open" data-unit-details aria-haspopup="dialog" aria-controls="unit-details" title="部队详情">详情</button></div><div class="unit-affiliation">${label}　${TB.classNames[u.cls]}</div><div class="unit-level">等级 ${u.level}　经验 ${u.exp}</div></div></div>` +
    (warnings.length ? `<div class="unit-warnings">${warnings.join(' · ')}</div>` : '') + skills +
    `<dl class="unit-meters"><dt>兵力</dt><dd data-meter="hp">${hpBar(u.hp, max)}<span class="unit-meter-value">${u.hp}/${max}</span></dd>` +
    `<dt>士气</dt><dd data-meter="morale">${bar('', u.morale, 100)}<span class="unit-meter-value">${u.morale}</span></dd>` +
    `<dt>策略值</dt><dd data-meter="mp">${bar('mp', u.mp, mpMax)}<span class="unit-meter-value">${u.mp}/${mpMax}</span></dd></dl>` +
    `<div class="stats"><div><span>攻击</span>${atk(u)}</div><div><span>防御</span>${def(u)}</div><div><span>移动</span>${moveBudget(u, b)}</div>` +
    `<div><span>武力</span>${u.str}</div><div><span>智力</span>${u.int}</div><div><span>统御</span>${u.lead}</div></div>` +
    notes.map((n) => `<p class="note">${esc(n)}</p>`).join('');
  if (resetScroll) $('unit').scrollTop = 0;
}

let shownTerrain: number | undefined;
function renderTile(x: number, y: number) {
  const t = terrainAt(b, x, y);
  if (t === shownTerrain) return;
  shownTerrain = t;
  const d = terrainDef(t);
  $('terrain-info').innerHTML = `<div>${TB.terrainNames[t] ?? ''}</div><span>${d === 255 ? '不能进入' : `防御 ${d}%`}</span>`;
}

// Keep the last five original notifications, including non-report hints.
const logSource = new WeakMap<Element, string>();
let logPreviewFrame = 0;
function queueLogPreview() {
  if (logPreviewFrame) return;
  logPreviewFrame = requestAnimationFrame(() => {
    logPreviewFrame = 0;
    const log = $('log');
    const rows = [...log.querySelectorAll<HTMLElement>('p')];
    for (const row of rows) row.removeAttribute('data-preview-hidden');
    log.removeAttribute('data-recent-overflow');
    if (currentLocale() !== 'vi-VN' || document.body.classList.contains('touch') ||
        document.body.classList.contains('portrait-battle') || !log.clientHeight) return;
    const style = getComputedStyle(log);
    const height = log.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const scale = parseFloat(getComputedStyle($('stage')).getPropertyValue('--stage-scale')) || 1;
    const heights = rows.map(row => row.getBoundingClientRect().height / scale);
    if (heights.reduce((sum,h)=>sum+h,0) <= height - 1) return;
    // Reserve the complete notification hint; never expose a partial row.
    let remaining = height - 20;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (heights[i] > remaining) remaining = -1;
      if (remaining < 0) rows[i].setAttribute('data-preview-hidden','');
      else remaining -= heights[i];
    }
    log.setAttribute('data-recent-overflow','');
    log.scrollTop = 0;
  });
}
document.addEventListener('yjz:locale-changed', queueLogPreview);
void document.fonts.ready.then(queueLogPreview);
function log(text: string, important = false) {
  const p = document.createElement('p');
  if (important) p.className = 'important';
  p.textContent = text;
  logSource.set(p, text);
  const list = $('log');
  const follow = list.scrollHeight - list.clientHeight - list.scrollTop < 8;
  list.append(p);
  while (list.children.length > 5) list.firstChild!.remove();
  if (currentLocale() === 'vi-VN' && follow && document.body.classList.contains('touch')) requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
  queueLogPreview();
}

/** 战场中央的一条短横幅：敌军增援 / 伏兵出现这类一瞬间的提示。 */
const banners: string[] = [];
async function banner(text: string) {
  banners.push(text);
  if (banners.length > 20) banners.shift();
  const el = $('banner');
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('on');
  void el.offsetWidth; // 重启动画
  el.classList.add('on');
  playSfx('phase', 0.9);
  if (scene.speed) await new Promise<void>((done) => setTimeout(done, 900 * scene.speed));
  el.classList.remove('on');
  el.hidden = true;
}

const describe = (ev: Ev): string => describeBattleEvent(b, ev);

/** 依次播放一批规则事件；对话要等玩家点击。 */
async function present(evs: Ev[]) {
  report.push(...reportBatch(b, evs, describe));
  for (const ev of evs) {
    const fx = sfxOf(ev, b);
    // 行走、攻击和单挑由画面在每一步 / 命中时触发，避免音效提前响完。
    if (fx && ev.t !== 'move' && ev.t !== 'hit' && ev.t !== 'duel') playSfx(fx, ev.t === 'recover' ? 0.5 : 1);
    const text = describe(ev);
    if (text && moveReportStart === null && !['move', 'castbegin', 'talk', 'drama'].includes(ev.t)) log(text, ['skill', 'block', 'skill-book', 'objective'].includes(ev.t));
    if (ev.t === 'objective') showSaveNotice(`胜利条件变更 · ${ev.text}`);
    if (ev.t === 'round' || ev.t === 'stage') {
      if (ev.t === 'stage' && ev.stage === 'player') turnCursor = null;
      renderTurn();
    }
    if (ev.t === 'drama') await playScene(ev.scene);
    else if (ev.t === 'talk') await talk(ev.who, ev.text);
    else if (ev.t === 'spawn') {
      if (b.combatMode === 'special') await Promise.all([scene.play(ev), banner(battleSpawnTitle(b, ev))]);
      else await banner(battleSpawnTitle(b, ev));
    }
    else if (ev.t === 'skill-book') await banner(`缴获技能书・${PASSIVE_SKILLS[ev.skill].name}`);
    else if (ev.t === 'hit' && scene.speed && b.combatMode === 'normal') await clash(ev);
    else await scene.play(ev);
  }
  scene.sync();
  renderTurn();
  renderUnit(shown);
}

/** 特写对阵条：双方头像、名字和兵力；命中时同步数值，正常模式也更新兵力条。 */
async function clash(ev: Extract<Ev, { t: 'hit' }>) {
  const [a, d] = [bySlot(b, ev.a)!, bySlot(b, ev.d)!];
  const before = scene.hpOf(d.slot);
  const side = (u: Unit, hp: number, cls: string) => {
    const max = maxHp(u.cls, u.level);
    return `<div class="${cls}"><div class="face" style="${faceStyle(u.face)}"></div><div class="who">` +
      `<b class="side-${SIDE[sideOf(u)][0]}">${esc(u.name)}</b>${hpBar(hp, max)}` +
      `<span class="n">${hp}</span></div></div>`;
  };
  const el = $('clash');
  el.innerHTML = side(a, scene.hpOf(a.slot), 'l') + `<em>${ev.counter ? '反击' : '攻击'}</em>` + side(d, before, 'r');
  el.hidden = false;
  const art = scene.manifest.levels?.[b.level]?.static;
  const idx = (u: Unit) => b.units.findIndex((v) => v.slot === u.slot);
  const duel = $('duel');
  if (art) {
    duel.innerHTML = `<img class="scene" src="/assets/${art}/scene.png" alt="">` +
      `<img class="fighter l" src="/assets/${art}/unit-${idx(a)}.png" alt="">` +
      `<img class="fighter r" src="/assets/${art}/unit-${idx(d)}.png" alt="">`;
  }
  duel.hidden = !art || scene.hasCutin(a, d);
  const hide = () => { duel.hidden = true; el.hidden = true; };
  try {
    await scene.play(ev, () => {
      const after = before - ev.dmg;
      const bar = el.querySelector<HTMLElement>('.r .bar.hp i');
      if (bar) bar.style.width = `${Math.round((100 * after) / maxHp(d.cls, d.level))}%`;
      el.querySelector('.r .n')!.textContent = String(after);
    }, hide);
  } finally { hide(); }
}

// ---------------------------------------------------------------- 对话与询问 ----
/** 对话框。who 为空是旁白；给了 options 就得点其中一项，返回它的序号，没给就点任意处继续。 */
function syncTalkLocale() {
  const el = $('talk');
  if (el.hidden) return;
  const vi = currentLocale() === 'vi-VN';
  const next = el.querySelector('.talk-next');
  const copy = el.querySelector<HTMLElement>('.talk-copy');
  if (vi) {
    el.tabIndex = 0;
    if (copy) copy.tabIndex = 0;
    el.setAttribute('aria-label','對話');
    if (!el.querySelector('.ask') && !next) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn vi-aux-action talk-next';
      button.dataset.i = '0';
      button.textContent = '繼續';
      el.lastElementChild?.append(button);
    }
  } else {
    next?.remove();
    copy?.removeAttribute('tabindex');
    el.removeAttribute('tabindex');
    el.removeAttribute('aria-label');
  }
}
document.addEventListener('yjz:locale-changed', syncTalkLocale);
function talk(who: string, text: DisplayText, options: DisplayText[] = [], face = '', esc_ = options.length ? -1 : 0): Promise<number> {
  closeTouchSystem();
  const el = $('talk');
  el.innerHTML = (who ? `<div class="face" style="${faceStyle(face)}"></div>` : '') + `<div class="talk-body">${who ? `<h3>${esc(who)}</h3>` : ''}<p class="talk-copy">${esc(displaySource(text))}</p>` +
    (options.length ? `<div class="ask">${options.map((o, i) => `<button class="btn" data-i="${i}">${esc(displaySource(o))}</button>`).join('')}</div>` : '') + '</div>';
  bindDisplayText(el.querySelector('p')!, text);
  el.querySelectorAll('.ask button').forEach((button, i) => bindDisplayText(button, options[i]));
  el.hidden = false;
  el.scrollTop = 0;
  onEsc = esc_;
  syncTalkLocale();
  if (currentLocale() === 'vi-VN') el.focus({ preventScroll: true });
  else (el.querySelector('button') as HTMLElement | null)?.focus();
  return new Promise((done) => {
    answer = (i) => ((answer = null), (el.hidden = true), done(i));
    if (autoTalk && !options.length) answer(0);
  });
}
function advanceTalk() {
  const el = $('talk');
  if (currentLocale() === 'vi-VN') {
    // A long line can be read without moving the choices/Continue button.
    // Advancing first reveals any unread portion; it never skips that text.
    const copy = el.querySelector<HTMLElement>('.talk-copy');
    const reader = copy && copy.scrollHeight > copy.clientHeight + 4 ? copy : el;
    if (reader.scrollHeight - reader.clientHeight - reader.scrollTop > 4) {
      reader.scrollBy({ top: Math.max(24, reader.clientHeight - 24), behavior: 'instant' });
      return;
    }
  }
  answer?.(0);
}
$('talk').addEventListener('click', (e) => {
  if (aside) return; // 点人问话时，这一下只用来翻那一句
  const btn = (e.target as HTMLElement).closest('button');
  if ($('talk').querySelector('.ask') && !btn) return; // 有选项时必须点按钮
  if (!btn || btn.classList.contains('talk-next')) { playSfx('cursor', 0.55); advanceTalk(); }
  else answer?.(Number(btn.dataset.i ?? 0));
});
// 整屏点击转给当前对白，捕获阶段拦住后面的场景人物和按钮。
document.addEventListener('click', (e) => {
  const el = $('talk');
  if (!e.isTrusted || el.hidden || el.contains(e.target as Node) || gateOpen || trainerOpen || guideOpen || isSupportOpen() || moreDialog.open || saveListEl()?.hidden === false) return;
  e.preventDefault();
  e.stopPropagation();
  el.click();
}, true);
const say = (who: string, text: DisplayText) => {
  speaking = nameOf(who);
  spotSpeaker();
  return talk(speaking, text, [], faceOf(who) ?? '');
};
const confirmBox = (text: string) => talk('刘备', text, ['是', '否'], faceOf('liu_bei') ?? '', 1).then((i) => i === 0);

// ---------------------------------------------------------------- 单挑演出 ----
/** 单挑用的两匹马：有专属图集的用专属，其余用原版的通用武将。 */
const DUEL_SHEETS = new Set(['guan_yu', 'zhang_fei', 'lu_bu']);
const DUEL_TERRAIN: Record<number, string> = {
  0: 'plain', 1: 'forest', 2: 'mountain', 3: 'river', 4: 'bridge', 5: 'wall', 6: 'castle', 7: 'grass',
  8: 'village', 9: 'cliff', 10: 'gate', 11: 'wasteland', 12: 'wall', 13: 'fort', 14: 'barracks',
  15: 'granary', 16: 'treasury', 17: 'house',
};
const frameCache = new Map<string, HTMLImageElement>();
function duelImage(key: string): Promise<HTMLImageElement> {
  const cached = frameCache.get(key);
  if (cached) return Promise.resolve(cached);
  return new Promise((done) => {
    const im = new Image();
    im.onload = () => (frameCache.set(key, im), done(im));
    im.onerror = () => done(im);
    im.src = `/assets/duel/${key}.png`;
  });
}
const DFRAME = 96;
const DSCALE = 3;

interface DuelAct { side: 'left' | 'right' | string; act: string; n?: number }

/** 单挑：整屏上两骑对冲，按剧本里的 act 表（charge / strike / fall / back）逐帧演。 */
async function playDuel(aId: string, bId: string, acts: DuelAct[]) {
  const el = $('duelplay');
  playBgm(DUEL_BGM); // 单挑：原版第 16 曲「强敌出现」
  const [aKey, bKey] = [DUEL_SHEETS.has(aId) ? aId : 'left', DUEL_SHEETS.has(bId) ? bId : 'right'];
  const [ia, ib] = await Promise.all([duelImage(aKey), duelImage(bKey)]);
  const terrain = DUEL_TERRAIN[terrainAt(b, Math.floor(b.w / 2), Math.floor(b.h / 2))] ?? 'plain';
  el.innerHTML = `<div class="terrain" style="background-image:url(/assets/duel/terrain_${terrain}.png)"></div><div class="duel-arena">` +
    `<canvas class="left" width="${DFRAME * DSCALE}" height="${DFRAME * DSCALE}"></canvas>` +
    `<canvas class="right" width="${DFRAME * DSCALE}" height="${DFRAME * DSCALE}"></canvas>` +
    `<div class="versus"><b>${esc(bySlot(b, 0) ? nameOf(aId) : aId)}</b><em>單騎決鬥</em><b>${esc(nameOf(bId))}</b></div>` +
    '<div class="spark"></div></div>';
  el.hidden = false;
  const ctx = (sel: string) => (el.querySelector(sel) as HTMLCanvasElement).getContext('2d')!;
  const [ca, cb] = [ctx('.left'), ctx('.right')];
  const draw = (c: CanvasRenderingContext2D, im: HTMLImageElement, frame: number) => {
    c.clearRect(0, 0, DFRAME * DSCALE, DFRAME * DSCALE);
    c.imageSmoothingEnabled = false;
    c.drawImage(im, frame * DFRAME, 0, DFRAME, DFRAME, 0, 0, DFRAME * DSCALE, DFRAME * DSCALE);
  };
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, Math.max(1, ms * (scene.speed || 1))));
  const show = (side: 'left' | 'right', frame: number) => {
    if (side === 'left') draw(ca, ia, frame);
    else draw(cb, ib, frame);
  };
  const play = async (side: 'left' | 'right', frames: number[], step: number, hold = false) => {
    for (const f of frames) {
      show(side, f);
      await wait(step);
    }
    if (!hold) show(side, 0);
  };
  draw(ca, ia, 0);
  draw(cb, ib, 0);
  await wait(700);
  const spark = el.querySelector('.spark') as HTMLElement;
  /** 交锋的火花：重启动画，让连击的每一下都闪一次。 */
  const flash = () => {
    spark.classList.remove('on');
    void spark.offsetWidth;
    spark.classList.add('on');
  };
  const canvasOf = (side: 'left' | 'right') => (side === 'left' ? el.querySelector('.left') : el.querySelector('.right')) as HTMLElement;
  /** 两骑的横向位置：30 = 列阵，105 = 交锋（left 是距左边缘，right 是距右边缘）。 */
  const [HOME, MEET] = [30, 105];
  const shift = (side: 'left' | 'right', px: number, ms: number) => {
    const c = canvasOf(side);
    const d = Math.max(1, ms * (scene.speed || 1));
    c.style.transition = `${side} ${d}ms cubic-bezier(0.2, 0.7, 0.3, 1), top ${d}ms ease-in, opacity ${d}ms linear`;
    c.style.setProperty(side, `${px}px`);
  };
  for (const act of acts) {
    const side = act.side === 'right' ? 'right' : 'left';
    if (act.act === 'charge') {
      // 冲阵：从列阵位置压上去，迈蹄帧同步，蹄声一起
      playSfx('step', 0.7);
      shift(side, MEET, 260);
      await play(side, [2, 3, 4], 90);
    } else if (act.act === 'strike') {
      const n = Math.min(3, Math.max(1, Math.round((act.n ?? 3) / 3)));
      for (let i = 0; i < n; i++) {
        shift(side, MEET, 140); // 没冲过阵的（连续挥击）先压上
        playSfx('hit_heavy', 0.8);
        flash();
        await play(side, [5, 6, 7, 8, 9, 10], 65);
        await wait(60);
      }
      shift(side, HOME, 220); // 收招退回，下一轮再冲
    } else if (act.act === 'fall') {
      // 落马：被击退、人马下沉，最后一帧淡出
      playSfx('retreat', 0.8);
      shift(side, HOME - 22, 420);
      canvasOf(side).style.top = '156px';
      show(side, 11);
      await wait(180);
      show(side, 12);
      await wait(220);
      show(side, 14);
      await wait(320);
      canvasOf(side).style.opacity = '0';
      await wait(240);
    } else if (act.act === 'flee') {
      // 败走：调头跑出画面
      playSfx('retreat', 0.8);
      shift(side, -150, 540);
      canvasOf(side).style.opacity = '0';
      await play(side, [4, 3, 2], 110);
    } else if (act.act === 'back') {
      shift(side, HOME, 240);
      await play(side, [4, 3, 2, 1], 80);
    }
  }
  await wait(500);
  el.hidden = true;
  syncBattleMusic(); // 打完回到战场曲（单挑可能发生在剧情里，那时不动）
}

// ---------------------------------------------------------------- 剧情 ----
/** 这一幕的舞台：地图、站在格子上的人、点人说话。原版的剧情画面就是这个。 */
let stageScript = new StageScript();
let stageSection = ''; // 当前幕的 id
let stageLine = 0; // 旧场景按台词数调度；原始 timeline 按指令逐条播放
let storyRun = 0;
let roomDone: ((answer?: number) => void) | null = null;
let roomBusy = false;
let storyCamera = { x: 0, y: 0 };
const storyPoint = (p: { x: number; y: number }) => stageScript.map === 'field' ? fieldPoint(p.x, p.y) : mapPoint(p.x, p.y);
const storyDepth = (left: number, top: number) => Math.round(top * 65536 + left);
const storyPause = (ms: number) => new Promise<void>((r) => setTimeout(r, autoTalk ? 0 : ms * ANIM_SPEEDS[animSpeedIndex].v));

// 原版剧情镜头的下方 80 舞台像素属于对白带。保留 640×400 的旧世界镜头，
// 增大的窗口只增加剧情视野，不重解旧存档里的地图镜头坐标。
function storyViewSize() {
  const surface = $('screen');
  return { width: surface.clientWidth, height: Math.max(1, surface.clientHeight - 80) };
}
function frameStoryCamera(x: number, y: number) {
  const surface = $('screen');
  const viewport = storyViewSize();
  const routes = stageScript.info?.routes;
  const w = (routes?.[0]?.length ?? 48) * 40, h = (routes?.length ?? 48) * 40;
  storyCamera = { x: Math.max(0, Math.min(w - viewport.width, x)),
    y: Math.max(0, Math.min(h - viewport.height, y)) };
  const world = surface.querySelector<HTMLElement>('.story-world');
  if (world) world.style.transform = `translate(${-storyCamera.x}px, ${-storyCamera.y}px)`;
}
function followStory(p?: Crowd) {
  if (stageScript.map !== 'field' || !p) return;
  const at = storyPoint(p);
  const viewport = storyViewSize();
  frameStoryCamera(at.left - viewport.width / 2, at.top - viewport.height / 2);
}

/** 动作串行执行；下一句和 remove 必须等可见的逐格行走完成。 */
async function playStageOp(op: StageOp, run = storyRun) {
  if (run !== storyRun) return;
  const p = op.who === undefined ? undefined : stageScript.people.get(op.who);
  if (op.op !== 'move' || !p || op.x === undefined || op.y === undefined) {
    stageScript.run(op);
    if (op.op === 'map') storyCamera = { x: 0, y: 0 };
    if (op.op === 'place') followStory(stageScript.people.get(op.who!));
    renderStoryView();
    return;
  }
  const path = stageScript.path(p.who, op.x, op.y);
  const speed = autoTalk ? 0 : ANIM_SPEEDS[animSpeedIndex].v;
  p.walking = true;
  renderStoryView();
  for (const to of path) {
    if (run !== storyRun) return;
    const from = { x: p.x, y: p.y };
    p.dir = moveDirection(from, to, stageScript.map === 'field');
    const actor = $('screen').querySelector<HTMLElement>(`.actor[data-who="${p.who}"]`);
    const art = actor?.querySelector<HTMLElement>('i');
    if (art) { art.style.cssText = actorStyle(p, 260 * speed); art.classList.toggle('flip', actorFrame(p.sprite, p.dir).flip); }
    const [a, b] = [storyPoint(from), storyPoint(to)];
    const gridStep = stageScript.map === 'field' ? 40 : 20;
    const ms = Math.hypot(b.left - a.left, b.top - a.top) / gridStep * 100 * speed;
    if (ms) await new Promise<void>((done) => {
      const start = performance.now();
      const frame = (now: number) => {
        if (run !== storyRun) return done();
        const k = Math.min(1, (now - start) / ms);
        p.x = from.x + (to.x - from.x) * k;
        p.y = from.y + (to.y - from.y) * k;
        // 宫殿的交错列位置须在两个端点之间插值，不能对小数列取奇偶。
        if (actor) {
          const left = a.left + (b.left - a.left) * k, top = a.top + (b.top - a.top) * k;
          actor.style.left = `${left}px`;
          actor.style.top = `${top}px`;
          actor.style.zIndex = String(storyDepth(left, top));
        }
        followStory(p);
        if (k < 1) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
    if (run !== storyRun) return;
    p.x = to.x; p.y = to.y;
    followStory(p);
  }
  if (run !== storyRun) return;
  stageScript.run(op);
  stageScript.people.get(p.who)!.walking = false;
  renderStoryView();
}

/**
 * 剧情人物使用 BAKDATA 指定的 SSCCHR2 外观，不读取战场兵种。
 * 原版每个外观有「站立 / 迈步」两帧，静止时慢速交替（呼吸），刚走一步时快速交替；
 * 相位按人物号错开，同一外观的几个人不会整齐地摆同一个姿势。
 */
function actorStyle(p: Crowd, walkDuration = 260): string {
  const a = actorFrame(p.sprite, p.dir, 0);
  const b = actorFrame(p.sprite, p.dir, 1);
  const at = (f: { col: number; row: number }) => `${-f.col * 40}px ${-f.row * 50}px`;
  return `--p0:${at(a)};--p1:${at(b)};--walk-duration:${Math.max(1, walkDuration)}ms;--delay:${-((p.who % 9) * walkDuration / 2)}ms`;
}

/** 画剧情场景：有事件插画就整屏插画（原版 show_picture），否则铺地图并摆人。 */
function renderStoryView() {
  const el = $('screen');
  if (story.picture) {
    el.innerHTML = `<img class="pic" src="/assets/pictures/${story.picture}.png" alt="">`;
    return;
  }
  const map = stageScript.map;
  if (!isSceneMap(map)) {
    el.innerHTML = '';
    return;
  }
  const names = stageScript.info?.names ?? {};
  const people = [...stageScript.people.values()].sort((a, b) => storyPoint(a).top - storyPoint(b).top || a.x - b.x);
  const place = stageScript.place ? `<div class="place">${esc(stageScript.place)}</div>` : '';
  const field = map === 'field';
  const w = field ? (stageScript.info?.routes?.[0]?.length ?? 48) * 40 : 640;
  const h = field ? (stageScript.info?.routes?.length ?? 48) * 40 : 400;
  el.innerHTML = `<div class="scene${field ? ' field' : ''}"><div class="story-world" style="width:${w}px;height:${h}px;transform:translate(${-storyCamera.x}px,${-storyCamera.y}px)">` +
    `<img class="backdrop" src="${mapSrc(map, stageScript.info?.world)}" alt="" style="width:${w}px;height:${h}px">` +
    people.map((p) => {
      const { left, top } = storyPoint(p);
      const { flip } = actorFrame(p.sprite, p.dir);
      return `<button class="actor${p.walking ? ' walking' : ''}" data-who="${p.who}" title="${esc(names[p.who] ?? '')}" aria-label="${esc(names[p.who] ?? '人物')}"` +
       ` style="left:${left}px;top:${top}px;z-index:${storyDepth(left, top)}"><i class="${flip ? 'flip' : ''}" style="${actorStyle(p)}"></i></button>`;
    }).join('') + '</div>' + place + (roomDone && !roomBusy ? roomControls() : '') + '</div>';
  el.querySelectorAll<HTMLElement>('[data-room]').forEach((button) => (button.onclick = (e) => {
    e.stopPropagation();
    if (roomBusy || !roomDone) return;
    if (button.dataset.room === 'save') openSaveList('save');
    else if (button.dataset.room === 'continue') void continueRoom(Number(button.dataset.answer ?? 0));
    else void roomCamp();
  }));
  el.querySelectorAll<HTMLElement>('.actor').forEach((b) => (b.onclick = (e) => (e.stopPropagation(), talkTo(Number(b.dataset.who)))));
  spotSpeaker();
}

/** 说话的人身上亮一圈金光，其余人恢复常态。 */
let speaking = '';
function spotSpeaker(): void {
  $('screen').querySelectorAll<HTMLElement>('.actor').forEach((b) => {
    b.classList.toggle('on', !!speaking && stageScript.info?.names?.[Number(b.dataset.who)] === speaking);
  });
}

/** 剧情推进到下一句：按「本幕已说过几句」把舞台调度走一步。 */
async function storyFrame(run: number) {
  if (run !== storyRun) return;
  if (story.section !== stageSection) {
    stageScript = new StageScript(stageOf(story.section), stageScript);
    stageSection = story.section;
    stageLine = 0;
    storyCamera = { x: 0, y: 0 };
  }
  if (!stageScript.info?.timeline && !stageScript.info?.ordered) for (const op of stageScript.take(stageLine)) {
    if (run !== storyRun) return;
    await playStageOp(op, run);
  }
  if (run !== storyRun) return;
  const el = $('screen');
  el.className = 'story';
  el.hidden = false;
  el.style.backgroundImage = '';
  renderStoryView();
  playBgm(story.bgm);
  $('stage').classList.add('story');
}

/** 点场上的人：原版剧本里记着每个人这一幕会说的话（talk 触发），有就说一句，没有就报个名字。 */
async function talkTo(who: number): Promise<void> {
  const info = stageScript.info;
  const name = info?.names?.[who] ?? '';
  if (info?.timeline || (info?.ordered && info.rooms)) {
    if (roomDone && !roomBusy) await roomTalk(who);
    return;
  }
  if (!name) return;
  const lines = info?.talks?.[who] ?? [];
  const box = $('talk');
  if (aside) return;
  aside = true;
  const saved = box.hidden ? '' : box.innerHTML;
  const wasHidden = box.hidden;
  box.hidden = false;
  playSfx('cursor', 0.5);
  const face = info?.ops.find((o) => o.who === who)?.id;
  try {
    for (const line of lines.length ? lines : [`（${name}）`]) {
      box.innerHTML = `<div class="face" style="${faceStyle(face ? officers[face]?.face : '')}"></div>` +
        `<div><h3>${esc(name)}</h3><p>${esc(line)}</p></div>`;
      await new Promise<void>((done) => {
        const off = () => (box.removeEventListener('click', off), document.removeEventListener('keydown', key), done());
        const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && off();
        box.addEventListener('click', off);
        document.addEventListener('keydown', key);
      });
    }
  } finally {
    aside = false;
    if (wasHidden) box.hidden = true;
    else box.innerHTML = saved;
  }
}
function activeRoom() {
  const step = currentStep(CAMPAIGN, story);
  return step?.t === 'room' ? stageScript.info?.rooms?.[step.id] : undefined;
}

function roomControls() {
  const room = activeRoom(), step = currentStep(CAMPAIGN, story);
  const options = step?.t === 'room' ? step.options : undefined;
  return '<div class="room-controls"><span>點選人物交談</span>' +
    (options?.length ? options.map((o, i) => `<button class="btn" data-room="continue" data-answer="${i}">${esc(o.label)}</button>`).join('') :
      room?.next ? `<button class="btn" data-room="continue">${esc(room.next.label)}</button>` :
        room ? '' : '<button class="btn" data-room="prepare">編成・道具</button>') +
    '<button class="btn" data-room="save">存檔</button></div>';
}

async function continueRoom(answer = 0) {
  const room = activeRoom(), step = currentStep(CAMPAIGN, story);
  const next = step?.t === 'room' && step.options?.length ? step.options[answer] : room?.next;
  if (!next || !roomDone || roomBusy) return;
  roomBusy = true;
  renderStoryView();
  const run = storyRun;
  try {
    const prompt = next.prompt;
    const scope = step?.t === 'room' ? 'room:' + step.id + (step.options?.length ? ':option:' + answer + ':prompt' : ':next:prompt') : '';
    const yes = !prompt || await talk(nameOf(prompt.who), localizedStory(scope, 0, prompt.text), ['是', '否'], faceOf(prompt.who) ?? '', 1) === 0;
    if (run === storyRun && yes) roomDone?.(answer);
  } finally {
    if (run === storyRun) { roomBusy = false; speaking = ''; renderStoryView(); }
  }
}

async function roomSteps(steps: Step[], scope: string) {
  const script = { id: 'room-talk', title: '', steps };
  const local = { ...story, pc: -1, cast: [...story.cast] };
  let step: Shown | null;
  const run = storyRun;
  while (run === storyRun && (step = nextStep(script, local, 0, API))) {
    Object.assign(story, { flags: local.flags, gold: local.gold, roster: local.roster, party: local.party, bag: local.bag, deploy: local.deploy, bgm: local.bgm });
    playBgm(local.bgm);
    if (step.t === 'say') await say(step.who, localizedStory(scope, local.pc, step.text));
    else if (step.t === 'text') await talk('', localizedStory(scope, local.pc, step.text));
    else if (step.t === 'action') await playStageOp(step.op);
    else if (step.t === 'wait') await storyPause(step.ms);
  }
  if (run === storyRun) {
    Object.assign(story, { flags: local.flags, gold: local.gold, roster: local.roster, party: local.party, bag: local.bag, deploy: local.deploy, bgm: local.bgm });
    playBgm(local.bgm);
  }
}

async function roomCamp() {
  const room = stageScript.info?.room;
  if (!room || roomBusy || !roomDone) return;
  roomBusy = true;
  const run = storyRun;
  await camp({ t: 'camp', battle: room.battle, title: `${lvOf(room.battle)?.name ?? ''} — 出兵準備`, shop: room.shop }, true);
  if (run !== storyRun) return;
  roomBusy = false;
  $('screen').className = 'story';
  $('screen').hidden = false;
  renderStoryView();
}

async function roomShop(items: number[]) {
  if (roomBusy || !roomDone) return;
  roomBusy = true;
  const run = storyRun;
  await camp({ t: 'camp', battle: '', title: '道具屋', shop: items }, true, true);
  if (run !== storyRun) return;
  roomBusy = false;
  $('screen').className = 'story';
  $('screen').hidden = false;
  renderStoryView();
}

async function roomTalk(who: number) {
  if (!roomDone || roomBusy) return;
  const free = activeRoom();
  const step = currentStep(CAMPAIGN, story);
  const answer = step?.t === 'room' ? step.options?.findIndex(o => o.who === who) ?? -1 : -1;
  if (answer >= 0) return continueRoom(answer);
  if (free?.next?.who === who) return continueRoom();
  if (free?.shop?.who === who) return roomShop(free.shop.items);
  const info = stageScript.info, entry = info?.room?.talks[String(who)] ??
    (free?.talks[String(who)] ? { steps: free.talks[String(who)] } : undefined);
  if (!entry) return;
  roomBusy = true;
  renderStoryView();
  const run = storyRun;
  try {
    const scope = 'room:' + (step?.t === 'room' ? step.id : story.section) + ':' + who;
    await roomSteps(entry.steps, scope);
    if (run !== storyRun) return;
    if (entry.shop) {
      roomBusy = false;
      return await roomCamp();
    }
    if (entry.depart) {
      const name = info?.names?.[who] ?? '關羽';
      const i = await talk(name, localizedStory(scope + ':prompt', 0, entry.prompt ?? '準備好了嗎？'), ['是', '否'], faceOf('guan_yu') ?? '', 1);
      if (run !== storyRun) return;
      if (i === 0) {
        await roomSteps(entry.after ?? [], scope + ':after');
        if (run !== storyRun) return;
        if (!story.deploy.length) story.deploy = defaultDeploy(info!.room!.battle, story.party, story.roster);
        roomDone?.();
      }
    }
  } finally {
    if (run === storyRun) { roomBusy = false; speaking = ''; renderStoryView(); }
  }
}

function enterRoom(): Promise<number> {
  roomBusy = false;
  speaking = '';
  return new Promise((done) => {
    roomDone = (answer = 0) => { roomDone = null; done(answer); };
    renderStoryView();
  });
}

interface StoryStageSave {
  section: string;
  line: number;
  camera: { x: number; y: number };
  scene: StageSnapshot;
}

function restoreSavedStoryStage(saved?: StoryStageSave): boolean {
  if (!saved || typeof saved.section !== 'string' ||
    (saved.section && !CAMPAIGN.steps.some((step) => step.t === 'stage' && step.id === saved.section)) ||
    !Number.isInteger(saved.line) || saved.line < 0 ||
    !saved.camera || ![saved.camera.x, saved.camera.y].every(Number.isFinite)) return false;
  const restored = StageScript.fromSnapshot(stageOf(saved.section), saved.scene);
  if (!restored) return false;
  // 分支可从不同的幕跳到同一个房间。锚点定位步骤，存档里的幕用于继续演出。
  stageSection = story.section = saved.section;
  stageLine = saved.line;
  storyCamera = { ...saved.camera };
  stageScript = restored;
  speaking = '';
  return true;
}

/** 兼容无舞台快照的旧档：只重建舞台动作，不重复发军资、设标志或播放对白。 */
function rebuildStoryStage() {
  stageScript = new StageScript(); stageSection = ''; stageLine = 0;
  for (let i = 0; i <= story.pc; i++) {
    const step = CAMPAIGN.steps[i];
    if (step.t === 'stage') {
      stageScript = new StageScript(stageOf(step.id), stageScript);
      stageSection = step.id; stageLine = 0;
    } else if (step.t === 'action') stageScript.run(step.op);
    else if (!stageScript.info?.timeline && !stageScript.info?.ordered && (step.t === 'say' || step.t === 'text')) stageScript.advance(stageLine++);
  }
  for (const p of stageScript.people.values()) p.walking = false;
  storyCamera = { x: 0, y: 0 };
  followStory([...stageScript.people.values()].at(-1));
}

/** 章节标题：原版行军图铺满舞台（缓慢平移），中间压一条横幅，点一下或按回车继续。 */
function chapter(text: string): Promise<void> {
  const el = $('screen');
  const title = chapterTitle(text);
  const map = title.chapter ? marchMap(title.chapter.key) : undefined;
  el.className = map ? 'story chapter-screen' : 'story';
  el.hidden = false;
  el.style.backgroundImage = map ? `url(/assets/${map.image})` : '';
  if (title.chapter) el.dataset.pan = Number(title.chapter.key.slice(1)) % 2 ? 'rev' : 'fwd';
  const box = document.createElement('div');
  box.className = 'chapter';
  box.innerHTML = `<div class="chapter-band"><b>${esc(title.name)}</b><span>${esc(title.sub || text)}</span></div>` +
    `<div class="chapter-hint">點擊或按 Enter 繼續</div>`;
  el.append(box);
  return new Promise((done) => {
    const end = () => {
      box.remove();
      el.style.backgroundImage = '';
      document.removeEventListener('keydown', key);
      el.removeEventListener('click', end);
      done();
    };
    const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && end();
    document.addEventListener('keydown', key);
    el.addEventListener('click', end);
    setTimeout(() => autoTalk && end(), 50);
  });
}
function hideStoryFrame() {
  $('screen').hidden = true;
  $('screen').innerHTML = '';
  $('screen').style.backgroundImage = '';
  $('stage').classList.remove('story');
  stageScript = new StageScript(); // 收起舞台：下一幕从干净的一场开始
  stageSection = '';
  speaking = '';
}

/** 战场里插播的一幕：演出、单挑、选项，演完回战场。
 * 这一幕里的标志先读战场变量（b.vars），再读流程标志；set 写进战场变量，战后并回流程。 */
async function playScene(id: string) {
  const steps = gameScene(id);
  if (!steps.length) return;
  const labels = new Map<string, number>();
  steps.forEach((s, i) => s.t === 'label' && labels.set(s.name, i));
  const flags = () => ({ ...story.flags, ...b.vars });
  const el = $('screen');
  el.className = 'story over-battle'; // 战场插剧：透出战场，只把对话框浮在上面
  el.hidden = false;
  el.innerHTML = '';
  $('stage').classList.add('story');
  let pc = 0;
  try {
    for (let guard = 0; guard < 4000 && pc >= 0 && pc < steps.length; guard++) {
      const st = steps[pc] as Step;
      // 跳到某个标签；没给标签（或找不到）就是往下走一步
      const to = (label?: string) => { const at = label === undefined ? undefined : labels.get(label); pc = at ?? pc + 1; };
      if (st.t === 'end') break;
      else if (st.t === 'label') { pc++; continue; }
      else if (st.t === 'picture') { st.key ? (el.innerHTML = `<img class="pic" src="/assets/pictures/${st.key}.png" alt="">`) : (el.innerHTML = ''); pc++; }
      else if (st.t === 'bgm') { playBgm(st.key); pc++; }
      else if (st.t === 'text') { await talk('', localizedStory('scene:' + id, pc, st.text)); pc++; }
      else if (st.t === 'title') { await chapter(st.text); pc++; }
      else if (st.t === 'say') { await say(st.who, localizedStory('scene:' + id, pc, st.text)); pc++; }
      else if (st.t === 'choice') {
        const i = await talk(st.who ? nameOf(st.who) : '', localizedStory('scene:' + id, pc, st.text), st.options.map((o, n) => localizedStory('scene:' + id + ':choice:' + pc, n, o.label)));
        const o = st.options[i];
        for (const [k, v] of Object.entries(o?.set ?? {})) b.vars[k] = v;
        to(o?.goto);
      } else if (st.t === 'goto') to(st.label);
      else if (st.t === 'if') to(testFlag(flags(), st.flag, st.is, st.cmp) ? st.goto : undefined);
      else if (st.t === 'set') { b.vars[st.flag] = st.value; pc++; }
      else if (st.t === 'gold') { story.gold += st.n; pc++; }
      else if (st.t === 'join') { API.join?.(story, st.id); pc++; }
      else if (st.t === 'away') { API.away?.(story, st.id); pc++; }
      else if (st.t === 'level') { API.level?.(story, st.id, st.n); pc++; }
      else if (st.t === 'item') { API.item?.(story, st.id); pc++; }
      else if (st.t === 'class') { API.cls?.(story, st.id, st.cls); pc++; }
      else if (st.t === 'duel') { await playDuel(st.a, st.b, st.acts); pc++; }
      else pc++; // bg / hide：这一幕没有场上人物，不用处理
    }
  } finally {
    el.hidden = true;
    el.className = '';
    el.innerHTML = '';
    $('stage').classList.remove('story');
    syncBattleMusic(); // 战场里插播的一幕演完，回到战斗曲；剧情里的幕不动
  }
}

/** 地名条（原版 caption）：画面上只打一行字，停一下自己过去，也可以点掉。 */
async function captionBeat(): Promise<void> {
  const el = $('screen');
  playSfx('cursor', 0.4);
  await new Promise<void>((done) => {
    let timer = 0;
    const off = () => {
      window.clearTimeout(timer);
      el.removeEventListener('click', off);
      document.removeEventListener('keydown', key);
      done();
    };
    const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && off();
    el.addEventListener('click', off);
    document.addEventListener('keydown', key);
    // 有人正在点场上的人问话时先等着，别把对话框抢回去
    const tick = () => (aside ? (timer = window.setTimeout(tick, 120)) : off());
    timer = window.setTimeout(tick, autoTalk ? 60 : 1200);
  });
}

/** 从某一步起把流程演下去：对话、旁白、选择在这里处理；遇到战斗先出战前说明，全部演完回标题。 */
async function playStory(step: Shown | null) {
  const run = ++storyRun;
  const previousRoom = roomDone; roomDone = null; previousRoom?.();
  roomBusy = false;
  mode = 'busy'; // 剧情期间战场不接受操作
  while (step && run === storyRun) {
    while (aside) await new Promise((r) => setTimeout(r, 80)); // 正在点人问话：等他问完再往下演
    await storyFrame(run);
    if (run !== storyRun) return;
    switch (step.t) {
      case 'action': await playStageOp(step.op); break;
      case 'wait': await storyPause(step.ms); break;
      case 'room': {
        const answer = await enterRoom();
        if (run !== storyRun) return;
        step = nextStep(CAMPAIGN, story, answer, API);
        continue;
      }
      case 'say': await say(step.who, localizedStory('campaign:' + CAMPAIGN.id, story.pc, step.text)); stageLine++; break;
      case 'text': {
        // 地名条不是台词：画面上已经写在左上角，停一下就走，不占对话框
        if (stageScript.place && step.text === stageScript.place) await captionBeat();
        else await talk('', localizedStory('campaign:' + CAMPAIGN.id, story.pc, step.text));
        stageLine++;
        break;
      }
      case 'title': await chapter(step.text); break;
      case 'choice': {
        const scope = 'campaign:' + CAMPAIGN.id;
        const i = await talk(step.who ? nameOf(step.who) : '', localizedStory(scope, story.pc, step.text), step.options.map((o, n) => localizedStory(scope + ':choice:' + story.pc, n, o.label)));
        if (run !== storyRun) return;
        step = nextStep(CAMPAIGN, story, i, API);
        continue;
      }
      case 'duel': await playDuel(step.a, step.b, step.acts); break;
      case 'camp': await camp(step); if (run !== storyRun) return; step = nextStep(CAMPAIGN, story, 0, API); continue;
      case 'ending': return showEnding(localizedStory('campaign:' + CAMPAIGN.id, story.pc, step.text));
      case 'battle': hideStoryFrame(); return showBrief(step.level);
    }
    if (run !== storyRun) return;
    step = nextStep(CAMPAIGN, story, 0, API);
  }
  if (run !== storyRun) return;
  hideStoryFrame();
  mode = 'over';
  showEnding('');
}

/** 战斗打完，把结果带回流程：胜了记下成长、军资和战斗里的事件，再接着往下演。 */
function afterBattle() {
  const won = b.stage === 'won';
  if (won) {
    recordVictory(story, b, battleKills);
    Object.assign(story.roster, harvest(b));
    story.gold += b.gold;
    const loot = b.skillBookLoot;
    if (loot) {
      delete b.skillBookLoot;
      addSkillBookLoot(story, loot); // Switching to normal never erases books already earned.
    }
  }
  for (const [k, v] of Object.entries(b.vars)) if (!k.startsWith('__')) story.flags[k] = v as Flag;
  story.flags[`${b.level}.${won ? 'won' : 'lost'}`] = true;
  story.deploy = [];
  void playStory(nextStep(CAMPAIGN, story, won ? 0 : 1, API));
}

// ---------------------------------------------------------------- 营地 ----
/** 商店价格来自原版道具表（items.json），不卖的道具按 100 金兜底。 */
const SEED = () => Number(params.get('seed')) || Date.now();

/** 出兵准备：编成、买道具、给武将配道具。出发时把名单记进流程。 */
function camp(step: Extract<Shown, { t: 'camp' }>, returnToRoom = false, shopOnly = false) {
  const lv = lvOf(step.battle);
  if (!lv && !shopOnly) throw new Error(`营地指向的关卡 ${step.battle} 没有数据`);
  let party = story.party.filter((id) => officers[id]);
  if (!shopOnly && !story.deploy.length) story.deploy = defaultDeploy(step.battle, party, story.roster);
  const required = lv?.deploy?.required ?? [];
  const forbidden = lv?.deploy?.forbidden ?? [];
  const max = lv?.deploy?.max ?? party.length;
  let pick = party[0] ?? '';
  const rosterOf = (id: string) => (story.roster[id] ??= blank(id));
  const clsOf = (id: string) => rosterOf(id).cls ?? officers[id].cls;
  const el = $('screen');
  const battleName = (id: string) => esc(lvOf(id)?.name ?? id);
  const progress = () => {
    if (shopOnly || !lv) return '';
    const chapter = CAMPAIGN.id === SCRIPT.id ? marchChapter(step.battle.split('_')[0]) : undefined;
    const { won, lost } = campaignProgress(story, CAMPAIGN);
    const last = story.victories?.at(-1);
    return `<details class="camp-report camp-progress" id="camp-progress"><summary>戰役進度${chapter ? ` · ${esc(chapter.name)}` : ''} · 已勝 ${won.length} 關</summary>` +
      `<p>本關　${esc(lv.name)} · 限 ${lv.turnLimit} 回合</p><p>目標　${esc(lv.goal)}</p>` +
      (last ? `<p>最近一勝　${battleName(last.level)} · ${last.rounds} 回合</p>` : '') +
      (won.length ? `<p>已勝　${won.map(battleName).join('、')}</p>` : '') +
      (lost.length ? `<p>未勝　${lost.map(battleName).join('、')}</p>` : '') + '</details>';
  };
  const progressHtml = progress();
  const previous = () => lv?.deploy ? recallDeploy(story.lastDeploy ?? [], party, lv.deploy) : [];
  let lineupNote = '';
  const lineup = () => {
    if (shopOnly || !lv?.deploy) return '';
    const last = previous();
    return `<div class="camp-lineup"><button class="btn" data-go="last-deploy"${last.length ? '' : ' disabled'}>沿用上陣</button>` +
      '<button class="btn" data-go="default-deploy">按等級編成</button></div>' +
      `<p class="camp-lineup-note" role="status">${lineupNote || (last.length ? `沿用預覽　${last.map(id => esc(officers[id].name)).join('、')}` : story.lastDeploy?.length ? '本關沒有可沿用的武將。' : '首次出陣後會記住陣容。')}</p>`;
  };
  const history = () => {
    const { rows, kills } = officerHistory(story, pick);
    return `<details class="camp-report camp-history" id="camp-history"><summary>成長與戰績 · ${rows.length} 勝 · 擊退 ${kills}</summary>` +
      (rows.length ? `<table aria-label="${esc(officers[pick].name)}的勝場"><thead><tr><th>戰役</th><th>出征 → 戰後</th><th>擊退</th></tr></thead><tbody>` +
        rows.reverse().map(r => `<tr><td>${battleName(r.level)}</td><td>Lv${r.before} → ${r.after}</td><td>${r.kills}</td></tr>`).join('') + '</tbody></table>'
        : '<p>勝利後記錄出征等級和擊退數。舊檔未記錄的戰績不計。</p>') + '</details>';
  };
  const equipment = () => {
    if (!pick) return '';
    const { atk, def, move, rows } = compareEquipment(story, pick);
    return `<details class="camp-report camp-equipment" id="camp-equipment"><summary>裝備比較 · 攻 +${atk}%　防 +${def}%　移 +${move}</summary>` +
      (rows.length ? `<p>同類取最高。${rosterOf(pick).items.length >= 8 ? '隨身已滿，請先放回一件道具。' : '同伴的裝備須先放回包袱。'}</p>` +
        `<table aria-label="${esc(officers[pick].name)}的裝備比較"><thead><tr><th>裝備與效果</th><th>持有</th><th>帶上後</th></tr></thead><tbody>` +
        rows.map(r => `<tr><td>${esc(itemName(r.id))}<small>${esc(itemEffect(r.id))}</small></td>` +
          `<td>${r.owner === null ? '包袱' : esc(officers[r.owner].name)}</td><td>${r.owner === pick ? '隨身' : r.gain ? `<strong>${r.gain}</strong>` : '不變'}</td></tr>`).join('') + '</tbody></table>'
        : '<p>取得裝備後可在這裡比較全軍的裝備。</p>') + '</details>';
  };
  const rows = () => party.map((id) => {
    const o = officers[id];
    const out = story.deploy.includes(id);
    const locked = required.includes(id);
    const blocked = locked || forbidden.includes(id) || (!out && story.deploy.length >= max);
    const reason = locked ? '本关必须出阵' : forbidden.includes(id) ? '本关不能出阵' : blocked ? '出阵名额已满' : '';
    return `<div class="row${pick === id ? ' on' : ''}"><button class="btn name" data-pick="${id}" aria-pressed="${pick === id}">` +
      `<b>${esc(o.name)}</b><span>Lv${story.roster[id]?.level ?? o.level}　${TB.classNames[clsOf(id)]}</span>` +
      `${shopOnly ? '' : `<i>${out ? '出陣' : '待命'}${locked ? '（必須）' : ''}</i>`}</button>` +
      (shopOnly ? '' : `<button class="btn tog" data-toggle="${id}"${blocked ? ' disabled' : ''}${reason ? ` title="${reason}"` : ''}>${out ? '待命' : '出陣'}</button>`) + '</div>';
  }).join('');
  const bag = () => {
    const counts = new Map<number, number>();
    for (const id of story.bag) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (!counts.size) return '<p class="note">包袱里沒有道具。</p>';
    const full = rosterOf(pick).items.length >= 8;
    return [...counts].map(([id, n]) => `<button class="btn item" data-bag="${id}" title="${esc(full ? '隨身已滿，請先放回一件道具。' : itemEffect(id))}"${full ? ' disabled' : ''}>${esc(itemName(id))}×${n}</button>`).join('');
  };
  /** 选中武将随身带的道具：点名字放回包袱；能转职的道具旁边多一个按钮。 */
  const carried = () => {
    const items = rosterOf(pick).items;
    if (!items.length) return '<span class="note">空手</span>';
    const cls = clsOf(pick);
    const level = rosterOf(pick).level;
    return items.map((id, i) => {
      const to = classUse(cls, level, id);
      const p = PROMOTE[String(cls)];
      const need = p && p.item === id ? p.level : 0;
      const up = to !== null
        ? `<button class="btn up" data-up="${i}">轉${esc(TB.classNames[to])}</button>`
        : need > level ? `<span class="need">Lv${need}</span>` : '';
      return `<span class="held" title="${esc(itemEffect(id))}"><button class="btn item" data-drop="${i}">${esc(itemName(id))}</button>${up}</span>`;
    }).join('');
  };
  /** 武將情報：能力、兵种、随身道具与已学会的策略。 */
  const info = () => {
    const o = officers[pick];
    if (!o) return '';
    const r = rosterOf(pick);
    const cls = clsOf(pick);
    const equips = r.items.filter(isEquipment).map(itemName);
    const strs = knownStrategies({ cls, level: r.level });
    const vi = currentLocale() === 'vi-VN';
    const field = (label: string, value: string | number, wide = false) =>
      `<div${vi && wide ? ' class="camp-info-wide"' : ''}><span>${label}</span>${vi ? `<span class="camp-value">${value}</span>` : value}</div>`;
    return `<h2 id="camp-info-anchor">情報・${esc(o.name)}</h2><div class="info">` +
      field('武力',r.str ?? o.str) + field('統御',r.lead ?? o.lead) +
      field('智力',r.int ?? o.int) + field('等級',r.level) +
      field('兵種',esc(TB.classNames[cls])) + field('經驗',`${r.exp}/100`) +
      field('兵力',maxHp(cls,r.level)) +
      field('策略',`<i title="${esc(strs.map(strategyName).join('、'))}">${strs.length} 條</i>`) +
      field('裝備',equips.length ? esc(equips.join('、')) : '—',true) + '</div>' + history() +
      passiveDetails(combatMode, { key: pick, name: o.name, face: o.face, cls, learnedSkills: r.learnedSkills, isPlayer: true });
  };
  const skillBookEntry = () => combatMode === 'special'
    ? `<div class="camp-skillbooks"><button class="btn" data-go="skill-books" aria-haspopup="dialog" aria-controls="skill-books">技能书</button><span>购买 · 研习｜库存 ${totalBooks(story.skillBooks)} 本</span></div>` : '';
  const shop = () => step.shop.map((id) => {
    const price = priceOf(id) ?? 100;
    const affordable = story.gold >= price;
    const name = itemName(id);
    const vi = currentLocale() === 'vi-VN';
    const accessible = vi ? ` aria-label="${esc(sourceText('buy') + ' · ' + price + ' 金：' + name)}"${affordable ? '' : ` title="${esc(sourceText('notEnoughGold'))}"`}` : '';
    return `<div class="buy"><span>${esc(name)}<em>${esc(itemEffect(id))}</em></span>` +
      `<button class="btn" data-buy="${id}"${accessible}${affordable ? '' : ' disabled'}>${price} 金</button></div>`;
  }).join('');
  const render = () => {
    party = story.party.filter((id) => officers[id]);
    // 真正滚动的是营地卡片，重建卡片前保存位置。
    const campScrollers = () => [...el.querySelectorAll<HTMLElement>('.camp,.camp-cols,.camp-cols > section')];
    const scrollPositions = campScrollers().map(panel => panel.scrollTop);
    const focused = document.activeElement;
    const focusKey = focused instanceof HTMLElement && el.contains(focused)
      ? ['go','pick','toggle','buy','bag','drop','up'].find(key => focused.dataset[key] !== undefined)
      : undefined;
    const focusValue = focusKey && focused instanceof HTMLElement ? focused.dataset[focusKey] : undefined;
    const open = [...el.querySelectorAll('.camp-report[open]')].map(panel => panel.id);
    const action = el.querySelector<HTMLButtonElement>('.camp-lineup button:focus')?.dataset.go;
    el.className = '';
    el.innerHTML = `<div class="card camp"><h1 style="font-size:24px;line-height:30px">${esc(step.title)}</h1>` +
      `<p class="sub">軍資 ${story.gold} 金${shopOnly ? '' : `　出征 ${story.deploy.length}/${max} 名`}</p>${progressHtml}` +
      `<div class="camp-cols"><section><h2>${shopOnly ? '武將' : '編成'}</h2>${lineup()}${rows()}</section>` +
      `<section><h2 id="camp-items-anchor">道具・${esc(officers[pick]?.name ?? '')}<small class="camp-held-count">${rosterOf(pick).items.length}/8</small></h2><div class="items">${carried()}</div><h2>包袱</h2><div class="items">${bag()}</div>` +
      `${equipment()}${info()}<h2 id="camp-shop-anchor">商店</h2>${skillBookEntry()}${shop()}</section></div>` +
      `<div class="row end"><button class="btn" data-go="camp-save">存檔</button>` +
      `<button class="btn" data-go="camp-go"${story.deploy.length || returnToRoom ? '' : ' disabled'}>${returnToRoom ? '返回' : '出陣'}</button></div>`;
    el.hidden = false;
    for (const id of open) el.querySelector(`#${id}`)?.setAttribute('open', '');
    if (currentLocale() === 'vi-VN') fit();
    campScrollers().forEach((panel,i) => { panel.scrollTop = scrollPositions[i] ?? 0; });
    const restoredFocus = currentLocale() === 'vi-VN' && focusKey && focusValue !== undefined
      ? el.querySelector<HTMLElement>(`[data-${focusKey}="${CSS.escape(focusValue)}"]:not(:disabled)`) : null;
    (restoredFocus ?? el.querySelector<HTMLElement>(`[data-go="${action ?? 'camp-go'}"]`))?.focus({ preventScroll: true });
  };
  render();
  uiRefresh = render; // 修改器改军资 / 等级 / 兵种后，营地跟着重画
  return new Promise<void>((done) => {
    el.onclick = (e) => {
      const t = e.target as HTMLElement;
      const pickId = t.closest<HTMLElement>('[data-pick]')?.dataset.pick;
      const toggle = t.closest<HTMLElement>('[data-toggle]')?.dataset.toggle;
      const buy = t.closest<HTMLElement>('[data-buy]')?.dataset.buy;
      const bagId = t.closest<HTMLElement>('[data-bag]')?.dataset.bag;
      const drop = t.closest<HTMLElement>('[data-drop]')?.dataset.drop;
      const up = t.closest<HTMLElement>('[data-up]')?.dataset.up;
      const go = t.closest<HTMLElement>('[data-go]')?.dataset.go;
      // Native details toggles need to keep their own DOM; only actions that change camp state repaint.
      if (pickId === undefined && toggle === undefined && buy === undefined && bagId === undefined &&
          drop === undefined && up === undefined && go === undefined) return;
      if (go === 'skill-books') {
        if (combatMode !== 'special') return;
        const campStory = story;
        showSkillBooks(skillBooksDialog, {
          story, preferred: pick,
          members: party.map((id) => {
            const o = officers[id], r = rosterOf(id);
            return { id, key: id, name: o.name, face: o.face, cls: r.cls ?? o.cls, isPlayer: true,
              lead: r.lead ?? o.lead, str: r.str ?? o.str, int: r.int ?? o.int,
              learnedSkills: [...(r.learnedSkills ?? [])] };
          }),
          active: () => combatMode === 'special' && story === campStory && !el.hidden && !!el.querySelector('.camp'),
          refresh: (changed) => {
            if (story !== campStory || el.hidden || !el.querySelector('.camp')) return;
            if (changed) render();
            el.querySelector<HTMLElement>('[data-go="skill-books"]')?.focus({ preventScroll: true });
          },
        });
        return;
      }
      if (pickId) pick = pickId;
      if (go === 'last-deploy' && !shopOnly) {
        const ids = previous();
        if (!ids.length) return;
        story.deploy = ids;
        lineupNote = `已按本關限制編成 ${ids.length} 名${ids.length < max ? `，還可選 ${max - ids.length} 名` : ''}。`;
      }
      if (go === 'default-deploy' && !shopOnly) {
        story.deploy = defaultDeploy(step.battle, party, story.roster);
        lineupNote = `必須出陣者優先，已按等級編成 ${story.deploy.length} 名。`;
      }
      if (toggle && !forbidden.includes(toggle)) {
        lineupNote = '';
        const out = story.deploy.includes(toggle);
        if (out && !required.includes(toggle)) story.deploy = story.deploy.filter((x) => x !== toggle);
        else if (!out && story.deploy.length < max) story.deploy.push(toggle);
      }
      if (buy) {
        const id = Number(buy);
        const price = priceOf(id) ?? 100;
        if (story.gold >= price) {
          story.gold -= price;
          story.bag.push(id);
        }
      }
      if (bagId) {
        const id = Number(bagId);
        const cur = rosterOf(pick);
        if (cur.items.length < 8) {
          cur.items.push(id);
          story.bag.splice(story.bag.indexOf(id), 1);
        }
      }
      if (drop !== undefined) {
        const cur = rosterOf(pick);
        if (cur.items[Number(drop)] !== undefined) story.bag.push(cur.items.splice(Number(drop), 1)[0]);
      }
      if (up !== undefined) {
        const cur = rosterOf(pick);
        const id = cur.items[Number(up)];
        const to = id === undefined ? null : classUse(clsOf(pick), cur.level, id);
        if (to !== null) {
          cur.cls = to;
          cur.items.splice(Number(up), 1);
          log(`${officers[pick].name} 轉職為${TB.classNames[to]}。`);
        }
      }
      if (go === 'camp-go') {
        el.onclick = null;
        el.hidden = true;
        uiRefresh = null;
        return done();
      }
      if (go === 'camp-save') openSaveList('save');
      render();
    };
  });
}

// ---------------------------------------------------------------- 指令菜单 ----
interface Item { label: string; on?: () => void; reason?: string; hint?: string; preview?: () => void; group?: boolean; cost?: { name: string; mp: number } }
let menuAnchor: Unit | undefined;
let menuBack: (() => void) | undefined;
function forecast(text = '') {
  const el = $('forecast');
  el.hidden = !text;
  el.textContent = text;
  el.scrollTop = 0;
}
function openMenu(items: Item[], u: Unit, back?: () => void, wide = false, heading = '', effect = '') {
  mode = 'menu';
  pick = null;
  menuBack = back;
  forecast();
  const el = $('menu');
  let pending: Item | undefined;
  el.className = wide ? 'list' : '';
  el.replaceChildren(...items.map((it) => {
    const btn = document.createElement('button');
    btn.className = 'btn menu-action';
    btn.role = 'menuitem';
    btn.textContent = it.label;
    if (currentLocale() === 'vi-VN' && it.cost) {
      btn.classList.add('menu-cost-row');
      const name = document.createElement('span'), cost = document.createElement('span');
      name.className = 'menu-action-name';
      name.textContent = it.cost.name;
      cost.className = 'menu-action-cost';
      cost.textContent = it.cost.mp + ' ML';
      cost.title = sourceText('mp');
      btn.replaceChildren(name, cost);
      btn.setAttribute('aria-label', it.label);
    }
    btn.title = currentLocale() === 'vi-VN' && it.hint ? it.hint : it.label;
    btn.disabled = !it.on;
    if (btn.disabled && it.reason) {
      btn.dataset.reason = it.reason;
      btn.title = `${it.label}，${it.reason}`;
      btn.setAttribute('aria-label', `${it.label}，${it.reason}`);
    }
    const preview = () => {
      if (pending === it) return;
      pending = undefined;
      it.preview?.();
    };
    btn.onfocus = preview;
    btn.onpointerenter = e => { if (e.pointerType === 'mouse') preview(); };
    // 部分触屏浏览器的 click 仍是 MouseEvent，按下时记住实际输入设备。
    let touch = false;
    btn.onpointerdown = e => { touch = e.pointerType !== 'mouse'; };
    if (it.on) btn.onclick = e => {
      if (it.group && touch && e.detail && pending !== it) {
        it.preview?.();
        pending = it;
        $('forecast').prepend('再点同一指令确认\n');
        return;
      }
      it.on!();
    };
    return btn;
  }));
  if (currentLocale() === 'vi-VN' && back) {
    const header = document.createElement('div');
    header.className = 'submenu-head';
    const title = document.createElement('div');
    title.className = 'submenu-context';
    const name = document.createElement('b');
    name.textContent = heading;
    title.append(name);
    if (effect) {
      const detail = document.createElement('small');
      detail.className = 'submenu-effect';
      detail.textContent = effect;
      title.append(detail);
    }
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.className = 'btn vi-aux-action submenu-back';
    previous.role = 'menuitem';
    previous.textContent = sourceText('return');
    previous.title = sourceText('return');
    previous.onclick = back;
    header.append(title, previous);
    el.prepend(header);
  }
  el.hidden = false;
  el.scrollTop = 0;
  menuAnchor = u;
  anchorBattleMenu();
  (el.querySelector<HTMLElement>('.menu-action:not(:disabled)') ?? el.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({ preventScroll: currentLocale() === 'vi-VN' });
}
function anchorBattleMenu() {
  const el = $('menu'), u = menuAnchor;
  if (el.hidden || !u || !scene) return;
  const header = el.querySelector<HTMLElement>('.submenu-head');
  el.style.scrollPaddingTop = header ? `${header.offsetHeight + 2}px` : '';
  const cam = scene.cameras.main;
  const w = el.offsetWidth;
  const cell = CELL / RES * mapScale; // 菜单贴着缩放后的部队，放不下就放左侧。
  const left = (u.x * CELL - cam.scrollX) / RES * mapScale + cell + 2;
  el.style.left = `${Math.max(8, Math.min(viewW - w - 8, left + w > viewW ? left - cell - w - 4 : left))}px`;
  el.style.top = `${Math.max(0, Math.min(viewH - el.offsetHeight, (u.y * CELL - cam.scrollY) / RES * mapScale))}px`;
}
new ResizeObserver(anchorBattleMenu).observe($('menu'));
const closeMenu = () => { menuAnchor = menuBack = undefined; $('menu').hidden = true; forecast(); };
$('menu').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const btns = [...$('menu').querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  btns[(btns.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length]?.focus();
  e.preventDefault();
  e.stopPropagation();
});

const cellsOf = (us: Unit[]) => us.map((u) => [u.x, u.y] as [number, number]);
function reachCells(u: Unit): [number, number][] {
  const f = reachField(b, u);
  const out: [number, number][] = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (canStop(b, u, f, x, y)) out.push([x, y]);
  return out;
}

/**
 * 选中这支部队时「站过去就能打到」的格子：从当前位置和每个能停的格子出发，
 * 按兵种的攻击范围铺开，去掉移动范围内的格子（那些已经画成蓝的）。
 * 原版选人时也是一蓝一橙两片，玩家能一眼看出这一步走完能不能打到人。
 */
function threatCells(u: Unit, move: [number, number][]): [number, number][] {
  const walk = new Set(move.map(([x, y]) => `${x},${y}`));
  const out = new Map<string, [number, number]>();
  for (const [x, y] of [[u.x, u.y] as [number, number], ...move]) {
    for (const [cx, cy] of rangeCells(b, x, y, TB.range[u.cls])) {
      const k = `${cx},${cy}`;
      if (!walk.has(k) && !out.has(k)) out.set(k, [cx, cy]);
    }
  }
  return [...out.values()];
}

function deselect() {
  inspected = sel = null;
  pick = null;
  mode = 'idle';
  closeMenu();
  scene.unmark();
  renderTurn();
}
let rangeHint = false; // 每场战斗第一次选人时说明一次蓝橙两片格子的含义
let turnCursor: number | null = null;
let selectedStops: [number, number][] = [];
function select(u: Unit) {
  playSfx('cursor', 0.6);
  turnCursor = u.slot;
  inspected = sel = u;
  pick = null;
  mode = 'unit';
  closeMenu();
  selectedStops = u.moved ? [] : reachCells(u);
  if (u.moved) scene.mark([[u.x, u.y]], 'move', { cells: rangeCells(b, u.x, u.y, TB.range[u.cls]), kind: 'attack' });
  else scene.mark(selectedStops, 'move', { cells: threatCells(u, selectedStops), kind: 'attack' });
  if (!rangeHint) {
    rangeHint = true;
    log('藍格：可移動。　橙格：走過去能攻擊到的範圍；移動後顯示當前射程。');
  }
  renderUnit(u);
  renderTurn();
}
function selectNextUnit() {
  if (!b || !canCycleUnits() || guideOpen || !scene.canPan()) return;
  const start = b.units.findIndex((u) => u.slot === turnCursor);
  const next = b.units.slice(start + 1).find((u) => canCommand(b, u)) ?? b.units.find((u) => canCommand(b, u));
  if (!next) return;
  select(next);
  scene.locateCell(next.x, next.y);
}
nextUnitButton.addEventListener('click', selectNextUnit);

/** 指令菜单保留全部已学策略，当前无法施放的条目置灰禁用。 */
function openCommand() {
  const u = sel!;
  const foes = attackTargets(b, u);
  const range = rangeCells(b, u.x, u.y, TB.range[u.cls]);
  scene.mark(cellsOf(foes), 'attack', { cells: range, kind: 'attack' });
  const openCasts = () => openMenu(casts, u, openCommand, true, sourceText('strategy'));
  const casts = knownStrategies(u).map((id) => {
    const ts = castTargets(b, u, id);
    const spec = strategySpec(id)!;
    const group = spec.area === 'all_in_range';
    const kind = spec.target === 'ally' ? 'aid' : 'attack';
    const run = group
      ? () => act(doCastAll(b, u.slot, id))
      : () => aim(ts, kind, t => doCast(b, u.slot, id, t.slot), openCasts, t => strategyForecast(b, u, id, t));
    const preview = () => {
      scene.mark(cellsOf(ts), kind);
      forecast(!ts.length ? castReason(b, u, id) : group ? strategyForecast(b, u, id).text
        : `${spec.name} · 策略值 −${spec.mp}\n可选 ${ts.length} 队 · ${spec.area === 'cross' ? '十字' : '单体'}`);
    };
    return { label: `${spec.name}　${spec.mp}`, cost: {name: spec.name, mp: spec.mp}, on: ts.length ? run : undefined, reason: castReason(b, u, id), preview, group };
  });
  const openBag = () => {
    scene.unmark();
    openMenu(bag, u, openCommand, true, sourceText('item'));
  };
  const bag = u.items.map((id) => {
    const st = strategySpec(specOf(id)?.strategyId ?? -1);
    return { label: st ? `${itemName(id)}・${st.name}` : itemName(id), on: () => openItemMenu(u, id, openBag) };
  });
  openMenu([
    { label: sourceText('attack'), on: foes.length ? () => aimAttack(u, foes) : undefined, reason: range.length ? '无目标' : '无射程' },
    { label: sourceText('strategy'), on: casts.length ? openCasts : undefined, reason: '未习得' },
    { label: sourceText('item'), on: bag.length ? openBag : undefined, reason: '未携带' },
    { label: sourceText('wait'), hint: sourceText('waitActionHint'), on: () => act(doWait(b, u.slot)) },
  ], u);
  if (foes.length) forecast(`可攻击 ${foes.length} 队\n${foes.map(t => t.name).join('、')}`);
  renderTurn();
}

/** 一件道具的子菜单：使用 / 给予 / 丢弃。原版的道具指令也是这三项（让渡即给予）。
 * 装备类道具不能「使用」，但可以交给身边的友军或扔掉。 */
function openItemMenu(u: Unit, id: number, back: () => void) {
  const reopen = () => openItemMenu(u, id, back);
  const it = specOf(id);
  const ts = itemTargets(b, u, id);
  const st = it?.strategyId != null ? strategySpec(it.strategyId) : undefined;
  const kind = st?.target === 'enemy' ? 'attack' : 'aid';
  const group = st?.area === 'all_in_range';
  const preview = (t?: Unit) => st ? strategyForecast(b, u, it!.strategyId!, t, true)
    : { units: t ? [t] : ts, text: `${itemName(id)} · ${t ? t.name : '选择使用对象'}` };
  const use = !it?.battle || !ts.length ? undefined
    : group ? () => act(doItemAll(b, u.slot, id))
    : () => aim(ts, kind, (t) => doItem(b, u.slot, id, t.slot), reopen, preview);
  const mates = giveTargets(b, u, id);
  openMenu([
    { label: '使用', on: use, group, reason: !it?.battle ? (currentLocale() === 'vi-VN' && isEquipment(id) ? '装备自动生效' : '不可用') : '无目标', preview: () => {
      scene.mark(cellsOf(ts), kind);
      forecast(group && use ? preview().text : itemName(id));
    } },
    { label: '给予', reason: currentLocale() === 'vi-VN' ? '身边无可接收部队' : '无对象', preview: () => { scene.mark(cellsOf(mates), 'aid'); forecast('选择给予对象'); },
      on: mates.length ? () => aim(mates, 'aid', t => doGive(b, u.slot, id, t.slot), reopen,
        t => ({ units: [t], text: `把${itemName(id)}交给${t.name}` })) : undefined },
    { label: '丢弃', on: () => act(doDrop(b, u.slot, id)), preview: () => { scene.unmark(); forecast(`丢弃${itemName(id)}`); } },
  ], u, back, currentLocale() === 'vi-VN', itemName(id), itemEffect(id));
}
function aimAttack(u: Unit, foes: Unit[], quick?: Unit) {
  aim(foes, 'attack', t => doAttack(b, u.slot, t.slot), quick ? () => select(u) : openCommand,
    t => ({ units: [t], text: attackForecast(b, u, t) }), rangeCells(b, u.x, u.y, TB.range[u.cls]));
  if (quick && pick) {
    pick.confirm = true;
    pick.confirmedTarget = quick;
    pick.preview(quick);
  }
}
function aim(targets: Unit[], kind: 'attack' | 'aid', run: (t: Unit) => Ev[], back: () => void,
  describeTarget: (t: Unit) => { units: Unit[]; text: string }, range?: [number, number][]) {
  mode = 'target';
  closeMenu();
  const hint = kind === 'aid' ? '选择使用对象' : '选择敌方目标';
  const preview = (t?: Unit) => {
    const result = t && targets.includes(t) ? describeTarget(t) : undefined;
    const area = range ?? (result ? cellsOf(targets) : null);
    scene.mark(cellsOf(result?.units ?? targets), kind, area ? { cells: area, kind } : undefined);
    const confirm = t && pick?.confirmedTarget === t ? '再点该目标确认\n' : '';
    forecast(result ? confirm + result.text : hint);
  };
  pick = { targets, run, back, preview, confirm: false };
  preview();
  renderTurn();
  log(hint + '。');
}

async function act(evs: Ev[]) {
  moveReportStart = null;
  mode = 'busy';
  inspected = sel = null;
  pick = null;
  closeMenu();
  scene.unmark();
  renderTurn();
  await present(evs);
  await settle();
}

/** 一次行动结束后：判胜败；我军全部行动完就询问是否结束回合。 */
async function settle() {
  if (b.stage === 'won' || b.stage === 'lost') return showResult();
  mode = 'idle';
  renderTurn();
  if (b.stage === 'player' && !b.units.some((u) => canCommand(b, u))) {
    mode = 'busy';
    const yes = await confirmBox('全部队行动完毕。结束本回合吗？');
    mode = 'idle';
    if (yes) return endTurn(true);
    renderTurn();
  }
}

const enemyPhase = (battle: Battle) => battle.stage === 'enemy';
async function endTurn(confirmed = false) {
  if (mode !== 'idle' || b.stage !== 'player') return;
  mode = 'busy';
  renderTurn();
  if (!confirmed && b.units.some((u) => canCommand(b, u)) && !(await confirmBox('还有部队没有行动。结束本回合吗？'))) {
    mode = 'idle';
    renderTurn();
    return;
  }
  const round = b.round, speed = scene.speed;
  await present(endPhase(b));
  try {
    while (autoPhase(b)) {
      const enemy = enemyPhase(b);
      const events = aiStep(b);
      scene.setAnimSpeed(enemy && b.round === round ? speed * enemySpeeds[enemySpeed].rate : speed);
      await present(events);
    }
  } finally { scene.setAnimSpeed(speed); }
  // 包含我军主动进攻时受到的反击。下一回合的恢复和剧情单列。
  const loss = report.reduce((sum, line) => sum + (line.round === round ? line.loss ?? 0 : 0), 0);
  const danger = b.units.filter(u => u.on && friendly(u.slot) && u.hp * 4 <= maxHp(u.cls, u.level));
  const summary = `第${round}回合 · 敌军造成兵力损失 ${loss}` + (danger.length ? ` · 危急：${danger.map(u => u.name).join('、')}` : '');
  const next = report.findIndex(line => line.round > round);
  report.splice(next < 0 ? report.length : next, 0, { round, text: summary, important: true });
  log(summary, true);
  if (b.stage === 'player') showSaveNotice(summary);
  await writeAutoSave(); // 结算完成后先确保自动档密文落盘，再恢复玩家操作。
  await settle();
}

function cancel() {
  if (reportDialog.open || unitDetailDialog.open || unitSkillDialog.open) return;
  if (answer) return void (onEsc >= 0 && answer(onEsc));
  if (mode !== 'over') playSfx('cancel', 0.6);
  if (mode === 'target' && pick) return pick.back();
  if (mode === 'menu') {
    if (menuBack) return menuBack();
    const u = sel!;
    closeMenu();
    if (undoMove(b)) {
      if (moveReportStart !== null) report.length = moveReportStart;
      moveReportStart = null;
      scene.sync();
    }
    return canCommand(b, u) ? select(u) : deselect();
  }
  if (mode === 'unit' || mode === 'idle') deselect();
}

async function onCell(x: number, y: number, touch = false) {
  if (reportDialog.open || unitDetailDialog.open || unitSkillDialog.open || answer || mode === 'busy' || mode === 'over' || mode === 'menu') return;
  const t = unitAt(b, x, y);
  if (mode === 'target' && pick) {
    if (!t || !pick.targets.includes(t)) {
      pick.confirmedTarget = undefined;
      pick.preview();
    } else if ((touch || pick.confirm) && t !== pick.confirmedTarget) {
      pick.confirm = true;
      pick.confirmedTarget = t;
      pick.preview(t);
    } else await act(pick.run(t));
    return;
  }
  if (mode === 'unit' && sel) {
    if (t === sel) return openCommand();
    const foes = attackTargets(b, sel);
    if (t && foes.includes(t)) return aimAttack(sel, foes, t);
    if (!t && !sel.moved && canStop(b, sel, reachField(b, sel), x, y)) {
      mode = 'busy';
      forecast();
      renderTurn();
      scene.unmark();
      moveReportStart = report.length;
      await present(doMove(b, sel.slot, x, y));
      return openCommand();
    }
  }
  if (!t) return deselect();
  if (canCommand(b, t)) return select(t);
  // 不能下令的部队也可查看移动与攻击覆盖，方便判断敌军威胁。
  playSfx('cursor', 0.5);
  deselect();
  inspected = t;
  const move = reachCells(t);
  scene.mark(move, 'move', { cells: threatCells(t, move), kind: 'attack' });
  renderUnit(t);
}

// ---------------------------------------------------------------- 存档 ----
/** 独立剧情与原战役共用这套存档逻辑，但键名各带剧本 id：写档不会覆盖别人的六格表。 */
const scopedKey = (key: string) => (selectedStory ? `${key}@${CAMPAIGN.id}` : key);
const SAVE_LIST_KEY = scopedKey('yjz.saves.v1'); // 六格存档表；SAVE_KEY 仍作「最近存档」镜像，兼容旧版
const AUTO_SAVE_KEY = scopedKey('yjz.autosave.v1'); // 独立只读槽：仅由新战斗 / 新回合写入
const autoBackups = new AutoSaveBackups<SaveEntry>(scopedKey('yjz.autosave.backups.v1'));
const SAVE_SLOTS = 6;
const SLOT_NAMES = ['一', '二', '三', '四', '五', '六'];

interface SaveData { story: Story; battle?: Battle; report?: ReportLine[]; storyStage?: StoryStageSave }
interface SaveEntry extends SaveData { at: number } // 存档时间，只用于列表显示
interface SaveList { slots: (SaveEntry | null)[]; last: number | null }

/** 坏档不让读：流程要对得上，带战斗的还要对得上关卡、地形尺寸和随机数。 */
function validSave(d: SaveData | null | undefined): SaveData | null {
  const st = d?.story;
  if (!st || st.script !== CAMPAIGN.id || !Array.isArray(st.party)) return null;
  const bt = d?.battle;
  if (!restoreStoryPosition(CAMPAIGN, st, bt?.level)) return null;
  if (st.skillBooks !== undefined) st.skillBooks = readSkillBooks(st.skillBooks);
  restoreCampaignRecords(st, CAMPAIGN);
  for (const r of Object.values(st.roster ?? {})) {
    if (r?.learnedSkills !== undefined) r.learnedSkills = readLearnedSkills(r.learnedSkills);
  }
  const position = CAMPAIGN.steps[st.pc];
  if (!bt) return d!;
  const step = position;
  if (typeof bt !== 'object' || Array.isArray(bt)) return null;
  if (!Object.prototype.hasOwnProperty.call(bt, 'combatMode')) bt.combatMode = 'normal';
  if (bt.combatMode !== 'normal' && bt.combatMode !== 'special') return null;
  const ok = step?.t === 'battle' && step.level === bt.level && lvOf(bt.level) &&
    Array.isArray(bt.units) && Array.isArray(bt.terrain) && bt.terrain.length === bt.w * bt.h &&
    typeof bt.rng === 'number' && bt.stage === 'player' && !!bt.vars;
  if (ok) {
    if (d?.report !== undefined) d.report = readReport(d.report, bt.round);
    if (bt.skillBookLoot !== undefined) bt.skillBookLoot = readSkillBooks(bt.skillBookLoot);
    for (const field of ['skillLootRng', 'skillCritRng', 'skillBlockRng'] as const) {
      const seed = bt[field];
      if (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)) delete bt[field];
    }
    if (bt.skillLootChecked !== undefined) {
      if (!Array.isArray(bt.skillLootChecked)) delete bt.skillLootChecked;
      else bt.skillLootChecked = [...new Set(bt.skillLootChecked.filter((n) => Number.isInteger(n) && n >= 15 && n <= 44))];
    }
    const validSkillStop = (v: unknown) => Array.isArray(v) && v.length === 2 &&
      v.every(Number.isInteger) && v[0] >= 0 && v[0] < bt.w && v[1] >= 0 && v[1] < bt.h;
    for (const u of bt.units) {
      if (!u) continue;
      if (u.learnedSkills !== undefined) u.learnedSkills = readLearnedSkills(u.learnedSkills)
        .filter((id) => !PASSIVE_SKILLS[id].playerOnly || playerSkillEligible(u));
      for (const field of ['skillAssistRound', 'skillBodyguardRound', 'skillInsightRound'] as const) {
        const when = u[field];
        if (when !== undefined && (!Number.isInteger(when) || when < 1 || when > bt.round)) delete u[field];
      }
      if (u.skillTerrainStop !== undefined && !validSkillStop(u.skillTerrainStop)) delete u.skillTerrainStop;
    }
    if (bt.undo?.skillTerrainStop !== undefined && !validSkillStop(bt.undo.skillTerrainStop)) delete bt.undo.skillTerrainStop;
  }
  return ok ? d! : null;
}

const blankList = (): SaveList => ({ slots: Array(SAVE_SLOTS).fill(null), last: null });
const saveStorage = new EncryptedSaveStorage();
let saveListCache = blankList();
let autoSaveCache: SaveEntry | null = null;

function parseStoredList(text: string | null): SaveList {
  const list = blankList();
  if (!text) return list;
  try {
    const raw = JSON.parse(text) as Partial<SaveList> | null;
    if (raw && Array.isArray(raw.slots)) {
      for (let i = 0; i < SAVE_SLOTS; i++) {
        const entry = raw.slots[i] as SaveEntry | null | undefined;
        list.slots[i] = entry && typeof entry === 'object'
          ? { ...entry, at: Number(entry.at) || Date.now() }
          : null;
      }
      list.last = Number.isInteger(raw.last) && raw.last! >= 0 && raw.last! < SAVE_SLOTS && list.slots[raw.last!] ? raw.last! : null;
    }
  } catch { /* 坏表当空表，不挡着玩 */ }
  return list;
}

async function initializeSaveStorage() {
  await encryptSaveText(''); // Fail early when Web Crypto is unavailable instead of silently saving plaintext.
  const mirrorKey = scopedKey(SAVE_KEY);
  await saveStorage.initialize([SAVE_LIST_KEY, mirrorKey, AUTO_SAVE_KEY]);
  saveListCache = parseStoredList(saveStorage.getItem(SAVE_LIST_KEY));
  if (!readSaveList().slots.some(Boolean)) {
    try {
      const legacy = validSave(JSON.parse(saveStorage.getItem(mirrorKey) ?? 'null') as SaveData | null);
      if (legacy) {
        saveListCache.slots[0] = { ...legacy, at: Date.now() };
        saveListCache.last = 0;
        await writeSaveList(saveListCache);
      }
    } catch { /* 坏的旧版单槽存档按空档处理 */ }
  }
  try {
    const entry = JSON.parse(saveStorage.getItem(AUTO_SAVE_KEY) ?? 'null') as SaveEntry | null;
    autoSaveCache = entry?.battle && validSave(entry) ? entry : null;
  } catch { autoSaveCache = null; }
  await saveStorage.flush();
  await autoBackups.initialize((entry) => entry.battle ? archiveSaveEntry(entry) : null);
}

async function writeSaveList(list: SaveList) {
  const snapshot = JSON.parse(JSON.stringify(list)) as SaveList;
  const mirrorKey = scopedKey(SAVE_KEY);
  const before = [saveStorage.getItem(SAVE_LIST_KEY), saveStorage.getItem(mirrorKey)];
  const current = snapshot.last === null ? null : snapshot.slots[snapshot.last];
  saveStorage.setItem(SAVE_LIST_KEY, JSON.stringify(snapshot));
  if (current) saveStorage.setItem(mirrorKey, JSON.stringify({ story: current.story, battle: current.battle, report: current.report, storyStage: current.storyStage }));
  else saveStorage.removeItem(mirrorKey);
  try {
    await saveStorage.flush();
    saveListCache = snapshot;
  } catch (error) {
    before.forEach((value, i) => value === null ? saveStorage.removeItem([SAVE_LIST_KEY, mirrorKey][i]!) : saveStorage.setItem([SAVE_LIST_KEY, mirrorKey][i]!, value));
    try { await saveStorage.flush(); } catch { /* best-effort restore */ }
    throw error;
  }
}

/** 读取当前页面初始化时解密并校验过的手动档缓存。 */
function readSaveList(): SaveList {
  const list = blankList();
  for (let i = 0; i < SAVE_SLOTS; i++) {
    const entry = saveListCache.slots[i];
    const valid = entry && validSave(entry);
    list.slots[i] = valid ? { ...valid, at: Number(entry!.at) || Date.now() } : null;
  }
  const last = saveListCache.last;
  list.last = last !== null && list.slots[last] ? last : null;
  return list;
}

/** 自动档只在初始化时解密；手动保存不会更改它。 */
function readAutoSave(): SaveEntry | null {
  return autoSaveCache;
}

async function writeAutoSave() {
  if (b.stage !== 'player' || b.undo) return;
  const entry = JSON.parse(JSON.stringify({ story, battle: b, report, at: Date.now() })) as SaveEntry;
  saveStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(entry));
  try {
    await saveStorage.flush();
  } catch { log('自动存档失败：浏览器存储不可用。'); return; }
  const previous = autoSaveCache;
  autoSaveCache = entry;
  if (previous && !(await autoBackups.push(previous))) log('自動檔已保存，本機備份更新失敗。');
}
const hasSaves = () => !!readAutoSave() || readSaveList().slots.some(Boolean);
const hasLoadableSaves = () => autoBackups.entries.length > 0 || hasSaves();
const saveSummary = (e: SaveEntry) => {
  const where = e.battle ? `${esc(lvOf(e.battle.level)?.name ?? e.battle.level)} · 第${esc(e.battle.round)}回合` : '出兵準備 / 劇情';
  const when = new Date(e.at).toLocaleString(currentLocale(), { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return `${where}<br><span>${esc(e.story.gold)} 金 · ${e.story.party.length} 名武將　${esc(when)}</span>`;
};

function archiveSaveEntry(entry: Record<string, unknown>): SaveEntry | null {
  const at = entry.at;
  if (typeof at !== 'number' || !Number.isSafeInteger(at) || at <= 0) return null;
  const data = { ...entry };
  delete data.at;
  const save = validSave(data as unknown as SaveData);
  return save ? { ...save, at } : null;
}

async function exportSaves() {
  try {
    await saveStorage.flush();
    const list = readSaveList();
    const archive = makeSaveArchive(CAMPAIGN.id, { slots: list.slots, last: list.last, auto: readAutoSave() });
    const cipherText = await encryptSaveText(archive);
    const blob = new Blob([cipherText], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    const name = CAMPAIGN.id.replace(/[^a-z0-9_-]+/gi, '-') || 'campaign';
    anchor.href = url;
    anchor.download = `yingjiezhuan-${name}-saves-${stamp}.yjzsave`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    showSaveNotice('加密存档已导出。');
  } catch (error) {
    showSaveNotice(error instanceof Error ? `导出失败：${error.message}` : '导出失败：浏览器存储不可用。');
  }
}

async function importSaves(file: File, overwriteConfirmed = false) {
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error('存档文件不能超过 10 MB。');
    const fileText = await file.text();
    const archiveText = isEncryptedSaveText(fileText) ? await decryptSaveText(fileText) : fileText;
    const archive = parseSaveArchive<SaveEntry>(archiveText, CAMPAIGN.id, archiveSaveEntry);
    if (archive.auto && !archive.auto.battle) throw new Error('自动档缺少有效的战斗进度。');
    const wasOpen = saveListEl()?.hidden === false;
    const previousMode = saveMode;
    if (hasSaves() && !overwriteConfirmed) {
      closeSaveList();
      const replace = await confirmBox('导入存档会覆盖当前手动档和自动档，继续吗？');
      if (!replace) {
        if (wasOpen) openSaveList(previousMode);
        return;
      }
    }

    const keys = [SAVE_LIST_KEY, scopedKey(SAVE_KEY), AUTO_SAVE_KEY];
    const previous = keys.map((key) => saveStorage.getItem(key));
    const oldAuto = autoSaveCache;
    try {
      await writeSaveList({ slots: archive.slots, last: archive.last });
      if (archive.auto) saveStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(archive.auto));
      else saveStorage.removeItem(AUTO_SAVE_KEY);
      await saveStorage.flush();
      autoSaveCache = archive.auto;
    } catch (error) {
      keys.forEach((key, i) => previous[i] === null ? saveStorage.removeItem(key) : saveStorage.setItem(key, previous[i]!));
      autoSaveCache = oldAuto;
      try { await saveStorage.flush(); } catch { /* best-effort restore */ }
      saveListCache = parseStoredList(previous[0]);
      throw error;
    }
    if (wasOpen) openSaveList(previousMode);
    showSaveNotice('加密存档已导入。');
    log('已导入存档文件。');
  } catch (error) {
    showSaveNotice(error instanceof Error ? `导入失败：${error.message}` : '导入失败：文件内容无效。');
  }
}

/** 战斗档保存战况，营地和房间档同时保存流程与舞台。 */
function currentSaveData(): SaveData | null {
  if (mode === 'over') return null;
  if (mode === 'idle' && b.stage === 'player' && !b.undo) return { story, battle: b, report };
  const step = currentStep(CAMPAIGN, story);
  if (step?.t !== 'camp' && step?.t !== 'room') return null;
  if (roomBusy && !$('screen').querySelector('.camp')) return null;
  return { story, storyStage: {
    section: stageSection, line: stageLine, camera: { ...storyCamera }, scene: stageScript.snapshot(),
  } };
}
async function writeSlot(i: number): Promise<boolean> {
  if (!Number.isInteger(i) || i < 0 || i >= SAVE_SLOTS) return false;
  const data = currentSaveData();
  if (!data) return false;
  try {
    const list = readSaveList();
    list.slots[i] = { ...data, at: Date.now() };
    list.last = i;
    await writeSaveList(list);
    log(`已存入檔${SLOT_NAMES[i]}。`);
    return true;
  } catch (error) {
    log(error instanceof Error ? `存档失败：${error.message}` : '存档失败：浏览器本地存储不可用。');
    return false;
  }
}
let saveNoticeTimer = 0;
function showSaveNotice(text: string) {
  clearTimeout(saveNoticeTimer);
  const el = $('save-notice');
  el.textContent = text;
  el.classList.toggle('battle-notice', $('screen').hidden && saveListEl()?.hidden !== false);
  el.hidden = false;
  const duration = currentLocale() === 'vi-VN' ? Math.min(6500, Math.max(2000, convert(text).length * 45)) : 1800;
  saveNoticeTimer = window.setTimeout(() => { el.hidden = true; }, duration);
}

async function quickSave() {
  if (answer || saveListEl()?.hidden === false) return;
  if (!currentSaveData()) return showSaveNotice('当前状态暂不可存档。');
  showSaveNotice(await writeSlot(0) ? '已快速存入檔一。' : '存档失败，请检查浏览器本地存储。');
}

async function deleteSlot(i: number) {
  if (!Number.isInteger(i) || i < 0 || i >= SAVE_SLOTS) return false;
  try {
    const list = readSaveList();
    list.slots[i] = null;
    if (list.last === i) { const next = list.slots.findIndex(Boolean); list.last = next < 0 ? null : next; }
    await writeSaveList(list);
    log(`已刪除檔${SLOT_NAMES[i]}。`);
    return true;
  } catch { log('删除失败：浏览器本地存储不可用。'); return false; }
}
let preparingStages = false, stagesReady = false;
async function prepareStages(button: HTMLButtonElement) {
  if (preparingStages) return false;
  preparingStages = true;
  button.disabled = true;
  const label = button.textContent;
  button.textContent = '加载中…';
  try {
    await ensureStages();
    stagesReady = true;
    return button.isConnected && !button.closest('[hidden]');
  } catch {
    showSaveNotice('场景加载失败，进度已保留。请检查网络后刷新重试。');
    return false;
  } finally {
    preparingStages = false;
    button.disabled = false;
    button.textContent = label;
  }
}
async function loadSlot(entry: SaveEntry | null, button: HTMLButtonElement) {
  if (!entry || (!stagesReady && !(await prepareStages(button)))) return;
  const d = validSave(JSON.parse(JSON.stringify(entry)));
  if (!d) return showSaveNotice('没有可用的存档。');
  closeSaveList();
  if (d.battle) {
    storyRun++;
    const previousRoom = roomDone; roomDone = null; previousRoom?.();
    answer = null; $('talk').hidden = true;
  }
  story = d.story;
  if (d.battle) { begin(d.battle, undefined, d.report); log('已读档。'); }
  else {
    $('screen').hidden = true;
    $('screen').onclick = null;
    if (!restoreSavedStoryStage(d.storyStage)) rebuildStoryStage();
    void playStory(currentStep(CAMPAIGN, story));
  }
}

// ---- 存档列表：独立浮层，不占 #screen（剧情 / 章节横幅还在用它的点击） ----
let saveMode: 'save' | 'load' = 'load';
let pendingDelete: number | null = null;
const saveListEl = () => document.getElementById('save-list');

function renderSaveList() {
  const el = saveListEl();
  if (!el) return;
  const list = readSaveList();
  const canSave = !!currentSaveData();
  const auto = readAutoSave();
  const hasExport = !!auto || list.slots.some(Boolean);
  const autoRow = `<div class="save-slot auto-slot${auto ? '' : ' empty'}"><span class="slot-no">自动</span>` +
    `<span class="slot-info">${auto ? saveSummary(auto) : '— 尚无自动存档 —'}<br><span>每回合开始自动更新 · 不可手动覆盖或删除</span></span>` +
    `<button class="btn" data-slot="auto" data-act="read"${auto ? '' : ' disabled'}>读取</button></div>`;
  const backups = saveMode === 'load' ? autoBackups.entries : [];
  const backupRows = backups.length ? `<details class="auto-backups"${hasExport ? '' : ' open'}><summary class="btn">自動檔備份（${backups.length}）· 僅限本機</summary>` +
    backups.map((entry, i) => `<div class="row"><span class="slot-no">備份 ${i + 1}</span>` +
      `<span class="slot-info" id="backup-info-${i}">${saveSummary(entry)}</span>` +
      `<button class="btn" data-act="read-backup" data-backup="${i}" aria-label="讀取自動檔備份${SLOT_NAMES[i]}" aria-describedby="backup-info-${i}">讀取</button></div>`).join('') +
    '</details>' : '';
  const hint = saveMode === 'save' ? (canSave ? '選一個檔位寫入（已有存檔會被覆蓋）' : '当前状态暂不可存档。') : hasExport ? '選一個檔位讀取'
    : hasLoadableSaves() ? '可從本機備份恢復進度' : '暫無存檔，可匯入存檔檔案';
  el.innerHTML = `<div class="card saves"><h1>${saveMode === 'save' ? '存檔' : '讀取存檔'}</h1>` +
    `<p class="sub">${hint}　${SAVE_SLOTS} 个手动档 + 1 个自动档</p>` +
    `<div class="save-body"><div class="save-slots">${autoRow}${backupRows}${list.slots.map((e, i) => {
      const del = pendingDelete === i;
      return `<div class="save-slot${e ? '' : ' empty'}"><span class="slot-no">檔 ${SLOT_NAMES[i]}</span>` +
        `<span class="slot-info">${e ? saveSummary(e) : '— 空 —'}</span>` +
        (saveMode === 'save'
          ? `<button class="btn" data-slot="${i}" data-act="write"${canSave ? '' : ' disabled'}>${e ? '覆蓋' : '存檔'}</button>`
          : `<button class="btn" data-slot="${i}" data-act="read"${e ? '' : ' disabled'}>讀取</button>`) +
        (e ? `<button class="btn del${del ? ' sure' : ''}" data-slot="${i}" data-act="delete">${del ? '確認刪除' : '刪除'}</button>` : '') +
        '</div>';
    }).join('')}</div>` +
    '<p class="archive-note">本地与备份文件均以 AES-GCM 加密，无需密码；密钥随游戏程序公开，主要避免直接阅读 JSON，不能防止主动解密或篡改。旧版 JSON 备份仍可导入；不同剧本的存档不能互换。</p></div>' +
    '<input class="archive-file" type="file" accept=".yjzsave,.json,application/json" aria-label="选择存档文件">' +
    '<div class="row end archive-actions"><button class="btn" data-act="export"' + (hasExport ? '' : ' disabled') + '>导出存档</button>' +
    '<button class="btn" data-act="import">导入存档</button><button class="btn" data-act="close">返回</button></div></div>';
  for (const btn of el.querySelectorAll<HTMLButtonElement>('[data-act="read-backup"]')) {
    btn.onclick = () => void loadSlot(backups[Number(btn.dataset.backup)], btn);
  }
  const fileInput = el.querySelector<HTMLInputElement>('.archive-file');
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) void importSaves(file);
  });
}
function closeSaveList() { const el = saveListEl(); if (el) el.hidden = true; }
function openSaveList(use: 'save' | 'load') {
  saveMode = use;
  pendingDelete = null;
  let el = saveListEl();
  if (!el) {
    // 浮层挂在舞台里才跟着等比缩放；万一舞台节点不在（旧页面缓存、被外部脚本挪走），
    // 退到 body 也不能让整个读档入口直接抛错、画面一动不动。
    const host = document.getElementById('stage') ?? document.body;
    if (!host) return;
    if (host === document.body) console.warn('[save] 找不到 #stage，存档浮层挂到 body');
    el = document.createElement('div');
    el.id = 'save-list';
    host.appendChild(el);
    // 展開備份的 Enter 鍵不應同時觸發戰場結束回合。
    el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    el.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      const i = Number(btn.dataset.slot);
      if (act === 'close') return closeSaveList();
      if (act === 'export') return exportSaves();
      if (act === 'import') return btn.closest<HTMLElement>('#save-list')?.querySelector<HTMLInputElement>('.archive-file')?.click();
      if (act === 'delete') {
        if (pendingDelete !== i) { pendingDelete = i; return renderSaveList(); }
        void deleteSlot(i).then(() => { pendingDelete = null; renderSaveList(); }); return;
      }
      if (act === 'write') { void writeSlot(i).then((ok) => { if (ok) closeSaveList(); }); return; }
      if (act === 'read') return void loadSlot(btn.dataset.slot === 'auto' ? readAutoSave() : readSaveList().slots[i], btn);
    });
  }
  el.hidden = false;
  renderSaveList();
}

const battleUnitSizeControl = $('battle-unit-size') as HTMLSelectElement;
const battleAttackRateControl = $('battle-attack-rate') as HTMLSelectElement;
const battleHpPlacementControl = $('battle-hp-placement') as HTMLSelectElement;
battleAttackRateControl.addEventListener('change', () => {
  preferredBattleAttackRate = battleAttackRate(battleAttackRateControl.value);
  try { localStorage.setItem(BATTLE_ATTACK_RATE_KEY, String(preferredBattleAttackRate)); } catch { /* 本次仍生效 */ }
  scene?.setBattleAttackRate(preferredBattleAttackRate);
});
battleHpPlacementControl.addEventListener('change', () => {
  preferredBattleHpPlacement = battleHpPlacement(battleHpPlacementControl.value);
  try { localStorage.setItem(BATTLE_HP_PLACEMENT_KEY, preferredBattleHpPlacement); } catch { /* 本次仍生效 */ }
  scene?.setBattleHpPlacement(preferredBattleHpPlacement);
});
battleUnitSizeControl.addEventListener('change', () => {
  preferredBattleUnitSize = battleUnitSize(battleUnitSizeControl.value);
  try { localStorage.setItem(BATTLE_UNIT_SCALE_KEY, String(preferredBattleUnitSize)); } catch { /* 本次仍生效 */ }
  scene?.setBattleUnitSize(preferredBattleUnitSize);
});
const webDavSettingsKey = `yjz.webdav.${CAMPAIGN.id}`;
const webDavDirectory = $('webdav-url') as HTMLInputElement;
const webDavUsername = $('webdav-username') as HTMLInputElement;
const webDavPassword = $('webdav-password') as HTMLInputElement;
const webDavUpload = $('webdav-upload') as HTMLButtonElement;
const webDavDownload = $('webdav-download') as HTMLButtonElement;
const webDavStatus = $('more-status');
const webDavPath = $('webdav-path');
const webDavRemember = $('webdav-remember') as HTMLInputElement;
const webDavForget = $('webdav-forget') as HTMLButtonElement;
const webDavCredentialNote = $('webdav-credential-note');
let webDavSaved = false;
let webDavCredentialEpoch = 0;
let webDavUploadArmed = false;
let pendingWebDavArchive: string | null = null;
let webDavBusy = false;

function updateWebDavPath() {
  try {
    const archiveUrl = new URL(webDavArchiveUrl(webDavDirectory.value.trim(), CAMPAIGN.id));
    webDavPath.textContent = `同步文件：${archiveUrl.pathname.split('/').pop()}`;
  } catch { webDavPath.textContent = `同步文件：按当前剧本自动命名`; }
}
function resetWebDavConfirmation() {
  webDavUploadArmed = false;
  pendingWebDavArchive = null;
  webDavUpload.textContent = '上传并覆盖云端存档';
  webDavDownload.textContent = '下载并导入存档';
}
function syncWebDavButtons() {
  webDavUpload.disabled = webDavBusy || !hasSaves();
  webDavDownload.disabled = webDavBusy;
  for (const input of [webDavDirectory, webDavUsername, webDavPassword, webDavRemember, webDavForget]) {
    input.disabled = webDavBusy;
  }
}
function rememberWebDavSettings() {
  try { localStorage.setItem(webDavSettingsKey, JSON.stringify({ url: webDavDirectory.value, username: webDavUsername.value })); }
  catch { /* 同步设置只是偏好，不能因浏览器存储不可用而阻止请求。 */ }
}
async function refreshWebDavCredential(reset = false): Promise<void> {
  const epoch = ++webDavCredentialEpoch;
  if (reset) {
    webDavSaved = false;
    webDavRemember.checked = false;
    webDavForget.hidden = true;
    $('webdav-remember-box').hidden = true;
    webDavCredentialNote.textContent = '';
  }
  const username = webDavUsername.value.trim();
  let url = '';
  try { url = webDavArchiveUrl(webDavDirectory.value.trim(), CAMPAIGN.id); } catch { /* Show capability without a saved account. */ }
  const state = await webDavCredentialState(url && username && !username.includes(':') ? url : '', username)
    .catch(() => ({ storage: 'none' as const, saved: false }));
  if (epoch !== webDavCredentialEpoch || !moreDialog.open) return;
  const enabled = state.storage !== 'none';
  const canCheck = enabled && !!url && !!username && !username.includes(':');
  $('webdav-remember-box').hidden = !canCheck;
  $('webdav-remember-label').textContent = state.storage === 'session' ? '在当前标签页暂记密码' : '在这台设备记住密码';
  webDavSaved = canCheck && state.saved;
  if (webDavSaved) webDavRemember.checked = true;
  webDavForget.hidden = !webDavSaved;
  webDavCredentialNote.textContent = state.storage === 'session'
    ? webDavSaved ? '此标签页已暂记，密码留空即可。刷新或关闭标签页会清除。' : '网页版只能在此标签页暂记，刷新或关闭后需重新输入。'
    : state.storage === 'native'
      ? webDavSaved ? '已记住此目录和账号的密码，密码留空即可。修改时输入新密码，再同步一次。' : '勾选后，成功同步才会把密码保存在这台设备。'
      : '当前版本不能记住密码，只在这次窗口打开期间使用。';
}
function webDavError(error: unknown): string {
  const message = error instanceof Error ? error.message : '未知错误。';
  return error instanceof TypeError && !window.__yjzAndroidApp && !window.DesktopWebDav
    ? `${message} 网页端请确认 WebDAV 服务器已允许当前网站跨域访问（CORS）。`
    : message;
}

const gameLocaleControl = $('game-locale') as HTMLSelectElement;
gameLocaleControl.addEventListener('change', () => {
  const value = gameLocaleControl.value;
  if (value !== 'hans' && value !== 'hant' && value !== 'vi') return;
  setScript(value); refreshScript(); syncScriptButton(); fit();
  playSfx('confirm', 0.75);
});

function openMore() {
  gameLocaleControl.value = currentScript();
  battleUnitSizeControl.value = String(preferredBattleUnitSize);
  battleAttackRateControl.value = String(preferredBattleAttackRate);
  battleHpPlacementControl.value = preferredBattleHpPlacement;
  moreDialog.classList.toggle('more-live-battle', $('screen').hidden === true);
  try {
    const saved = JSON.parse(localStorage.getItem(webDavSettingsKey) ?? '{}') as { url?: unknown; username?: unknown };
    webDavDirectory.value = typeof saved.url === 'string' ? saved.url : '';
    webDavUsername.value = typeof saved.username === 'string' ? saved.username : '';
  } catch { webDavDirectory.value = webDavUsername.value = ''; }
  webDavPassword.value = '';
  webDavStatus.textContent = '';
  resetWebDavConfirmation();
  updateWebDavPath();
  syncWebDavButtons();
  if (!moreDialog.open) moreDialog.showModal();
  void refreshWebDavCredential(true);
}

function readWebDavForm() {
  const url = webDavArchiveUrl(webDavDirectory.value.trim(), CAMPAIGN.id);
  const username = webDavUsername.value.trim();
  const password = webDavPassword.value;
  if (username.includes(':') || (!username && password) || (username && !password && !webDavSaved)) {
    throw new Error('请填写用户名和密码；已记住的密码可留空，用户名不能包含冒号。');
  }
  rememberWebDavSettings();
  return { url, username, password, remember: !$('webdav-remember-box').hidden && webDavRemember.checked };
}

async function uploadWebDavArchive() {
  try {
    const config = readWebDavForm();
    webDavBusy = true;
    syncWebDavButtons();
    webDavStatus.textContent = '正在加密并上传…';
    await saveStorage.flush();
    const list = readSaveList();
    const archive = makeSaveArchive(CAMPAIGN.id, { slots: list.slots, last: list.last, auto: readAutoSave() });
    const encrypted = await encryptSaveText(archive);
    let warning = '';
    await requestWebDav('PUT', config.url, config.username, config.password, encrypted,
      { remember: config.remember, onWarning: message => { warning = message; } });
    await refreshWebDavCredential();
    if (webDavSaved && config.remember && !warning) webDavPassword.value = '';
    webDavStatus.textContent = '已上传；云端同名存档已覆盖。' + warning;
  } catch (error) { webDavStatus.textContent = webDavError(error); }
  finally { webDavBusy = false; syncWebDavButtons(); }
}

webDavUpload.addEventListener('click', () => {
  if (!webDavUploadArmed) {
    try { readWebDavForm(); }
    catch (error) { webDavStatus.textContent = webDavError(error); return; }
    webDavUploadArmed = true;
    webDavUpload.textContent = '确认上传并覆盖';
    webDavStatus.textContent = '上传会覆盖服务器上的同名云端存档，请再次确认。';
    return;
  }
  resetWebDavConfirmation();
  void uploadWebDavArchive();
});

webDavDownload.addEventListener('click', async () => {
  if (webDavBusy) return;
  if (pendingWebDavArchive !== null) {
    const encrypted = pendingWebDavArchive;
    webDavBusy = true;
    syncWebDavButtons();
    moreDialog.close();
    await importSaves(new File([encrypted], `yingjiezhuan-${CAMPAIGN.id}-saves.yjzsave`), true);
    webDavBusy = false;
    syncWebDavButtons();
    return;
  }
  try {
    const config = readWebDavForm();
    webDavBusy = true;
    syncWebDavButtons();
    webDavStatus.textContent = '正在下载…';
    let warning = '';
    const encrypted = await requestWebDav('GET', config.url, config.username, config.password, '',
      { remember: config.remember, onWarning: message => { warning = message; } });
    await refreshWebDavCredential();
    if (webDavSaved && config.remember && !warning) webDavPassword.value = '';
    if (!isEncryptedSaveText(encrypted)) throw new Error('云端文件不是受支持的加密存档。');
    if (hasSaves() || warning) {
      pendingWebDavArchive = encrypted;
      webDavDownload.textContent = '确认覆盖并导入';
      webDavStatus.textContent = '云端存档已取得；确认后会替换本机全部手动档和自动档。' + warning;
      return;
    }
    moreDialog.close();
    await importSaves(new File([encrypted], `yingjiezhuan-${CAMPAIGN.id}-saves.yjzsave`), true);
  } catch (error) { webDavStatus.textContent = webDavError(error); }
  finally { webDavBusy = false; syncWebDavButtons(); }
});

for (const input of [webDavDirectory, webDavUsername, webDavPassword]) {
  input.addEventListener('input', () => {
    resetWebDavConfirmation();
    webDavStatus.textContent = '';
    updateWebDavPath();
    syncWebDavButtons();
    if (input !== webDavPassword) {
      // Never submit a typed password from the previous endpoint/account.
      webDavPassword.value = '';
      rememberWebDavSettings();
      void refreshWebDavCredential(true);
    }
  });
}
webDavRemember.addEventListener('change', resetWebDavConfirmation);
webDavForget.addEventListener('click', async () => {
  if (webDavBusy || !webDavSaved) return;
  resetWebDavConfirmation();
  webDavBusy = true;
  syncWebDavButtons();
  try {
    const url = webDavArchiveUrl(webDavDirectory.value.trim(), CAMPAIGN.id);
    if (!await forgetWebDavCredential(url, webDavUsername.value.trim())) throw new Error('暂时无法清除密码，请重试。');
    webDavPassword.value = '';
    await refreshWebDavCredential(true);
    webDavStatus.textContent = '已清除此目录和账号的密码，地址和存档仍保留。';
  } catch (error) { webDavStatus.textContent = webDavError(error); }
  finally { webDavBusy = false; syncWebDavButtons(); }
});
moreDialog.addEventListener('keydown', (event) => event.stopPropagation());
moreDialog.addEventListener('click', (event) => {
  if (event.target === moreDialog) moreDialog.close();
});
moreDialog.addEventListener('close', () => {
  ++webDavCredentialEpoch;
  webDavPassword.value = '';
  resetWebDavConfirmation();
  try { rememberWebDavSettings(); } catch { /* 配置只是偏好，存储不可用时不阻挡退出 */ }
});

// ---------------------------------------------------------------- 修改器 ----
/** 舞台左上角的热区（舞台坐标）：在这里连点三下打开密码框。 */
const TRAINER_ZONE = 44;
/** 三下之间允许的最长间隔。 */
const TRAINER_TAP_MS = 1400;
let taps: number[] = [];
let gateOpen = false;
let trainerOpen = false;
let guideOpen = false;
/** 营地的重画回调：修改器改完数值后让营地跟着刷新（不在营地时为空）。 */
let uiRefresh: (() => void) | null = null;

/** 左上角热区里的三下点击。挂在 document 捕获阶段，不挡战场本身的点击。 */
document.addEventListener('pointerdown', (e) => {
  if (gateOpen || trainerOpen || moreDialog.open || isSupportOpen() || modePicker.open || skillBooksDialog.open || unitSkillDialog.open || unitDetailDialog.open || reportDialog.open) return;
  const r = $('stage').getBoundingClientRect();
  if (!r.width) return;
  const s = parseFloat(getComputedStyle($('stage')).getPropertyValue('--stage-scale')) || r.width / 640;
  const x = (e.clientX - r.left) / s;
  const y = (e.clientY - r.top) / s;
  if (x < 0 || y < 0 || x > TRAINER_ZONE || y > TRAINER_ZONE) return;
  const now = performance.now();
  taps = taps.filter((t) => now - t < TRAINER_TAP_MS);
  taps.push(now);
  if (taps.length < 3) return;
  taps = [];
  openGate();
}, true);

function openGate() {
  gateOpen = true;
  const el = $('gate');
  el.innerHTML = '<div class="card gate"><h1>修改器</h1><p class="sub">請輸入密碼</p>' +
    '<input id="gate-pass" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="密碼">' +
    '<p class="err"></p><div class="row"><button class="btn" data-gate="ok">確定</button>' +
    '<button class="btn" data-gate="no">取消</button></div></div>';
  el.hidden = false;
  const card = el.querySelector('.card') as HTMLElement;
  const input = el.querySelector('#gate-pass') as HTMLInputElement;
  const err = el.querySelector('.err') as HTMLElement;
  const submit = () => {
    if (input.value.trim() !== TRAINER_PASSWORD) {
      err.textContent = '密碼不對。';
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
      input.select();
      return;
    }
    closeGate();
    openTrainer();
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      submit();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      closeGate();
    }
  });
  el.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-gate]');
    if (!btn) return;
    if (btn.dataset.gate === 'ok') submit();
    else closeGate();
  };
  input.focus();
}

function closeGate() {
  gateOpen = false;
  const el = $('gate');
  el.hidden = true;
  el.innerHTML = '';
  el.onclick = null;
}

function openTrainer() {
  trainerOpen = true;
  renderTrainer();
  $('trainer').hidden = false;
}

function closeTrainer() {
  trainerOpen = false;
  const el = $('trainer');
  el.hidden = true;
  el.innerHTML = '';
  el.onclick = null;
  el.onchange = null;
  uiRefresh?.();
}

/** 修改器里的道具分组：兵器 / 防具 / 马 / 其他（消耗品、书、玉璽）。 */
function trainerItems(): [string, number[]][] {
  const groups: Record<string, number[]> = { 兵器: [], 防具: [], 馬: [], 其他道具: [] };
  for (const [k, s] of Object.entries(ITEM_SPEC)) {
    const id = Number(k);
    const key = s.kind === 'weapon' ? '兵器' : s.kind === 'armor' ? '防具'
      : s.kind === 'accessory' && s.move > 0 ? '馬' : '其他道具';
    groups[key].push(id);
  }
  return Object.entries(groups).map(([k, v]) => [k, v.sort((a, b) => a - b)]);
}

/** 改完一名武将后，战场上的同一支部队跟着变（等级、兵种、道具，兵力与策略值补满）。 */
function syncBattleUnit(id: string) {
  const r = story.roster[id];
  if (!r || !b?.units) return;
  for (const u of b.units) if (u.key === id && friendly(u.slot) && (!r.trainerCopy || u.trainerCopy)) syncUnit(u, r);
}

function syncBattleStats(id: string) {
  const r = story.roster[id];
  if (!r || !b?.units) return;
  for (const u of b.units) if (u.key === id && friendly(u.slot) && (!r.trainerCopy || u.trainerCopy)) {
    u.lead = r.lead ?? u.lead;
    u.str = r.str ?? u.str;
    u.int = r.int ?? u.int;
  }
}

/** 数值改完：营地重画、战场信息栏重画、棋子按新兵种重绘。 */
function syncAfterTrainer() {
  uiRefresh?.();
  if (mode !== 'over' && b?.units?.length) {
    renderTurn();
    renderUnit(shown);
    scene?.sync();
  }
}

let trainerSkillId: SkillId = 'critical';
let trainerSkillMember = '';
function renderTrainerSkills(party: string[], battle?: Battle) {
  if (combatMode !== 'special' || story.pc < 0) return '';
  const rosterId = party.includes(trainerSkillMember) ? trainerSkillMember : party[0] ?? '';
  trainerSkillMember = rosterId;
  const target = trainerSkillLearner(story, rosterId, battle);
  const picked = trainerSkillId, skill = PASSIVE_SKILLS[picked];
  const paused = !!battle && (mode !== 'idle' || battle.stage !== 'player');
  const count = story.skillBooks?.[picked] ?? 0;
  const own = target?.learnedSkills.includes(picked) ?? false;
  const innate = target ? defaultSkillsFor(target).includes(picked) : false;
  const why = paused ? '等我军待命后再修改。' : !target ? '尚无可编辑的我军武将。' :
    innate ? '这是武将天赋，不能覆盖或移除。' : own ? '已研习；取消研习可腾出一个名额。' :
    target.learnedSkills.length >= MAX_LEARNED_SKILLS ? '已达到研习上限。' : !canLearnSkill(target, picked) ? '当前武将不能研习此技能。' : '';
  return '<details class="tr-skills"><summary>技能书与被动技能</summary>' +
    '<div class="tr-skills-body"><label for="tr-skill-id">选择技能</label>' +
    `<select id="tr-skill-id">${SKILL_IDS.map((id) => `<option value="${id}"${id === picked ? ' selected' : ''}>${esc(PASSIVE_SKILLS[id].name)}</option>`).join('')}</select>` +
    `<p class="tr-skill-desc">${skill.playerOnly ? '<strong>我军限定</strong>　' : ''}${esc(skill.description)}</p>` +
    '<div class="tr-skill-line"><label for="tr-skill-count">书库数量</label>' +
    `<input id="tr-skill-count" type="number" inputmode="numeric" min="0" max="${MAX_BOOK_STACK}" value="${count}">` +
    `<button class="btn" data-tr="skill-count"${paused ? ' disabled' : ''}>设置数量</button></div>` +
    '<div class="tr-skill-line"><label for="tr-skill-officer">我军武将</label>' +
    `<select id="tr-skill-officer"${party.length ? '' : ' disabled'}>${party.map((id) => `<option value="${esc(id)}"${id === rosterId ? ' selected' : ''}>${esc(officers[id].name)}</option>`).join('')}</select></div>` +
    `<p class="tr-skill-note">${target ? `已研习 ${target.learnedSkills.length}/${MAX_LEARNED_SKILLS}，天赋不占名额。` : ''}${esc(why)}</p>` +
    '<div class="tr-acts">' +
    `<button class="btn" data-tr="skill-grant"${paused || !target || !canLearnSkill(target, picked) ? ' disabled' : ''}>加入已学</button>` +
    `<button class="btn" data-tr="skill-forget"${paused || !own ? ' disabled' : ''}>取消研习</button></div>` +
    '<p class="tr-skill-note">只改我军或公共技能书库，不消耗书和军资，不改变兵力、策略值或其他修改器数值。</p>' +
    '<p class="tr-skill-feedback" role="status"></p>' + (target ? passiveDetails(combatMode, target) : '') + '</div></details>';
}
function renderTrainer(notice = '') {
  if (!trainerOpen) return;
  const el = $('trainer');
  // 重画时留住滚动位置：武将多的时候列表很长，点一次「一鍵裝備」不该跳回顶部
  const oldCard = el.querySelector('.card.trainer') as HTMLElement | null;
  const oldList = el.querySelector('.tr-officers') as HTMLElement | null;
  const [cardTop, listTop] = [oldCard?.scrollTop ?? 0, oldList?.scrollTop ?? 0];
  const skillPanelOpen = el.querySelector<HTMLDetailsElement>('.tr-skills')?.open ?? false;
  const party = story.party.filter((id) => officers[id]);
  const clsOptions = (cur: number) => TB.classNames.map((n, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const rows = party.map((id) => {
    const o = officers[id];
    const r = (story.roster[id] ??= blank(id));
    return `<div class="tr-row"><b>${esc(o.name)}</b>` +
      `<label>Lv<input type="number" min="1" max="99" value="${r.level}" data-lv="${id}"></label>` +
      `<label>經驗<input type="number" min="0" max="99" value="${r.exp}" data-exp="${id}"></label>` +
      `<select data-cls="${id}" aria-label="兵種">${clsOptions(r.cls ?? o.cls)}</select>` +
      `<button class="btn" data-equip="${id}" title="兵器 / 防具 / 馬取最強，並補一件玉璽">一鍵裝備</button></div>`;
  }).join('') || '<p class="note">先開始遊戲或讀取存檔，才有武將可改。</p>';
  const options = trainerItems().map(([label, list]) => `<optgroup label="${label}">` +
    list.map((id) => `<option value="${id}">${esc(itemName(id))}${itemEffect(id) ? `（${esc(itemEffect(id))}）` : ''}</option>`).join('') +
    '</optgroup>').join('');
  const counts = new Map<number, number>();
  for (const id of story.bag) counts.set(id, (counts.get(id) ?? 0) + 1);
  const bag = counts.size ? [...counts].map(([id, n]) => `${esc(itemName(id))}×${n}`).join('　') : '（空）';
  // 「我軍補滿」只在真的站在战场上时给：营地、剧情、结算画面背后也挂着一场背景战，不能算
  const fighting = !!b?.units?.length && isFighting(b.stage) && $('screen').hidden;
  const canRecruit = story.pc >= 0 && (!fighting || mode === 'idle' && b.stage === 'player');
  const recruits = Object.entries(officers).filter(([id]) => !story.party.includes(id));
  el.innerHTML = '<div class="card trainer"><div class="tr-head"><h1>修改器</h1>' +
    '<button class="btn tr-x" data-tr="close" aria-label="關閉">✕</button></div>' +
    `<h2>軍資</h2><div class="tr-gold"><input id="tr-gold" type="number" min="0" max="9999999" value="${story.gold}"> 金` +
    '<button class="btn" data-gold="1000">＋1000</button><button class="btn" data-gold="10000">＋10000</button>' +
    '<button class="btn" data-gold="0">歸零</button></div>' +
    '<h2>加入武將</h2><div class="tr-give"><select id="tr-recruit" aria-label="選擇加入我方的武將">' +
    recruits.map(([id, o]) => `<option value="${id}">${esc(o.name)}</option>`).join('') +
    `</select><button class="btn" data-tr="recruit"${canRecruit && recruits.length ? '' : ' disabled'}>複製到我方</button></div>` +
    `<p class="note" role="status">${esc(notice || (!recruits.length ? '所有武將均已在我方隊伍中。' : canRecruit ? '保留原武將；有空位時立即登場，並可存檔、編成出陣。' : fighting ? '請在我軍待命時加入武將。' : '開始遊戲或讀取存檔後可加入武將。'))}</p>` +
    `<h2>武將（${party.length}）</h2><div class="tr-officers">${rows}</div>` +
    '<div class="tr-acts"><button class="btn" data-tr="equip-all" title="每人兵器 / 防具 / 馬取最強，並各補一件玉璽">全隊一鍵裝備</button>' +
    '<button class="btn" data-tr="stats-all" title="武力、智力、統率全部設為 100">全隊三項能力 100</button>' +
    '<button class="btn" data-tr="level-all">全隊 +10 級</button>' +
    (fighting ? '<button class="btn" data-tr="heal">我軍補滿</button>' : '') + '</div>' +
    `<h2>道具</h2><div class="tr-give"><select id="tr-item">${options}</select>` +
    '<input id="tr-count" type="number" min="1" max="99" value="1"><button class="btn" data-tr="give">放入包袱</button></div>' +
    '<div class="tr-acts"><button class="btn" data-tr="give-all">全部道具各 1</button>' +
    '<button class="btn" data-tr="give-consum">消耗品各 10</button>' +
    '<button class="btn" data-tr="clear-bag">清空包袱</button></div>' +
    `<p class="tr-bag">包袱：${bag}</p>` +
    renderTrainerSkills(party, fighting ? b : undefined) +
    '<p class="note">左上角連點三下再開（密碼 1122）。改動立刻生效，存檔時一併寫入。</p></div>';
  const newCard = el.querySelector('.card.trainer') as HTMLElement | null;
  const newList = el.querySelector('.tr-officers') as HTMLElement | null;
  const skillPanel = el.querySelector<HTMLDetailsElement>('.tr-skills');
  if (skillPanel) skillPanel.open = skillPanelOpen;
  if (newCard) newCard.scrollTop = cardTop;
  if (newList) newList.scrollTop = listTop;
  el.onchange = (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.id === 'tr-skill-id' || t.id === 'tr-skill-officer') {
      if (combatMode !== 'special') return;
      if (t.id === 'tr-skill-id' && isSkillId(t.value)) trainerSkillId = t.value;
      if (t.id === 'tr-skill-officer' && party.includes(t.value)) trainerSkillMember = t.value;
      renderTrainer();
      el.querySelector<HTMLElement>(`#${t.id}`)?.focus({ preventScroll: true });
      return;
    }
    const id = t.dataset.lv ?? t.dataset.exp ?? t.dataset.cls;
    if (id) {
      const r = (story.roster[id] ??= blank(id));
      if (t.dataset.lv) r.level = clampLevel(Number(t.value));
      else if (t.dataset.exp) r.exp = clampExp(Number(t.value));
      else r.cls = Math.max(0, Math.min(TB.classNames.length - 1, Number(t.value)));
      t.value = String(t.dataset.lv ? r.level : t.dataset.exp ? r.exp : r.cls);
      syncBattleUnit(id);
      syncAfterTrainer();
      return;
    }
    if (t.id === 'tr-gold') {
      story.gold = clampGold(Number(t.value));
      t.value = String(story.gold);
      syncAfterTrainer();
    }
  };
  el.onclick = async (ev) => {
    const t = ev.target as HTMLElement;
    const tr = t.closest<HTMLElement>('[data-tr]')?.dataset.tr;
    const equip = t.closest<HTMLElement>('[data-equip]')?.dataset.equip;
    const gold = t.closest<HTMLElement>('[data-gold]')?.dataset.gold;
    if (equip) {
      const r = (story.roster[equip] ??= blank(equip));
      r.items = equipBest(r.items, story.bag);
      syncBattleUnit(equip);
      syncAfterTrainer();
      renderTrainer();
      (el.querySelector(`[data-equip="${equip}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
      return;
    }
    if (gold !== undefined) {
      story.gold = gold === '0' ? 0 : clampGold(story.gold + Number(gold));
      syncAfterTrainer();
      renderTrainer();
      return;
    }
    if (!tr) return;
    if (tr === 'close') return closeTrainer();
    if (tr === 'skill-count' || tr === 'skill-grant' || tr === 'skill-forget') {
      if (combatMode !== 'special' || story.pc < 0 || (fighting && (mode !== 'idle' || b.stage !== 'player'))) return;
      const id = trainerSkillId, skill = PASSIVE_SKILLS[id];
      const input = el.querySelector<HTMLInputElement>('#tr-skill-count');
      const changed = tr === 'skill-count'
        ? !!input && setTrainerSkillBook(combatMode, story, id, input.valueAsNumber)
        : editTrainerSkill(combatMode, story, trainerSkillMember, id, tr === 'skill-grant' ? 'grant' : 'forget', fighting ? b : undefined);
      const message = changed ? `「${skill.name}」${tr === 'skill-count' ? `库存已设为 ${input?.value} 本` : tr === 'skill-grant' ? '已加入武将的已学技能' : '已取消研习'}。` :
        `未修改。请确认武将可研习，或输入 0–${MAX_BOOK_STACK} 的整数库存。`;
      syncAfterTrainer();
      renderTrainer();
      const feedback = el.querySelector<HTMLElement>('.tr-skill-feedback');
      if (feedback) feedback.textContent = message;
      const same = el.querySelector<HTMLButtonElement>(`[data-tr="${tr}"]`);
      (same && !same.disabled ? same : el.querySelector<HTMLElement>('#tr-skill-id'))?.focus({ preventScroll: true });
      return;
    }
    if (tr === 'recruit') {
      const id = (el.querySelector('#tr-recruit') as HTMLSelectElement).value;
      if (!canRecruit || !id) return;
      const button = t.closest('button')!;
      button.disabled = true;
      try {
        const copy = recruitOfficer(story, id, fighting ? b : undefined);
        if (copy) { await scene.setBattle(b); await scene.focus(copy.x, copy.y, true); shown = copy; }
        syncAfterTrainer();
        const message = `${officers[id].name} 已加入我方。${copy ? '已在我軍附近登場。' : fighting ? '本關暫無法部署，可在下次出陣時編成。' : '可在編成中選擇出陣。'}`;
        log(message);
        renderTrainer(message);
      } catch (error) {
        renderTrainer(error instanceof Error ? error.message : '武將加入失敗。');
      }
      return;
    }
    if (tr === 'stats-all') {
      for (const id of story.party) {
        const r = (story.roster[id] ??= blank(id));
        maxStats(r);
        syncBattleStats(id);
      }
    } else if (tr === 'equip-all') {
      for (const id of story.party) {
        const r = (story.roster[id] ??= blank(id));
        r.items = equipBest(r.items, story.bag);
        syncBattleUnit(id);
      }
    } else if (tr === 'level-all') {
      for (const id of story.party) {
        const r = (story.roster[id] ??= blank(id));
        r.level = clampLevel(r.level + 10);
        syncBattleUnit(id);
      }
    } else if (tr === 'heal') {
      for (const u of b?.units ?? []) if (friendly(u.slot) && u.on) {
        u.hp = maxHp(u.cls, u.level);
        u.mp = maxMp(u);
        u.morale = 100;
        u.confused = false;
      }
    } else if (tr === 'give') {
      const sel = el.querySelector('#tr-item') as HTMLSelectElement | null;
      const cnt = el.querySelector('#tr-count') as HTMLInputElement | null;
      if (sel) giveItem(story.bag, Number(sel.value), Number(cnt?.value ?? 1));
    } else if (tr === 'give-all') {
      for (const id of Object.keys(ITEM_SPEC)) story.bag.push(Number(id));
    } else if (tr === 'give-consum') {
      for (const [k, s] of Object.entries(ITEM_SPEC)) if (s.kind === 'consumable') giveItem(story.bag, Number(k), 10);
    } else if (tr === 'clear-bag') {
      story.bag.length = 0;
    }
    syncAfterTrainer();
    renderTrainer();
  };
}

// ---------------------------------------------------------------- 整屏 ----
function screen(html: string, veil = false, cls = '') {
  const el = $('screen');
  el.className = veil ? 'veil' : 'scroll';
  el.style.backgroundImage = '';
  el.innerHTML = `<div class="card${cls ? ` ${cls}` : ''}">${html}</div>`;
  el.hidden = false;
  if (currentLocale() === 'vi-VN') fit();
  (el.querySelector('button') as HTMLElement | null)?.focus({ preventScroll: currentLocale() === 'vi-VN' });
}
$('screen').addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  const go = btn?.dataset.go;
  if (!btn) playSfx('cursor', 0.55); // 章节横幅：点一下继续
  if (go === 'start' || go === 'new') {
    if (!btn || (!stagesReady && !(await prepareStages(btn))) || saveListEl()?.hidden === false) return;
    if (go === 'new') return begin(null);
    story = startStory(CAMPAIGN, { party: selectedStory ? [] : [...START_PARTY] });
    // 开局一分钱没有：原版序章里曹操当场拨 500 金（剧本的 @gold 500），
    // 那笔钱正好赶在第一次进道具屋之前，所以这里不再另给。
    void playStory(nextStep(CAMPAIGN, story, 0, API));
  }
  if (go === 'guide') {
    const step = currentStep(CAMPAIGN, story) as Extract<Shown, { t: 'battle' }> | null;
    if (step) openGuide(step.level);
  }
  if (go === 'deploy') {
    const step = currentStep(CAMPAIGN, story) as Extract<Shown, { t: 'battle' }> | null;
    if (step) showDeploy(step.level);
  }
  if (go === 'next') afterBattle();
  if (go === 'report') openReport();
  if (go === 'load') openSaveList('load');
  if (go === 'import') openSaveList('load');
  if (go === 'script') toggleScriptMode();
  if (go === 'mode') openModePicker();
  if (go === 'support') openSupport();
  if (go === 'more') openMore();
  if (go === 'title') showTitle();
});

function showTitle(note = '') {
  syncCombatModeButton();
  mode = 'over';
  bgmKey = '';
  playBgm(TITLE_BGM, true);
  const canLoad = hasLoadableSaves();
  screen(
    '<div class="seal"><span>非官方</span><br><span>復刻</span></div><h1>' + sourceText('title') + '</h1>' +
    `<p class="sub">${selectedStory ? `獨立劇情：${esc(CAMPAIGN.title)}` : 'PC DOS 繁體中文版 全流程復刻'}</p>` +
    '<p class="credit">正常模式採用原版 DOS 戰場；特殊模式改用格子交戰。詳見 docs/assets.md。</p>' +
    `<div class="row title-primary"><button class="btn${canLoad ? '' : ' title-main-action'}" data-go="start">開始新遊戲</button>` +
    `<button class="btn${canLoad ? ' title-main-action' : ''}" data-go="load"${canLoad ? '' : ' disabled'}>讀取存檔</button>` +
    '<button class="btn" data-go="import">导入存档</button></div>' +
    '<div class="row title-extras"><button class="btn" data-go="mode" data-open-mode aria-haspopup="dialog" aria-controls="mode-picker">模式</button>' +
    `<button class="btn" data-go="script" data-script-label>${scriptLabel()}</button>` +
    '<button class="btn" data-go="support">支持</button><button class="btn" data-go="more">更多</button></div>' +
    (note ? `<p class="sub title-note">${esc(note)}</p>` : ''), false, 'title-card');
  syncTitleMode();
  if (currentLocale() === 'vi-VN') $('screen').querySelector<HTMLElement>('.title-main-action')?.focus({ preventScroll: true });
}
function closeGuide() {
  guideOpen = false;
  const el = $('guide');
  el.hidden = true;
  el.innerHTML = '';
  el.onclick = null;
  fit();
}

function openGuide(levelId?: string) {
  const step = currentStep(CAMPAIGN, story);
  const id = levelId ?? (b?.units?.length && isFighting(b.stage) && $('screen').hidden
    ? b.level
    : step?.t === 'battle' ? step.level : b?.level);
  const levelData = id ? lvOf(id) : undefined;
  const guide = (id ? battleGuide(id) : undefined) ?? (levelData ? {
    name: levelData.name, goal: levelData.goal, turnLimit: levelData.turnLimit, duels: [],
  } : undefined);
  if (!guide || !levelData) return;
  const currentBattle = b?.level === id && $('screen').hidden ? b : undefined;
  const enemies = currentBattle
    ? currentBattle.units.filter((unit) => unit.slot >= 15 && unit.on)
    : levelData.units.filter((unit) => unit.slot >= 15 && !unit.off);
  const commander = enemies.find((unit) => unit.commander);
  const objective = currentBattle?.objective || guide.goal || '击破敌军主将';
  const el = $('guide');
  const duels = guide.duels.length
    ? `<ul class="guide-duels">${guide.duels.map((duel) =>
      `<li><b>${esc(duel.a)}　VS　${esc(duel.b)}</b><span>${esc(duel.trigger)}</span></li>`).join('')}</ul>`
    : '<p class="guide-empty">关卡资料未收录单挑事件；按当前胜利目标推进即可。</p>';
  el.innerHTML = '<section class="card guide-card" role="dialog" aria-modal="true" aria-labelledby="guide-title">' +
    `<div class="guide-head"><h1 id="guide-title">${esc(guide.name)}・攻略</h1>` +
    '<button class="btn guide-close" data-guide="close" aria-label="关闭攻略">✕</button></div>' +
    `<p class="guide-objective"><b>胜利目标</b><span>${esc(objective)}</span></p>` +
    `<p class="guide-limit">${currentBattle ? `当前第 ${currentBattle.round} 回合　` : ''}回合上限：${guide.turnLimit}</p>` +
    `<p class="guide-enemy">敌军 ${enemies.length} 队${commander ? `；主将：${esc(commander.name)}` : ''}</p>` +
    '<h2>本关单挑</h2>' + duels +
    (guide.duels.length ? '<p class="guide-note">单挑按列表条件触发；让指定武将与对手相邻，或满足所列剧情条件。</p>' : '') +
    '</section>';
  el.hidden = false;
  guideOpen = true;
  fit();
  el.onclick = (event) => {
    const target = event.target as HTMLElement;
    if (target === el || target.closest('[data-guide="close"]')) closeGuide();
  };
  (el.querySelector('[data-guide="close"]') as HTMLButtonElement | null)?.focus();
}

/** 战前说明：列出这一关的胜利条件、失败条件与出征名单。 */
function showBrief(levelId: string) {
  mode = 'over';
  const lv = lvOf(levelId)!;
  const deploy = story.deploy.length ? story.deploy : defaultDeploy(levelId, story.party, story.roster);
  const who = deploy.map((id) => officers[id]?.name ?? id).join('、') || '—';
  const lose = '主將撤退，或超過回合上限';
  // 敌情：开战就在场的敌军有几队、主将是谁（增援组不算在里面）
  const foes = lv.units.filter((u) => u.slot >= 15 && !u.off);
  const boss = foes.find((u) => u.commander);
  const intel = `敵軍 ${foes.length} 隊${boss ? `・主將 ${boss.name}` : ''}　回合上限 ${lv.turnLimit}`;
  if (currentLocale() === 'vi-VN') {
    return screen(
      `<header class="brief-head"><p class="section-kicker">戰前說明</p><h1>${esc(lv.name)}</h1></header>` +
      '<div class="brief-body"><div class="brief-objectives">' +
      `<section class="brief-goal"><h2>胜利条件</h2><p>${esc(lv.goal || '擊破敵軍主將')}</p></section>` +
      `<section class="brief-risk"><h2>失敗條件</h2><p>${esc(lose)}</p></section></div>` +
      '<div class="brief-intel">' +
      `<div><span>回合上限</span><b>${lv.turnLimit}</b></div><div><span>敵軍部隊</span><b>${foes.length}</b></div>` +
      `<div><span>主將</span><b>${esc(boss?.name ?? '—')}</b></div></div>` +
      `<section class="brief-party"><h2>出征部隊 <small>${deploy.length}</small></h2><div class="brief-roster">${deploy.map(id=>`<span>${esc(officers[id]?.name ?? id)}</span>`).join('') || '—'}</div></section>` +
      '<details class="brief-help"><summary>操作說明</summary><p>' +
      (touchLayout.matches ? '點選部隊與目標；點取消撤回未確認的指令，拖動戰場移動鏡頭。' : '左键选择部队、移动、下令；右键或 Esc 取消；方向键卷动地图；回车结束回合。') +
      '</p></details></div>' +
      '<div class="row end brief-actions"><button class="btn" data-go="guide">本关攻略</button><button class="btn primary-action" data-go="deploy">部隊配置</button></div>', false, 'brief');
  }
  screen(
    `<h1 style="font-size:24px;line-height:28px">${esc(lv.name)}</h1>` +
    `<ul><li>勝利：${esc(lv.goal || '擊破敵軍主將')}</li><li>失敗：${esc(lose)}</li><li>出征：${esc(who)}</li>` +
    `<li>敵情：${esc(intel)}</li></ul>` +
    '<p class="sub" style="margin:0">左键选择部队、移动、下令；右键或 Esc 取消；方向键卷动地图；回车结束回合。</p>' +
    '<div class="row"><button class="btn" data-go="guide">本关攻略</button><button class="btn" data-go="deploy">部隊配置</button></div>');
}

/** 布阵：把出征的各部队亲手摆进出兵位（原版的「部隊配置」），摆完才开战。
 * 地图比舞台大（最大 40×24 格），这里取一块装得下所有出兵位的视野，按整格显示。 */
function showDeploy(levelId: string) {
  mode = 'over';
  const lv = lvOf(levelId)!;
  const order = [...(story.deploy.length ? story.deploy : defaultDeploy(levelId, story.party, story.roster))];
  const slots = lv.deploy?.slots ?? [];
  const placed: Record<string, [number, number]> = {};
  const el = $('screen');
  const at = (x: number, y: number) => Object.keys(placed).find((k) => placed[k][0] === x && placed[k][1] === y);
  const vi = currentLocale() === 'vi-VN';
  let pendingOfficer: string | undefined;
  const next = () => pendingOfficer && !placed[pendingOfficer] ? pendingOfficer : order.find((k) => !placed[k]);
  const UNIT = CELL / RES; // 一格 32px
  const xs = slots.length ? slots.map(([x]) => x) : [Math.floor(lv.w / 2)];
  const ys = slots.length ? slots.map(([, y]) => y) : [Math.floor(lv.h / 2)];
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  // 视野：至少 13×12 格；出兵位铺得更开就取到装得下为止
  const vw = Math.min(lv.w, Math.max(13, maxX - minX + 1));
  const vh = Math.min(lv.h, Math.max(12, maxY - minY + 1));
  const x0 = Math.max(0, Math.min(lv.w - vw, Math.round((minX + maxX + 1) / 2 - vw / 2)));
  const y0 = Math.max(0, Math.min(lv.h - vh, Math.round((minY + maxY + 1) / 2 - vh / 2)));
  const s = Math.min(416 / (vw * UNIT), 384 / (vh * UNIT));
  const size = UNIT * s;
  const [bgx, bgy] = [208 - (x0 + vw / 2) * size, 192 - (y0 + vh / 2) * size];
  const px = (x: number) => Number((x * size + bgx).toFixed(2));
  const py = (y: number) => Number((y * size + bgy).toFixed(2));
  const render = () => {
    const oldCard = el.querySelector<HTMLElement>('.deploy');
    const oldBody = oldCard?.querySelector<HTMLElement>('.deploy-body');
    const top = oldCard?.scrollTop ?? 0, bodyTop = oldBody?.scrollTop ?? 0;
    const oldFocus = document.activeElement instanceof HTMLElement && oldCard?.contains(document.activeElement) ? document.activeElement : undefined;
    const oldCell = oldFocus?.dataset.cell, oldPick = oldFocus?.dataset.deployPick;
    el.className = '';
    const marks = slots.map(([x, y]) => {
      const who = at(x, y);
      const label = who ? officers[who]?.name ?? who : '空闲出征位';
      const attrs = vi ? ` data-officer="${esc(who ?? '')}" title="${esc(label)}" aria-label="${esc(label)}"` : '';
      return `<button class="cell${who ? ' on' : ''}" data-cell="${x},${y}"${attrs} style="left:${px(x)}px;top:${py(y)}px;width:${size}px;height:${size}px">` +
        `${who ? `<b title="${esc(officers[who]?.name ?? who)}">${vi ? order.indexOf(who) + 1 : esc(officers[who]?.name ?? who)}</b>` : ''}</button>`;
    }).join('');
    const left = next();
    const count = Object.keys(placed).length;
    const grid = `<div class="grid" style="background-image:url(/assets/${lv.map});background-size:${lv.w * size}px ${lv.h * size}px;background-position:${bgx}px ${bgy}px">${marks}</div>`;
    if (vi) {
      el.innerHTML = `<div class="card deploy"><header class="deploy-head"><div><p class="section-kicker">部隊配置</p><h1>${esc(lv.name)}</h1></div><b class="deploy-count" aria-live="polite">${count}/${order.length}</b></header>` +
        `<p class="deploy-instruction">${left ? '選擇部隊，再點藍色出征位；點已放置的部隊可收回。' : '全軍配置完畢。'}</p>` +
        `<div class="deploy-body">${grid}<div class="queue" aria-label="出征部隊">${order.map((id,i) => {
          const on = !!placed[id], active = id === left;
          return `<button type="button" class="btn deploy-officer row${on ? ' on' : ''}" data-deploy-pick="${esc(id)}" aria-pressed="${active}"${on ? ' disabled' : ''}>` +
            `<span class="deploy-index">${i+1}</span><span class="face" aria-hidden="true" style="${faceStyle(officers[id]?.face)}"></span>` +
            `<span class="deploy-identity"><b>${esc(officers[id]?.name ?? id)}</b><small>${on ? '已配置' : active ? '当前选择' : '未配置'}</small></span></button>`;
        }).join('')}</div></div>` +
        `<div class="row end"><button class="btn" data-go="auto">自動配置</button><button class="btn primary-action" data-go="battle"${count === order.length ? '' : ' disabled'}>開始戰鬥</button></div></div>`;
    } else {
      el.innerHTML = `<div class="card deploy"><h1 style="font-size:18px;line-height:22px">${esc(lv.name)}・部隊配置</h1>` +
        `<p class="sub">${left ? `點藍色格擺放「${esc(officers[left]?.name ?? left)}」，點已擺好的部隊收回。` : '全軍配置完畢。'}　${Object.keys(placed).length}/${order.length}</p>` +
        `<div class="deploy-body"><div class="grid" style="background-image:url(/assets/${lv.map});background-size:${lv.w * size}px ${lv.h * size}px;background-position:${bgx}px ${bgy}px">${marks}</div>` +
        `<div class="queue">${order.map((id) => `<div class="row${placed[id] ? ' on' : ''}"><span>${currentLocale() === 'vi-VN' ? (order.indexOf(id) + 1) + '. ' : ''}${esc(officers[id]?.name ?? id)}</span>` +
          `<i>${placed[id] ? `${placed[id][0]},${placed[id][1]}` : '未配置'}</i></div>`).join('')}</div></div>` +
        `<div class="row end"><button class="btn" data-go="auto">自動配置</button>` +
        `<button class="btn" data-go="battle"${Object.keys(placed).length === order.length ? '' : ' disabled'}>開始</button></div>`;
    }
    el.hidden = false;
    if (currentLocale() === 'vi-VN') {
      fit();
      const card = el.querySelector<HTMLElement>('.deploy');
      if (card) card.scrollTop = top;
      const body = card?.querySelector<HTMLElement>('.deploy-body');
      if (body) body.scrollTop = bodyTop;
      const target = oldCell ? el.querySelector<HTMLElement>(`[data-cell="${CSS.escape(oldCell)}"]`)
        : oldPick && !placed[oldPick] ? el.querySelector<HTMLElement>(`[data-deploy-pick="${CSS.escape(oldPick)}"]`)
        : left ? el.querySelector<HTMLElement>(`[data-deploy-pick="${CSS.escape(left)}"]`) : el.querySelector<HTMLElement>('[data-go="battle"]');
      target?.focus({ preventScroll: true });
    } else (el.querySelector('[data-go="battle"]') as HTMLElement | null)?.focus();
  };
  render();
  el.onclick = (e) => {
    const t = e.target as HTMLElement;
    const cell = t.closest<HTMLElement>('[data-cell]')?.dataset.cell;
    const go = t.closest<HTMLElement>('[data-go]')?.dataset.go;
    const chosen = t.closest<HTMLElement>('[data-deploy-pick]')?.dataset.deployPick;
    if (vi && chosen && order.includes(chosen) && !placed[chosen]) {
      pendingOfficer = chosen;
      for (const button of el.querySelectorAll<HTMLButtonElement>('[data-deploy-pick]')) {
        const id = button.dataset.deployPick!;
        const active = id === next();
        button.setAttribute('aria-pressed', String(active));
        const status = button.querySelector('small');
        if (status) status.textContent = placed[id] ? '已配置' : active ? '当前选择' : '未配置';
      }
      return;
    }
    if (!cell && !go) return;
    if (cell) {
      const [x, y] = cell.split(',').map(Number);
      const who = at(x, y);
      if (who) { delete placed[who]; if (vi) pendingOfficer = who; }
      else {
        const k = next();
        if (k) { placed[k] = [x, y]; pendingOfficer = undefined; }
      }
    }
    if (go === 'auto') {
      pendingOfficer = undefined;
      for (const k of Object.keys(placed)) delete placed[k];
      order.forEach((k, i) => { const s = slots[i]; if (s) placed[k] = s; });
    }
    if (go === 'battle') {
      if (Object.keys(placed).length !== order.length) return;
      el.onclick = null;
      el.hidden = true;
      return begin(null, placed);
    }
    render();
  };
}
/**
 * 开战前各武将的等级：成长只在战后（`afterBattle`）写回 `story.roster`，
 * 所以战斗进行中读到的 roster 就是开战时的等级——读档接手的战斗也算得对。
 */
const levelBeforeBattle = () => Object.fromEntries(
  Object.entries(officers).map(([id, o]) => [id, story.roster[id]?.level ?? o.level]),
);

/**
 * 战斗结果：原版的「戰鬥結果」只报三样——军资、各部队的经验与升级、打了多少回合。
 * 数值全部从战场状态与关卡数据算（`src/result.ts`），版面是网页版自己的深蓝面板。
 */
function showResult() {
  mode = 'over';
  renderTurn();
  const lv = levelOf(b);
  const t = tally(b, { reward: lv.reward, turnLimit: lv.turnLimit, before: levelBeforeBattle() });
  const music = resultBgm(t.won);
  if (music) playBgm(music, true); // 败北曲立刻压上；胜利保持战斗曲，剧本接手
  const step = currentStep(CAMPAIGN, story) as Extract<Shown, { t: 'battle' }> | null;
  const rows = t.rows.map((r) =>
    `<tr${r.on ? '' : ' class="off"'}><td>${esc(r.name)}${r.up ? `<i class="up">Lv+${r.up}</i>` : ''}</td>` +
    `<td>${esc(r.className)}</td><td>${r.level}</td><td>${r.exp}<span>/100</span></td>` +
    `<td>${r.on ? `${r.hp}<span>/${r.maxHp}</span>` : '撤退'}</td></tr>`).join('');
  const money = t.won
    ? `<div class="tally"><span>所得軍資</span><b>${t.gold}</b>金` +
      `<em>賞金 ${t.reward} ＋ 拾得 ${t.found}</em></div>`
    : `<div class="tally"><span>軍資</span><b>${story.gold}</b>金<em>敗北不計賞金與拾得</em></div>`;
  const battleLoot = b.combatMode === 'special' && totalBooks(b.skillBookLoot)
    ? `<p class="result-skillbooks"><b>${t.won ? '技能书入库' : '未带回技能书'}</b>` +
      SKILL_IDS.filter((id) => !!b.skillBookLoot?.[id]).map((id) => `${esc(PASSIVE_SKILLS[id].name)} ×${b.skillBookLoot![id]}`).join('、') + '</p>' : '';
  const tail = t.won
    ? `歷時 ${t.rounds} 回合<em>軍資 ${story.gold} → ${story.gold + t.gold}</em>`
    : `歷時 ${t.rounds} 回合<em>上限 ${lv.turnLimit} 回合</em>`;
  screen(
    `<header class="result-head"><p class="result-battle-name">${esc(lv.name)}</p><h1 class="${t.won ? '' : 'lost'}">${t.won ? '勝利' : '敗北'}</h1><p class="sub">${esc(b.reason)}</p></header>` +
    '<div class="result-body">' + money + battleLoot +
    `<table class="squad"><thead><tr><th scope="col">武將</th><th scope="col">兵種</th><th scope="col">等級</th><th scope="col">經驗</th><th scope="col">兵力</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="rounds">${tail}</p></div>` +
    `<div class="row result-actions"><button class="btn primary-action" data-go="next">${t.won || step?.lose !== undefined ? '續' : '重新開始'}</button>` +
    '<button class="btn" data-go="report">战报</button>' +
    (t.won ? '' : '<button class="btn" data-go="title">回標題</button>') + '</div>', true, 'result');
}
function showEnding(text: DisplayText) {
  mode = 'over';
  hideStoryFrame();
  playBgm('ending');
  screen(
    `<h1>${esc(TITLE)} 完</h1><p class="sub">${esc(displaySource(text) || '全劇終。')}</p>` +
    `<p>歷時 ${story.gold} 金軍資，${story.party.length} 名武將。</p>` +
    '<div class="row"><button class="btn" data-go="title">回到標題</button></div>');
  if (displaySource(text)) bindDisplayText($('screen').querySelector('.sub')!, text);
}

/** 开始一场战斗：d 为读档数据；null 表示新开流程当前停着的那一关，带上此前的成长与布阵。 */
function begin(d: Battle | null, slots?: Record<string, [number, number]>, savedReport: ReportLine[] = []) {
  report = savedReport;
  moveReportStart = null;
  closeMenu();
  // 读档可能从标题 / 战报 / 剧情舞台进来，那些整屏卡片必须收起，否则战场在下面开打、画面却纹丝不动。
  const frame = $('screen');
  frame.hidden = true;
  frame.innerHTML = '';
  frame.className = '';
  $('stage').classList.remove('story');
  $('log').replaceChildren();
  queueLogPreview();
  if (unitSkillDialog.open) unitSkillDialog.close();
  if (unitDetailDialog.open) unitDetailDialog.close();
  let evs: Ev[] = [];
  const step = currentStep(CAMPAIGN, story) as Extract<Shown, { t: 'battle' }> | null;
  if (d) {
    b = d;
    combatMode = b.combatMode;
    syncCombatModeButton();
    try { localStorage.setItem(COMBAT_MODE_KEY, combatMode); } catch { /* 本次读档仍以战斗字段为准 */ }
    restoreBattleControl(b);
  }
  else {
    if (!step) throw new Error('流程没有停在战斗上');
    const lv = lvOf(step.level)!;
    const deploy = story.deploy.length ? story.deploy : defaultDeploy(step.level, story.party, story.roster);
    if (lv.deploy) story.lastDeploy = deploy.slice(0, lv.deploy.max);
    ({ b, evs } = newBattle(lv, SEED(), story.roster, { deploy, flags: story.flags, slots, combatMode }));
  }
  const lv = levelOf(b);
  shown = inspected = sel = pick = null;
  turnCursor = null;
  rangeHint = false; // 换一场战斗就重新提示一次蓝橙格
  mode = 'busy';
  playBgm(battleBgm(lv, b.stage), true); // 开战：原版的战斗曲
  renderUnit(null);
  renderTile(0, 0);
  const lord = bySlot(b, lv.lord ?? -1) ?? b.units.find((u) => u.mode === 7) ?? b.units[0];
  void scene.setBattle(b).then(() => {
    fit();
    void scene.focus(lord.x, lord.y, true);
    return present(evs);
  }).then(() => {
    mode = 'idle';
    renderTurn();
    if (!d) { writeAutoSave(); log(`目标：${b.objective}`); }
  });
}

// ---------------------------------------------------------------- 启动 ----
let sfxBtn: HTMLButtonElement | null = null;
let cameraBtn: HTMLButtonElement | null = null;
let speedBtn: HTMLButtonElement | null = null;
let scriptBtn: HTMLButtonElement | null = null;
const syncSfxButton = () => { if (sfxBtn) sfxBtn.textContent = sfxEnabled() ? '音效 開' : '音效 關'; };
const syncCameraButton = () => { if (cameraBtn) cameraBtn.textContent = cameraFollow ? '镜头跟随 开' : '镜头跟随 关'; };
const syncSpeedButton = () => { if (speedBtn) speedBtn.textContent = `移动速度 ${ANIM_SPEEDS[animSpeedIndex].label}`; };
function syncTitleMode() {
  const button = $('screen').querySelector<HTMLButtonElement>('.title-card [data-open-mode]');
  if (!button) return;
  const label = currentLocale() === 'vi-VN' ? sourceText(combatMode === 'special' ? 'specialMode' : 'normalMode') : sourceText('mode');
  if (button.textContent !== convert(label)) button.textContent = label;
}
document.addEventListener('yjz:locale-changed', syncTitleMode);
const syncCombatModeButton = () => {
  $('stage').dataset.combatMode = combatMode;
  syncTitleMode();
  $('skill-guide-toggle')?.toggleAttribute('hidden', combatMode !== 'special');
  for (const el of modePicker.querySelectorAll<HTMLButtonElement>('[data-mode-choice]')) {
    el.setAttribute('aria-pressed', String(el.dataset.modeChoice === combatMode));
  }
};
function openModePicker() {
  if (modePicker.open) return;
  syncCombatModeButton();
  modePicker.showModal();
  modePicker.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
}
modePicker.addEventListener('click', (event) => {
  const choice = (event.target as Element).closest<HTMLButtonElement>('[data-mode-choice]')?.dataset.modeChoice;
  if (choice === 'normal' || choice === 'special') {
    setCombatMode(choice);
    modePicker.close();
  }
});
const setCombatMode = (next: CombatMode) => {
  combatMode = next;
  if (next === 'normal') {
    inspected = null;
    if (skillBooksDialog.open) skillBooksDialog.close();
    if (unitSkillDialog.open) unitSkillDialog.close();
    if (unitDetailDialog.open) unitDetailDialog.close();
  }
  if (typeof b !== 'undefined') {
    b.combatMode = combatMode;
    scene.refreshBattleSprites();
    if (mode === 'unit' && sel) select(sel);
    if (mode === 'target' && pick) pick.preview(pick.confirmedTarget);
    renderUnit(shown);
  }
  try { localStorage.setItem(COMBAT_MODE_KEY, combatMode); } catch { /* 存储不可用时仍允许本次切换 */ }
  syncCombatModeButton();
  if ($('screen').querySelector('.camp')) uiRefresh?.();
  playSfx('confirm', 0.75);
};
/** 右下系统菜单和标题上的按钮都标出当前字形；标签本身用简体写，不参与转换。 */
const syncScriptButton = () => {
  if (scriptBtn) scriptBtn.textContent = scriptLabel();
  document.querySelectorAll<HTMLElement>('[data-script-label]').forEach((el) => (el.textContent = scriptLabel()));
};
const toggleScriptMode = () => { toggleScript(); syncScriptButton(); fit(); playSfx('confirm', 0.75); };
const cycleAnimSpeed = () => {
  animSpeedIndex = (animSpeedIndex + 1) % ANIM_SPEEDS.length;
  localStorage.setItem(ANIM_SPEED_KEY, String(ANIM_SPEEDS[animSpeedIndex].v));
  scene.setAnimSpeed(ANIM_SPEEDS[animSpeedIndex].v);
  syncSpeedButton();
  playSfx('confirm', 0.75);
};
const toggleCameraFollow = () => {
  cameraFollow = !cameraFollow;
  localStorage.setItem(CAMERA_FOLLOW_KEY, cameraFollow ? '1' : '0');
  scene.setCameraFollow(cameraFollow);
  syncCameraButton();
  playSfx('confirm', 0.75);
};
function openSkillGuide() {
  if (combatMode !== 'special' || mode !== 'idle' || !$('screen').hidden) return;
  showSkillBooks(skillBooksDialog, { story, preferred: '', members: [], guideOnly: true,
    active: () => combatMode === 'special' && $('screen').hidden === true,
    refresh: () => {
      const opener = $('skill-guide-toggle');
      if (opener?.offsetParent) opener.focus();
      else if (document.body.classList.contains('touch')) $('touch-system').focus();
    } });
}
const sysButtons: [string, string, () => void][] = [
  ['回合结束', '', () => void endTurn()],
  [sfxEnabled() ? '音效 開' : '音效 關', '', () => { toggleSfx(); syncSfxButton(); playSfx('confirm', 0.75); }],
  [cameraFollow ? '镜头跟随 开' : '镜头跟随 关', 'camera-toggle', toggleCameraFollow],
  [`移动速度 ${ANIM_SPEEDS[animSpeedIndex].label}`, 'speed-toggle', cycleAnimSpeed],
  ['模式', 'mode-open', openModePicker],
  [scriptLabel(), 'script-toggle', toggleScriptMode],
  ['本关攻略', 'guide-toggle', () => openGuide()],
  ['技能介绍', 'skill-guide-toggle', openSkillGuide],
  ['胜利条件', '', () => void talk('', `胜利：${b.objective}。失败：主将撤退，或 ${levelOf(b).turnLimit} 回合内未能取胜。`)],
  ['全军撤退', '', async () => {
    if (mode !== 'idle') return;
    mode = 'busy';
    if (await confirmBox('全军撤退，放弃这一战吗？')) return (b.stage = 'lost'), (b.reason = '全军撤退'), showResult();
    mode = 'idle';
  }],
  ['存档', '', () => openSaveList('save')],
  ['读档', '', () => mode === 'idle' && openSaveList('load')],
  ['支持', 'support-toggle', openSupport],
  ['更多', 'more-toggle wide', openMore],
];
$('sys').replaceChildren(...sysButtons.map(([label, cls, on]) => {
  const btn = document.createElement('button');
  btn.className = `btn ${cls}`;
  btn.textContent = label;
  btn.onclick = () => {
    if (btn.disabled) return;
    closeTouchSystem();
    on();
  };
  if (label.startsWith('音效')) (btn.dataset.sfx = '1'), (sfxBtn = btn);
  if (label.startsWith('镜头跟随')) (btn.dataset.camera = '1'), (cameraBtn = btn);
  if (label.startsWith('移动速度')) (btn.dataset.speed = '1'), (speedBtn = btn);
  if (cls === 'mode-open') {
    btn.dataset.openMode = '';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', 'mode-picker');
  }
  if (cls === 'skill-guide-toggle') {
    btn.id = 'skill-guide-toggle';
    btn.hidden = combatMode !== 'special';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', 'skill-books');
  }
  if (cls === 'script-toggle') (btn.dataset.script = '1'), (scriptBtn = btn);
  return btn;
}));

// 简繁显示：之后所有 DOM 文本（对白、菜单、状态栏、浮层）都自动按当前设置转换。
initScript();

document.addEventListener('keydown', (e) => {
  if (isSupportOpen() || moreDialog.open || modePicker.open || skillBooksDialog.open || unitSkillDialog.open || unitDetailDialog.open || reportDialog.open) return;
  if (e.key === 'Escape' && guideOpen) return closeGuide();
  if (e.key === 'Escape' && saveListEl()?.hidden === false) return closeSaveList();
  if (e.key === 'Escape' && trainerOpen) return closeTrainer();
  if (gateOpen || trainerOpen || guideOpen) return; // 浮层打开时不把按键传给战场
  const key = e.key.toLowerCase();
  if ((key === 's' || key === 'n') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const target = e.target;
    if (e.repeat || e.isComposing || target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return;
    if (key === 'n') return selectNextUnit();
    e.preventDefault();
    return quickSave();
  }
  if (e.key === 'Escape') cancel();
  else if ((e.key === 'Enter' || e.key === ' ') && answer && !$('talk').querySelector('.ask')) {
    if (currentLocale() === 'vi-VN') { e.preventDefault(); advanceTalk(); }
    else answer(0);
  }
  else if (e.key === 'Enter' && !answer && mode === 'idle' && !(document.activeElement instanceof HTMLButtonElement)) void endTurn();
});

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'map',
  width: VIEW_W * RES,
  height: VIEW_H * RES,
  scale: { zoom: 1 / RES }, // 画布按 3 倍分辨率画，显示成舞台里的 416×384
  transparent: true,
  banner: false,
  scene: BattleScene,
});
let viewW = VIEW_W;
let viewH = VIEW_H;
let mapScale = 1;

/** 仍用原版内部坐标；安全区、浏览器工具栏和触屏操作条只影响外层可用空间。 */
const touchLayout = matchMedia('(pointer: coarse)');
// Mobile Chromium may enlarge the visual viewport to contain the previous
// transformed stage after a narrower resize. Never feed that overflow back
// into stage sizing. A smaller visual viewport (keyboard or pinch zoom) is
// still respected, as are its offsets inside the actual layout viewport.
function gameViewport() {
  const v = visualViewport;
  let width = v?.width ?? innerWidth, height = v?.height ?? innerHeight;
  let x = v?.offsetLeft ?? 0, y = v?.offsetTop ?? 0;
  if (touchLayout.matches && currentLocale() === 'vi-VN') {
    const root = document.documentElement;
    const layoutWidth = root.clientWidth || innerWidth;
    const layoutHeight = root.clientHeight || innerHeight;
    x = Math.max(0, Math.min(x, layoutWidth - 1));
    y = Math.max(0, Math.min(y, layoutHeight - 1));
    width = Math.max(1, Math.min(width, layoutWidth - x));
    height = Math.max(1, Math.min(height, layoutHeight - y));
  }
  return { width, height, x, y };
}
document.addEventListener('contextmenu', (e) => {
  if (touchLayout.matches && e.target instanceof Element && !e.target.closest('input, textarea, [contenteditable]')) e.preventDefault();
});
const rotateButton = $('touch-rotate') as HTMLButtonElement;
const rotateMessage = $('rotate-message');
const defaultRotateMessage = '横屏游玩更清楚 · 单指拖动战场移动镜头';
let rotateHintTimer = 0;
function syncRotateButton() {
  const { width, height } = gameViewport();
  const portrait = height > width;
  const label = portrait ? '转横屏' : '转竖屏';
  rotateButton.textContent = label;
  rotateButton.setAttribute('aria-label', `切换至${portrait ? '横屏' : '竖屏'}`);
}
rotateButton.onclick = async () => {
  const { width, height } = gameViewport();
  const target = height > width ? 'landscape' : 'portrait';
  try {
    if (window.AndroidOrientation) window.AndroidOrientation.setOrientation(target);
    else {
      const orientation = window.screen.orientation as ScreenOrientation & { lock?: (value: 'landscape' | 'portrait') => Promise<void> };
      if (!orientation?.lock) throw new Error('unsupported');
      await orientation.lock(target);
    }
    $('rotate-hint').classList.remove('orientation-error');
    rotateMessage.textContent = defaultRotateMessage;
  } catch {
    rotateMessage.textContent = target === 'landscape' ? '请将手机横持，获得更清楚的视野。' : '请将手机竖持。';
    $('rotate-hint').classList.add('orientation-error');
    clearTimeout(rotateHintTimer);
    rotateHintTimer = window.setTimeout(() => {
      $('rotate-hint').classList.remove('orientation-error');
      rotateMessage.textContent = defaultRotateMessage;
    }, 3000);
  }
};
function closeTouchSystem() {
  document.body.classList.remove('system-open');
  $('touch-system').setAttribute('aria-expanded', 'false');
}
const enemySpeeds = [{ label: '跟随移动速度', rate: 1 }, { label: '二倍速', rate: 0.5 }, { label: '瞬时', rate: 0 }];
const enemySpeedKey = 'yjz.enemy-speed';
let enemySpeed = Math.max(0, enemySpeeds.findIndex(s => s.label === localStorage.getItem(enemySpeedKey)));
const syncEnemySpeed = () => { $('enemy-speed').textContent = `敌军演出 · ${enemySpeeds[enemySpeed].label}`; };
$('enemy-speed').onclick = () => {
  enemySpeed = (enemySpeed + 1) % enemySpeeds.length;
  syncEnemySpeed();
  try { localStorage.setItem(enemySpeedKey, enemySpeeds[enemySpeed].label); } catch { /* 本局仍生效 */ }
};
const reportRound = $('report-round') as HTMLSelectElement;
const keyOnly = $('report-key') as HTMLInputElement;
function renderReport() {
  const round = Number(reportRound.value), list = $('report-lines');
  const rows = report.filter(line => (!round || round === line.round) && (!keyOnly.checked || line.important));
  list.innerHTML = rows.map((line, i) => {
    const heading = rows[i - 1]?.round !== line.round ? `<h3>第 ${line.round} 回合</h3>` : '';
    const text = esc(line.text);
    return `${heading}<p>${line.important ? `<strong>${text}</strong>` : text}</p>`;
  }).join('') || '<p>本回合暂无对应记录。</p>';
  list.scrollTop = round ? 0 : list.scrollHeight;
}
function openReport() {
  if (answer || mode === 'busy' || saveListEl()?.hidden === false || reportDialog.open) return;
  closeTouchSystem();
  const rounds = [...new Set(report.map(line => line.round))].sort((x, y) => y - x);
  reportRound.replaceChildren(new Option('全部回合', '0'), ...rounds.map(n => new Option(`第 ${n} 回合`, String(n))));
  keyOnly.checked = false;
  syncEnemySpeed();
  const recent = $('report-recent') as HTMLDetailsElement;
  recent.open = false;
  $('report-recent-lines').replaceChildren(...[...$('log').querySelectorAll('p')].map(row => {
    const p = document.createElement('p');
    p.className = row.className;
    p.textContent = logSource.get(row) ?? row.textContent;
    return p;
  }));
  reportDialog.showModal();
  renderReport();
}
reportRound.onchange = keyOnly.onchange = renderReport;
$('report-open').onclick = $('touch-log').onclick = openReport;
$('touch-system').onclick = () => {
  if (document.body.classList.contains('system-open')) return closeTouchSystem();
  if (answer || !$('talk').hidden || mode === 'busy' || !$('screen').hidden || saveListEl()?.hidden === false || trainerOpen || guideOpen || gateOpen) return;
  const open = document.body.classList.toggle('system-open');
  $('touch-system').setAttribute('aria-expanded', String(open));
};
$('touch-cancel').onclick = () => {
  if (document.body.classList.contains('system-open')) return closeTouchSystem();
  if (saveListEl()?.hidden === false) return closeSaveList();
  if (trainerOpen) return closeTrainer();
  if (guideOpen) return closeGuide();
  cancel();
};
function fit() {
  const { width, height, x, y } = gameViewport();
  const safe = getComputedStyle($('safe-area'));
  const [left, right, top, bottom] = [safe.paddingLeft, safe.paddingRight, safe.paddingTop, safe.paddingBottom].map(parseFloat);
  const touch = touchLayout.matches;
  const portrait = height > width && (touch || width < 960);
  syncRotateButton();
  const inBattle = $('screen').hidden || $('screen').classList.contains('over-battle');
  const overlaysOpen = saveListEl()?.hidden === false || trainerOpen || guideOpen || gateOpen;
  const compact = touch && !portrait && inBattle && $('duelplay').hidden && !overlaysOpen;
  const portraitBattle = portrait && inBattle && $('duelplay').hidden && (!touch || !overlaysOpen);
  document.body.classList.toggle('touch', touch);
  document.body.classList.toggle('portrait', portrait);
  document.body.classList.toggle('compact-battle', compact);
  document.body.classList.toggle('portrait-battle', portraitBattle);
  const sys = $('sys');
  nextUnitButton.inert = !inBattle || overlaysOpen;
  $('report-open').inert = !inBattle || overlaysOpen;
  sys.inert = !inBattle || (touch && !$('talk').hidden); // keep the touch system out of a pending dialogue
  if (touch && sys.parentElement !== document.body) document.body.append(sys);
  else if (!touch && sys.parentElement !== $('side')) { $('side').append(sys); closeTouchSystem(); }
  const availableW = Math.max(1, width - left - right);
  const vi = currentLocale() === 'vi-VN';
  // A short landscape display has enough width but very little height.
  // Reuse the existing minimap in the unused left part of the fixed touch
  // toolbar. Move the real canvas, not a copy: pointer capture, map data
  // and camera transforms stay bound to the original element.
  const dockedMinimap = vi && compact && availableW >= 600;
  document.body.classList.toggle('vi-landscape-hud', dockedMinimap);
  const minimapBox = $('minimap-box'), touchControls = $('touch-controls');
  if (dockedMinimap && minimapBox.parentElement !== touchControls) touchControls.prepend(minimapBox);
  else if (!dockedMinimap && minimapBox.parentElement !== $('stage')) $('stage').insertBefore(minimapBox, $('log'));
  const portraitHint = touch && portrait ? (vi ? 40 : 32) : 0;
  // Vietnamese touch controls include the fixed rotate button even on title,
  // camp and story screens. Reserve its real footprint before scaling the
  // stage; otherwise it intercepts the dialogue's visible choice buttons.
  const touchBar = touch && (vi || compact || portraitBattle)
    ? Math.max(56, Math.ceil($('touch-controls').getBoundingClientRect().height) + 12) : 0;
  const availableH = Math.max(1, height - top - bottom - portraitHint - touchBar);
  const management = vi && !touch && !inBattle && !!$('screen').querySelector('.camp,.brief,.deploy,.result');
  const normalSideW = compact ? (vi ? 284 : 252) : (vi ? 320 : 224);
  // Give the Vietnamese inspector a screen-pixel width independent of the
  // DOS stage scale. Keep at least 240 screen pixels of actual map width.
  const compactSidePixels = Math.min(320, Math.max(280, availableW * .36), availableW - 240);
  const baseW = management ? 864 : vi && inBattle && !portraitBattle ? 800 : 640;
  const baseH = management ? 600 : vi && inBattle && !portraitBattle ? 560 : 480;
  const logHeight = vi && !touch && !portraitBattle ? 116 : 96;
  const s = compact
    ? Math.min(availableH / VIEW_H, dockedMinimap ? (availableW - compactSidePixels) / VIEW_W : availableW / (VIEW_W + normalSideW))
    : Math.min(availableW / baseW, availableH / baseH);
  const sideW = dockedMinimap ? compactSidePixels / s : normalSideW;
  // The DOS scale is uniform. Aspect-ratio slack becomes real map viewport
  // and panel space instead of a pair of opaque strips outside the stage.
  const stageH = availableH / s, stageW = availableW / s;
  const mapW = portraitBattle ? stageW : stageW - sideW;
  const mapH = portraitBattle
    ? Math.max(140, Math.min(stageH - 250, stageH * 0.56))
    : compact ? stageH : stageH - logHeight;
  viewW = mapW;
  viewH = mapH;
  // 手机至少 48 个屏幕像素一格。平常只增加可见格数；当窗口长宽
  // 超过有限地图时才用同一个比例放大两轴，铺满而不伸长棋子或造出空格。
  const world = inBattle ? scene?.b : null;
  const worldW = world ? world.w * CELL : Infinity;
  const worldH = world ? world.h * CELL : Infinity;
  const baseline = touch && (compact || portraitBattle) ? 1.5 / s : 1;
  mapScale = Math.max(baseline, mapW * RES / worldW, mapH * RES / worldH);
  const st = $('stage').style;
  st.width = `${stageW}px`;
  st.height = `${stageH}px`;
  st.setProperty('--stage-width', `${stageW}px`);
  st.setProperty('--stage-height', `${stageH}px`);
  st.setProperty('--map-width', `${mapW}px`);
  st.setProperty('--side-width', `${sideW}px`);
  st.setProperty('--log-height', `${logHeight}px`);
  st.setProperty('--map-height', `${mapH}px`);
  st.setProperty('--stage-scale', String(s));
  st.setProperty('--touch-size', `${44 / s}px`);
  st.setProperty('--touch-font', `${(vi ? 18 : 14) / s}px`);
  st.transform = `scale(${s})`;
  st.left = `${x + left}px`;
  st.top = `${y + top + portraitHint}px`;
  const canvasW = Math.max(1, Math.min(worldW, Math.round(mapW * RES / mapScale)));
  const canvasH = Math.max(1, Math.min(worldH, Math.round(mapH * RES / mapScale)));
  const cam = scene?.cameras.main;
  const center = cam ? [cam.scrollX + cam.width / 2, cam.scrollY + cam.height / 2] : null;
  if (game.scale.zoom !== mapScale / RES) game.scale.setZoom(mapScale / RES);
  if (game.canvas.width !== canvasW || game.canvas.height !== canvasH) {
    game.scale.resize(canvasW, canvasH);
    if (cam && center && inBattle) {
      cam.centerOn(center[0], center[1]);
      scene?.onCameraChange();
    }
  }
  else game.scale.refresh();
  game.canvas.style.width = `${mapW}px`;
  game.canvas.style.height = `${mapH}px`;
  anchorBattleMenu();
  queueLogPreview();
  if ($('screen').querySelector('.scene.field')) frameStoryCamera(storyCamera.x, storyCamera.y);
}
addEventListener('resize', fit);
visualViewport?.addEventListener('resize', fit);
visualViewport?.addEventListener('scroll', fit);
touchLayout.addEventListener('change', fit);
let fitQueued = false;
new MutationObserver(() => {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fit(); });
}).observe($('stage'), { attributes: true, subtree: true, attributeFilter: ['hidden'] });

/** 小地图坐标取显示矩形，独立于舞台与高分辨率画布的缩放。 */
const minimap = $('minimap') as HTMLCanvasElement;
let mapGesture: { id: number; dx: number; dy: number } | undefined;
const minimapPoint = (e: PointerEvent) => {
  const r = minimap.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * b.w * CELL, y: (e.clientY - r.top) / r.height * b.h * CELL };
};
minimap.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || mapGesture || !scene.canPan()) return;
  e.preventDefault();
  const p = minimapPoint(e), cam = scene.cameras.main;
  const inside = p.x >= cam.scrollX && p.x <= cam.scrollX + cam.width && p.y >= cam.scrollY && p.y <= cam.scrollY + cam.height;
  mapGesture = { id: e.pointerId, dx: inside ? p.x - cam.scrollX : cam.width / 2, dy: inside ? p.y - cam.scrollY : cam.height / 2 };
  minimap.setPointerCapture(e.pointerId);
  // 金框内按下保留抓取偏移，点按松手时仍强制以该点居中。
  if (!inside) scene.panTo(p.x - mapGesture.dx, p.y - mapGesture.dy);
});
let mapMoved = false;
minimap.addEventListener('pointermove', (e) => {
  if (mapGesture?.id !== e.pointerId) return;
  mapMoved = true;
  const p = minimapPoint(e);
  scene.panTo(p.x - mapGesture.dx, p.y - mapGesture.dy);
});
minimap.addEventListener('pointerup', (e) => {
  if (mapGesture?.id !== e.pointerId) return;
  if (!mapMoved) { const p = minimapPoint(e), cam = scene.cameras.main; scene.panTo(p.x - cam.width / 2, p.y - cam.height / 2); }
  mapGesture = undefined;
  mapMoved = false;
  if (minimap.hasPointerCapture(e.pointerId)) minimap.releasePointerCapture(e.pointerId);
});
const clearMapGesture = () => { mapGesture = undefined; mapMoved = false; };
minimap.addEventListener('pointercancel', clearMapGesture);
minimap.addEventListener('lostpointercapture', clearMapGesture);
addEventListener('blur', clearMapGesture);
minimap.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  e.stopPropagation();
  const cam = scene.cameras.main;
  scene.panTo(cam.scrollX + d[0] * CELL * 2, cam.scrollY + d[1] * CELL * 2);
});

game.events.once('ready', () => {
  scene = game.scene.getScene('battle') as BattleScene;
  const start = () => {
    scene.onCell = (x, y, touch) => void onCell(x, y, touch);
    scene.onCancel = cancel;
    // 下令菜单、对白与演出进行中锁定手动镜头，避免菜单脱离部队或抢过自动跟随。
    scene.canPan = () => (mode === 'idle' || mode === 'unit' || mode === 'target') && !answer && !trainerOpen && !gateOpen && !isSupportOpen() && !moreDialog.open && !modePicker.open && !skillBooksDialog.open && !unitSkillDialog.open && !unitDetailDialog.open && !reportDialog.open && $('screen').hidden && saveListEl()?.hidden !== false && !document.body.classList.contains('system-open');
    scene.onCameraChange = () => scene.drawMinimap(minimap);
    let minimapAt = 0;
    scene.events.on('postupdate', () => {
      if (scene.time.now - minimapAt < 80) return;
      minimapAt = scene.time.now;
      scene.drawMinimap(minimap);
    });
    scene.onHover = (x, y) => {
      if (reportDialog.open || unitSkillDialog.open || unitDetailDialog.open) return;
      renderTile(x, y);
      const target = unitAt(b, x, y);
      if (mode === 'target') pick?.preview(target);
      if (mode === 'unit' && sel) {
        if (target && attackTargets(b, sel).includes(target)) forecast(attackForecast(b, sel, target));
        else if (!target && !sel.moved && selectedStops.some(([cx, cy]) => cx === x && cy === y)) {
          const foes = attackTargets(b, sel, x, y);
          forecast(foes.length ? `移至此处可攻击\n${foes.map(t => t.name).join('、')}` : '移至此处无攻击目标');
        } else forecast();
      }
      const pinned = b.combatMode === 'special' && inspected?.on ? inspected : null;
      const u = pinned ?? target ?? sel ?? shown;
      if (u !== shown) renderUnit(u);
    };
    scene.setAnimSpeed(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ANIM_SPEEDS[animSpeedIndex].v);
    scene.setCameraFollow(cameraFollow);
    scene.setBattleUnitSize(preferredBattleUnitSize);
    scene.setBattleAttackRate(preferredBattleAttackRate);
    scene.setBattleHpPlacement(preferredBattleHpPlacement);
    if (import.meta.env.DEV) {
      // 仅开发模式：供调试与自动化测试读取状态
      if (params.has('fast')) (scene.speed = 0), (autoTalk = true);
      Object.assign(window, { __yjz: { get b() { return b; }, get story() { return story; }, get mode() { return mode; }, get battlePresentation() { return combatMode === 'special' ? 'grid' : 'cutin'; }, get combatMode() { return combatMode; }, get bgm() { return bgmKey; }, get bgmSrc() { return audio.src; }, bgmLog: () => [...bgmLog], banners: () => [...banners], scene, level: lvOf, sfx: sfxLog, sfxDiagnostics, sfxEnabled, duel: playDuel, banner, present, openSaveList, saveStorage: { getItem: (key: string) => saveStorage.getItem(key), setItem: (key: string, value: string) => { saveStorage.setItem(key, value); if (key === SAVE_LIST_KEY) saveListCache = parseStoredList(value); if (key === AUTO_SAVE_KEY) { try { const entry = JSON.parse(value) as SaveEntry; autoSaveCache = entry?.battle && validSave(entry) ? entry : null; } catch { autoSaveCache = null; } } return saveStorage.flush(); }, removeItem: (key: string) => { saveStorage.removeItem(key); if (key === SAVE_LIST_KEY) saveListCache = blankList(); if (key === AUTO_SAVE_KEY) autoSaveCache = null; return saveStorage.flush(); }, flush: () => saveStorage.flush() }, get trainerOpen() { return trainerOpen; }, get gateOpen() { return gateOpen; } } });
    }
    if (demo) {
      // 演示流程的特写演员是现画的一张图集，直接放进贴图缓存，清单里按键引用
      const t = scene.textures.createCanvas(`actor:${DEMO_ACTOR.sheet}`, 6 * DEMO_ACTOR.frameWidth, DEMO_ACTOR.frameHeight)!;
      drawDemoActor(t.getContext());
      for (let i = 0; i < 6; i++) t.add(i, 0, i * DEMO_ACTOR.frameWidth, 0, DEMO_ACTOR.frameWidth, DEMO_ACTOR.frameHeight);
      t.refresh();
      scene.manifest = { cutin: { actors: { '*': DEMO_ACTOR } } };
    }
    // 开局先找到第一场战斗，把它的地图摆在标题画面背后
    const first = CAMPAIGN.steps.find((s) => s.t === 'battle') as Extract<Step, { t: 'battle' }> | undefined;
    const lv = (first ? lvOf(first.level) : level('sishui')) ?? DEMO_LEVELS[0];
    b = newBattle(lv, 1, undefined, { combatMode }).b;
    void scene.setBattle(b);
    renderUnit(null);
    fit();
    void Promise.all([document.fonts.load('12px Pixel'), document.fonts.load('20px PixelVN').catch(() => []), initializeSaveStorage()])
      .then(() => showTitle(saveStorage.invalidKeys.length ? '检测到无法解密的本地存档；可尝试导入备份。' : ''))
      .catch((error) => showTitle(error instanceof Error ? `存档加密初始化失败：${error.message}` : '存档加密初始化失败。'));
  };
  scene.sys.settings.status >= Phaser.Scenes.RUNNING ? start() : scene.events.once('ready', start);
});
