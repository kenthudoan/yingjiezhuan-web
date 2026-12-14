import * as Phaser from 'phaser';
import {
  battleUnitTransform, fitFormation, formationNeighbours, opaqueFrameBounds, HP_GAP, HP_HEIGHT,
  type Neighbours, type OpaqueBounds, DEFAULT_BATTLE_ATTACK_RATE, DEFAULT_BATTLE_HP_PLACEMENT, DEFAULT_BATTLE_UNIT_SIZE,
  type BattleAttackRate, type BattleHpPlacement, type BattleUnitSize,
} from './battle-display';
import { facesLeft } from './facing';
import { drawBattleMeter, HP_TEAM } from './battle-meter';
import { gridOfficer, shotOf, shotPose, type Shot } from './grid-officers';
import { allCaocaoActors, caocaoActors, caocaoFacing, type SpriteFacing } from './caocao-sprites';
import { TOKEN_COLUMNS, tokenColumn } from './token-art';
import { playSfx } from './audio';
import { makeContact } from './grid-contact';
import { contactPoint, impactRecoil, pivotForBend, swingAt } from './grid-motion';
import { contactOf, type ContactKind } from './contact-sound';
import { sfxOf } from './sfx-map';
import { strategySpec } from './data/strategies';
import { TB, bySlot, maxHp } from './rules/core';
import { PASSIVE_SKILLS } from './rules/skills';
import { levelOf } from './rules/turn';
import { convert, gameFont } from './zh';
import type { Battle, Ev, Unit } from './rules/types';

/** 画布像素与舞台单位之比：战场按 3 倍分辨率画，再缩回舞台里的 416×384，放大后仍然清晰。 */
export const RES = 3;
export const CELL = 32 * RES;
export const VIEW_W = 416; // 舞台单位
export const VIEW_H = 384;
const FONT = { fontFamily: '"Pixel", monospace', fontSize: '36px', stroke: '#000000', strokeThickness: 6 };
const FX = ['slash_03', 'scratch_01', 'trace_06', 'flame_05', 'flame_06', 'smoke_04', 'star_06', 'circle_02', 'circle_05', 'twirl_01', 'scorch_01'];
/** 原版 MAIN.EXE 的 16 色 VGA 调色板（slot 1）：黑、橙、绿、金、亮蓝。特效贴图是白色剪影，运行时染成这几种原版色。 */
const [INK, CINNABAR, GREEN, GOLD, PURPLE] = [0x000000, 0xef6500, 0x00ba75, 0xffcf55, 0x8acfff];
/** 策略演出用的补充色：水蓝、土黄、紫、火药的橙黄。 */
const [WATER, EARTH, VIOLET, BLAST] = [0x4f9fd8, 0xa48a62, 0xb07be0, 0xffa53d];

/** 策略的演出家族。原版一条策略一个花样，这里按效果归成八类，每类一套固定的起势与命中演出。 */
export type CastMood = 'fire' | 'water' | 'rock' | 'mind' | 'rally' | 'gloom' | 'heal' | 'blast';

/** 由策略数据推演出家族：攻击系按编号分火/水/石，其余按效果分扰心、振气、丧气、回复，爆彈单独一类。 */
export function castMood(id: number): CastMood {
  if (id === 36) return 'blast';
  const s = strategySpec(id);
  if (!s) return 'fire';
  if (s.effects.some((e) => e.type === 'damage')) return (['fire', 'water', 'rock'] as const)[Math.trunc(id / 5)] ?? 'fire';
  if (s.effects.some((e) => e.type === 'status')) return 'mind';
  if (s.effects.some((e) => e.type === 'heal')) return 'heal';
  const m = s.effects.find((e) => e.type === 'morale');
  return m && (m.amount ?? 0) < 0 ? 'gloom' : 'rally';
}
const MOOD_TINT: Record<CastMood, number> = { fire: CINNABAR, water: WATER, rock: EARTH, mind: VIOLET, rally: GOLD, gloom: 0x9a4a4a, heal: GREEN, blast: BLAST };

/** 画面素材清单 public/assets/manifest.json：每一关用哪张地图、哪张棋子图（相对 assets/）。 */
export interface Manifest {
  /** static：这一关的静态特写图目录（scene.png + unit-N.png），配好帧动画演员时不会显示。 */
  levels?: Record<string, { map?: string; tokens?: string; static?: string }>;
  /** 战斗特写：攻击时盖在战场上的一条横幅，左攻右守，按兵力摆放同兵种演员。不写就没有特写。 */
  cutin?: { background?: string; actors: Record<string, Actor> }; // 演员按部队名字、`cls兵种号`、`*` 的顺序找
}
/** 特写里的一个演员：一张等宽等高的帧图集（图本身朝右），加各动作的帧序列。 */
export interface Actor {
  sheet: string; // 清单文件相对 assets/；本地图集以此作为稳定纹理键。
  localUrl?: string; // 可选本机打包图，用本地路径，不走网络。
  animSet?: string; // 同一张图的多方向动画各用独立键，纹理仍只装一次。
  frameWidth: number;
  frameHeight: number;
  scale?: number; // 显示倍数；不写就放大到横幅高度的八成
  anims: Record<'idle' | 'attack' | 'hurt', { frames: number[]; fps: number; impact?: number }>
    & { walk?: { frames: number[]; fps: number } }; // impact：attack 的第几帧算命中，不写 = 最后一帧
}
/** 清单里没有图的关卡用占位画法，这是各地形码的底色（平原、树林、山地、河流、桥梁、城墙…）。 */
const TERRAIN_TINT = ['#cdbb8a', '#5f8f4e', '#9a7b55', '#4f86c6', '#b08a5a', '#77777f', '#b9b4a8', '#a9c078', '#d9a05a', '#6d5a48',
  '#8f8f99', '#c2a878', '#a58a5c', '#8a6f48', '#c9b38a', '#d6b95a', '#e0c040', '#c8a070', '#d8562e', '#3f6fb0'];

/** 我军 0、友军 1、敌军 2。 */
export const sideOf = (u: Unit) => (u.slot >= 15 ? 2 : u.mode === 7 ? 0 : 1);
const ORIGINAL_SIDES = [0x8acfff, GREEN, CINNABAR] as const;
const mid = (c: number) => c * CELL + CELL / 2;
type GridFigure = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
type StandingOutline = { width: number; x: number; top: number; bottom: number };
const leanDirection = (dx: number, dy: number) => dx ? Math.sign(dx) : Math.sign(dy || 1) * .4;

/** 战场画面：只负责画地图、棋子和播放规则层给出的事件，不做任何结算。 */
export class BattleScene extends Phaser.Scene {
  b!: Battle;
  speed = 1; // 动画时长倍率；系统要求减少动效时为 0
  private get gridCombat() { return this.b?.combatMode === 'special'; }
  onCell: (x: number, y: number, touch?: boolean) => void = () => {};
  onHover: (x: number, y: number) => void = () => {};
  onCancel: () => void = () => {};
  canPan: () => boolean = () => true;
  onCameraChange: () => void = () => {};
  private tokens = new Map<number, Phaser.GameObjects.Image>();
  manifest: Manifest = {};
  private ready = new Map<Actor, string>(); // 图集已装好、帧表查过的演员 → 贴图键
  private map?: Phaser.GameObjects.Image;
  private mirror = true; // 棋子图本身朝右，朝左靠镜像；占位棋子上写着字，不镜像
  private perUnit = false; // 占位棋子按部队序号取帧；原版棋子图按兵种与阵营取帧
  private tokenColumns = TOKEN_COLUMNS; // 每组动作的逻辑列数，不是紧凑图集的物理宽度
  private hp = new Map<number, number>(); // 画面上显示的兵力：事件一条条播，数字跟着一步步变
  private gridActorsAtImpact = new Map<number, GridFigure>();
  private gridStanding = new Map<number, StandingOutline>();
  private damageTrail?: { slot: number; hp: number; at: number; duration: number };
  private neighbours = new Map<number, Neighbours>();
  private opaqueIdleBounds = new WeakMap<Phaser.Textures.Frame, { first: OpaqueBounds; box: OpaqueBounds }>();
  private silhouetteContext?: CanvasRenderingContext2D | null;
  private breath = new Map<number, number>(); // 每个棋子上一次的待机帧，错开相位
  private moving = new Set<number>();
  private mapPoses = new Map<number, { x: number; y: number; pose: SpriteFacing }>();
  private marks!: Phaser.GameObjects.Graphics;
  private officerMarks!: Phaser.GameObjects.Graphics;
  private cursor!: Phaser.GameObjects.Graphics;
  private keys!: Phaser.Types.Input.Keyboard.CursorKeys;
  private cameraFollow = true;
  private pointerOnCanvas = false;
  private pointerX = 0;
  private pointerY = 0;
  private pointerClientX = 0;
  private pointerClientY = 0;
  private autoFollowing = false;
  private hoverCell = '';
  private edgeCheckAt = -Infinity;
  private edgeBlocked = false;
  private pointerTouch = false;
  private gesture?: { id: number; x: number; y: number; scrollX: number; scrollY: number; dragging: boolean };
  private cameraPosition = '';

  private get viewW() { return this.game.canvas.width; }
  private get boardRim() { return Math.ceil(8 / this.game.scale.zoom + 2); }
  private get viewH() { return this.game.canvas.height; }

  constructor() {
    super('battle');
  }

  preload() {
    this.load.json('manifest', 'assets/manifest.json');
    for (const key of FX) this.load.image(key, `assets/fx/${key}.png`);
  }

  create() {
    this.manifest = this.cache.json.get('manifest') ?? {};
    this.marks = this.add.graphics().setDepth(1);
    this.officerMarks = this.add.graphics().setName('board-officer-marks').setDepth(1.8);
    this.cursor = this.add.graphics().setDepth(1.5);
    this.keys = this.input.keyboard!.createCursorKeys();
    this.input.mouse?.disableContextMenu();
    const canvas = this.game.canvas;
    const position = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * this.viewW / r.width, y: (e.clientY - r.top) * this.viewH / r.height };
    };
    const down = (e: PointerEvent) => {
      if (e.button === 2) { this.clearGesture(); return this.onCancel(); }
      if (this.gesture || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const p = position(e);
      this.trackPointer(p.x, p.y, e.pointerType !== 'mouse');
      const cam = this.cameras.main;
      this.gesture = { id: e.pointerId, x: p.x, y: p.y, scrollX: cam.scrollX, scrollY: cam.scrollY, dragging: false };
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (this.gesture && this.gesture.id !== e.pointerId) return;
      const p = position(e);
      this.trackPointer(p.x, p.y, e.pointerType !== 'mouse');
      const g = this.gesture;
      if (g) {
        // 阈值按实际屏幕像素计算，舞台放大或缩小时手感保持一致。
        const r = canvas.getBoundingClientRect();
        if (!g.dragging && Math.hypot((p.x - g.x) * r.width / this.viewW, (p.y - g.y) * r.height / this.viewH) >= 7) {
          g.dragging = true;
          if (this.canPan()) canvas.classList.add('dragging');
        }
        if (g.dragging && this.canPan()) this.panTo(g.scrollX - (p.x - g.x), g.scrollY - (p.y - g.y));
      }
      if (!g?.dragging) this.hoverPointer();
    };
    const up = (e: PointerEvent) => {
      const g = this.gesture;
      if (!g || g.id !== e.pointerId) return;
      const p = position(e);
      this.clearGesture();
      this.trackPointer(p.x, p.y, e.pointerType !== 'mouse');
      const r = canvas.getBoundingClientRect();
      const distance = Math.hypot((p.x - g.x) * r.width / this.viewW, (p.y - g.y) * r.height / this.viewH);
      if (g.dragging || distance >= 7 || p.x < 0 || p.y < 0 || p.x >= this.viewW || p.y >= this.viewH) return;
      const world = this.cameras.main.getWorldPoint(p.x, p.y);
      this.hover(Math.floor(world.x / CELL), Math.floor(world.y / CELL));
      this.onCell(Math.floor(world.x / CELL), Math.floor(world.y / CELL), e.pointerType !== 'mouse');
    };
    const leave = () => { this.pointerOnCanvas = false; this.pointerTouch = false; this.clearGesture(); };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', leave);
    canvas.addEventListener('lostpointercapture', leave);
    const pointerLeave = () => { if (!this.gesture) { this.pointerOnCanvas = false; this.pointerTouch = false; } };
    canvas.addEventListener('pointerleave', pointerLeave);
    this.game.events.on(Phaser.Core.Events.BLUR, leave);
    const resize = (size: Phaser.Structs.Size) => {
      if (this.cameras.main.width === size.width && this.cameras.main.height === size.height) return;
      this.clearGesture();
      this.pointerOnCanvas = false;
      this.hoverCell = '';
      this.cameras.main.setSize(size.width, size.height);
      this.refreshFormation();
      this.onCameraChange();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, resize);
    this.events.once('shutdown', () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', leave);
      canvas.removeEventListener('lostpointercapture', leave);
      canvas.removeEventListener('pointerleave', pointerLeave);
      this.game.events.off(Phaser.Core.Events.BLUR, leave);
      this.scale.off(Phaser.Scale.Events.RESIZE, resize);
    });
    this.events.emit('ready');
  }

  update(_time: number, delta: number) {
    const cam = this.cameras.main;
    const step = 8 * RES * delta / 16.67;
    if (this.canPan()) {
      if (this.keys.left.isDown) cam.scrollX -= step;
      if (this.keys.right.isDown) cam.scrollX += step;
      if (this.keys.up.isDown) cam.scrollY -= step;
      if (this.keys.down.isDown) cam.scrollY += step;
    }
    const edge = 28;
    const atEdge = this.pointerX < edge || this.pointerX > this.viewW - edge || this.pointerY < edge || this.pointerY > this.viewH - edge;
    if (this.pointerOnCanvas && !this.pointerTouch && !this.gesture && atEdge && !this.autoFollowing && this.canPan() && !this.overlayBlocksEdgeScroll()) {
      const speed = 5 * RES * delta / 16.67;
      if (this.pointerX < edge) cam.scrollX -= speed;
      else if (this.pointerX > this.viewW - edge) cam.scrollX += speed;
      if (this.pointerY < edge) cam.scrollY -= speed;
      else if (this.pointerY > this.viewH - edge) cam.scrollY += speed;
    }
    // 镜头卷动时鼠标即使停着也要更新世界格，普通帧由同格缓存直接返回。
    if (this.b) {
      cam.setScroll(Phaser.Math.Clamp(cam.scrollX, 0, Math.max(0, this.b.w * CELL - this.viewW)), Phaser.Math.Clamp(cam.scrollY, 0, Math.max(0, this.b.h * CELL - this.viewH)));
      const position = `${cam.scrollX},${cam.scrollY}`;
      if (position !== this.cameraPosition) { this.cameraPosition = position; this.onCameraChange(); }
    }
    if (this.pointerOnCanvas && !this.gesture?.dragging && !this.pointerTouch) this.hoverPointer();
    this.breathe();
    this.drawOfficerMarks();
  }

  private trackPointer(x: number, y: number, touch: boolean) {
    this.pointerOnCanvas = true;
    this.pointerX = x;
    this.pointerY = y;
    this.pointerTouch = touch;
    const r = this.game.canvas.getBoundingClientRect();
    this.pointerClientX = r.left + x * r.width / this.viewW;
    this.pointerClientY = r.top + y * r.height / this.viewH;
    this.edgeCheckAt = -Infinity;
  }

  private clearGesture() {
    this.gesture = undefined;
    this.game.canvas.classList.remove('dragging');
  }

  /** 手动定位一律夹在地图内；小地图强制居中，不受 focus 的可见性提前返回影响。 */
  panTo(x: number, y: number) {
    if (!this.b || !this.canPan()) return;
    this.cameras.main.setScroll(Phaser.Math.Clamp(x, 0, Math.max(0, this.b.w * CELL - this.viewW)), Phaser.Math.Clamp(y, 0, Math.max(0, this.b.h * CELL - this.viewH)));
    this.onCameraChange();
  }

  /** 演出时长倍率：越小动作越快，0 省去演出。系统菜单里改，存档不参与。 */
  setAnimSpeed(multiplier: number) {
    this.speed = Math.max(0, multiplier);
  }

  private preferredUnitSize: BattleUnitSize = DEFAULT_BATTLE_UNIT_SIZE;
  private hpPlacement: BattleHpPlacement = DEFAULT_BATTLE_HP_PLACEMENT;
  private attackRate: BattleAttackRate = DEFAULT_BATTLE_ATTACK_RATE;
  // Sample at the start of an event. A settings change cannot split one attack's
  // frame clock, impact and cleanup across different speeds.
  private attackMotion?: number;
  private get motionDuration() { return this.attackMotion ?? this.speed; }
  setBattleAttackRate(value: BattleAttackRate) { this.attackRate = value; }
  setBattleHpPlacement(value: BattleHpPlacement) {
    this.hpPlacement = value;
    this.refreshFormation();
    this.drawOfficerMarks();
  }
  setBattleUnitSize(value: BattleUnitSize) {
    if (value === this.preferredUnitSize) return;
    this.preferredUnitSize = value;
    this.refreshBattleSprites();
  }

  private tileUnitScale(u: Unit, sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, fit = 1) {
    const { scale, originY } = battleUnitTransform(this.gridCombat ? 'special' : 'normal', this.preferredUnitSize, sprite.texture.key);
    const neighbours = this.gridCombat && this.neighbours.get(u.slot);
    if (neighbours && sprite.width === CELL && sprite.height === CELL) {
      const { box } = this.standingBounds(u, sprite);
      const footprint = sprite.flipX ? { ...box, left: sprite.width - box.right, right: sprite.width - box.left } : box;
      const pose = fitFormation(footprint, CELL, this.preferredUnitSize, fit * scale, this.hpPlacement, neighbours, sprite.rotation);
      return sprite.setOrigin(pose.originX, pose.originY).setScale(pose.scale);
    }
    return sprite.setOrigin(.5, originY).setScale(fit * scale);
  }

  /** 用已显示的站位，不提前泄露整回合预结算的移动、增援或撤退。 */
  private refreshFormation() {
    if (!this.gridCombat) { this.neighbours.clear(); return; }
    const cells = this.b.units.flatMap(u => {
      const s = this.tokens.get(u.slot);
      return s && (s.visible || this.gridActorsAtImpact.has(u.slot))
        ? [{ slot: u.slot, x: Math.floor(s.x / CELL), y: Math.floor(s.y / CELL), u, s }] : [];
    });
    this.neighbours = formationNeighbours(cells, { w: this.b.w, h: this.b.h, rim: this.boardRim });
    for (const { u, s } of cells) this.tileUnitScale(u, s);
  }

  /** 模式开关只刷新贴图：不重开战斗，不动相机、单位、血量、存档或当前回合。 */
  refreshBattleSprites() {
    this.b?.units.forEach(u => {
      const s = this.tokens.get(u.slot);
      if (!s) return;
      this.paintToken(s, u, u.acted && this.b.stage === 'player' && u.mode === 7);
      if (!s.texture.key.startsWith('actor:caocao/')) s.setFlipX(this.mirror && facesLeft(this.b, u));
    });
    this.breath.clear();
    this.refreshFormation();
    this.drawOfficerMarks();
  }

  getAnimSpeed() {
    return this.speed;
  }

  setCameraFollow(enabled: boolean) {
    this.cameraFollow = enabled;
    if (!enabled) {
      this.cameras.main.stopFollow();
      this.autoFollowing = false;
    }
  }

  isCameraFollowEnabled() {
    return this.cameraFollow;
  }

  private overlayBlocksEdgeScroll() {
    const now = performance.now();
    if (now - this.edgeCheckAt >= 100) {
      this.edgeCheckAt = now;
      this.edgeBlocked = document.elementFromPoint(this.pointerClientX, this.pointerClientY) !== this.game.canvas;
    }
    return this.edgeBlocked;
  }

  private hoverPointer() {
    const world = this.cameras.main.getWorldPoint(this.pointerX, this.pointerY);
    this.hover(Math.floor(world.x / CELL), Math.floor(world.y / CELL));
  }

  private moveUnavailable(u: Unit) {
    return u.moved || u.acted || u.confused;
  }

  /**
   * 原版待机不是把棋子拉长、上下抖动，而是 HEXZCHR 的两张站立帧交替。
   * 每支部队错开半拍，画面有轻微生命感但脚底和比例始终不变。
   */
  private breathe() {
    if (!this.speed) return;
    const frame = Math.floor(this.time.now / 420);
    this.tokens.forEach((s, slot) => {
      const u = this.b?.units.find((v) => v.slot === slot);
      // 攻击期间由动作时钟独占姿态，包括没有独立动作图集的棋子。
      if (this.gridActorsAtImpact.has(slot)) return;
      if (!s.visible || this.moving.has(slot) || this.tweens.isTweening(s)) {
        this.breath.set(slot, -1);
        if (u) s.setAngle(u.confused ? -16 : 0);
        return;
      }
      if (!u) return;
      const acted = u.acted && this.b.stage === 'player' && u.mode === 7;
      const phase = this.moveUnavailable(u) ? 0 : (frame + slot) % 2;
      const row = (acted ? 2 : 0) + phase;
      if (this.breath.get(slot) !== row) {
        this.paintToken(s, u, acted, phase === 1);
        this.breath.set(slot, row);
      }
    });
  }

  /**
   * 换一场战斗（开局或读档）：按清单装载这一关的图，重摆全部棋子。
   * 地图是一整张图，拉伸到 w×h 格；棋子图每格 CELL 见方，按「兵种×2+阵营」取帧，
   * 站立 / 行走 / 已行动各占一行。没有图时退化成每支部队一张占位图。
   */
  async setBattle(b: Battle) {
    this.clearGesture();
    this.pointerOnCanvas = false;
    this.b = b;
    this.tweens.killAll();
    this.moving.clear();
    this.gridActorsAtImpact.clear();
    this.gridStanding.clear();
    this.damageTrail = undefined;
    this.mapPoses.clear();
    const [mapKey, tokKey] = [`map:${b.level}`, `tokens:${b.level}`];
    const art = this.manifest.levels?.[b.level];
    const lv = levelOf(b);
    const mapPath = art?.map ?? lv?.map;
    const tokPath = art?.tokens ?? lv?.tokens;
    // 连同升职、变兵种和援军可能用到的人设一起备好。模式切换本身不等待新下载。
    const actors = [...new Set([...b.units.flatMap((u) => [this.actorOf(u), gridOfficer(u)]), ...allCaocaoActors()])].filter((ac): ac is Actor => !!ac && !this.ready.has(ac));
    const bg = this.manifest.cutin?.background;
    let loading = false;
    const queued = new Set<string>();
    const want = (key: string, queue: () => void) => {
      if (this.textures.exists(key) || queued.has(key)) return;
      queued.add(key); queue(); loading = true;
    };
    if (mapPath) want(mapKey, () => this.load.image(mapKey, `assets/${mapPath}`));
    if (tokPath) want(tokKey, () => this.load.spritesheet(tokKey, `assets/${tokPath}`, { frameWidth: CELL, frameHeight: CELL }));
    if (bg) want('cutin:bg', () => this.load.image('cutin:bg', `assets/${bg}`));
    for (const ac of actors) want(`actor:${ac.sheet}`, () => this.load.spritesheet(`actor:${ac.sheet}`, ac.localUrl ?? `assets/${ac.sheet}`, { frameWidth: ac.frameWidth, frameHeight: ac.frameHeight }));
    if (loading) await new Promise<void>((done) => (this.load.once('complete', () => done()), this.load.start()));
    if (this.b !== b) return; // 装载期间又换了一场
    actors.forEach((ac) => this.prepare(ac));
    this.mirror = this.textures.exists(tokKey);
    this.perUnit = !this.mirror;
    if (this.mirror) {
      const texture = this.textures.get(tokKey);
      // 帧号连续，紧凑排版不影响编号；不足 188 帧的旧图集仍按原宽度取列。
      this.tokenColumns = texture.frameTotal - 1 >= TOKEN_COLUMNS * 4
        ? TOKEN_COLUMNS : Math.round(texture.getSourceImage().width / CELL);
    }
    this.placeholders(b, mapKey, tokKey);
    this.map?.destroy();
    this.map = this.add.image(0, 0, mapKey).setOrigin(0).setDisplaySize(b.w * CELL, b.h * CELL);
    this.tokens.forEach((s) => s.destroy());
    this.tokens.clear();
    this.hoverCell = '';
    this.cursor.clear();
    this.marks.clear();
    b.units.forEach((u) => this.tokens.set(u.slot, this.add.image(0, 0, tokKey, this.frameOf(u, false))));
    this.cameras.main.setBounds(0, 0, b.w * CELL, b.h * CELL);
    this.cameras.main.stopFollow();
    this.autoFollowing = false;
    this.sync();
  }

  /** 小地图沿用本关地图图像；兵点取演出中的实际位置，金框对应当前视野。 */
  drawMinimap(canvas: HTMLCanvasElement) {
    if (!this.b || !this.map) return;
    const { w, h } = this.b;
    if (canvas.width !== w * 4 || canvas.height !== h * 4) {
      canvas.width = w * 4;
      canvas.height = h * 4;
      const scale = Math.min(122 / canvas.width, 64 / canvas.height);
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.map.texture.getSourceImage() as HTMLImageElement, 0, 0, canvas.width, canvas.height);
    for (const u of this.b.units) {
      const t = this.tokens.get(u.slot);
      if (!t?.visible) continue;
      const x = Math.round(t.x / CELL * 4), y = Math.round(t.y / CELL * 4);
      g.fillStyle = '#000000';
      g.fillRect(x - 2, y - 2, 5, 5);
      const sideColor = (this.gridCombat ? HP_TEAM : ORIGINAL_SIDES)[sideOf(u)];
      g.fillStyle = this.moveUnavailable(u) ? '#8c8c8c' : '#' + sideColor.toString(16).padStart(6, '0');
      g.fillRect(x - 1, y - 1, 3, 3);
    }
    const cam = this.cameras.main;
    const [x, y] = [cam.scrollX / CELL * 4, cam.scrollY / CELL * 4];
    const [vw, vh] = [Math.min(this.viewW / CELL * 4, canvas.width), Math.min(this.viewH / CELL * 4, canvas.height)];
    g.strokeStyle = '#000000';
    g.lineWidth = 3;
    g.strokeRect(x + 1.5, y + 1.5, vw - 3, vh - 3);
    g.strokeStyle = '#ffcf55';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, vw - 1, vh - 1);
  }

  /** 清单里没有图（或图没装上）的关卡：地图按地形涂色并写上地形名的头一个字，棋子是阵营色圆片加名字的头一个字。 */
  private placeholders(b: Battle, mapKey: string, tokKey: string) {
    if (!this.textures.exists(mapKey)) {
      const t = this.textures.createCanvas(mapKey, b.w * 32, b.h * 32)!;
      const g = t.getContext();
      Object.assign(g, { font: '15px sans-serif', textAlign: 'center', textBaseline: 'middle' });
      b.terrain.forEach((code, i) => {
        const [x, y] = [(i % b.w) * 32, Math.floor(i / b.w) * 32];
        g.fillStyle = TERRAIN_TINT[code] ?? '#888888';
        g.fillRect(x, y, 32, 32);
        g.strokeStyle = 'rgba(0, 0, 0, 0.18)';
        g.strokeRect(x + 0.5, y + 0.5, 31, 31);
        g.fillStyle = 'rgba(0, 0, 0, 0.6)';
        if (code) g.fillText(convert(TB.terrainNames[code] ?? '?')[0], x + 16, y + 17);
      });
      t.refresh();
    }
    if (!this.textures.exists(tokKey)) {
      const n = b.units.length;
      const t = this.textures.createCanvas(tokKey, n * CELL, 2 * CELL)!;
      const g = t.getContext();
      Object.assign(g, { font: `${CELL * 0.44}px sans-serif`, textAlign: 'center', textBaseline: 'middle', lineWidth: 5, strokeStyle: '#151515' });
      b.units.forEach((u, i) => [0, 1].forEach((row) => {
        const [cx, cy] = [i * CELL + CELL / 2, row * CELL + CELL / 2];
        g.fillStyle = row ? '#8c8c8c' : ['#2f6fd0', '#2f9a5a', '#c8442e'][sideOf(u)];
        g.beginPath();
        g.arc(cx, cy, CELL * 0.42, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#ffffff';
        g.fillText(convert(u.name)[0], cx, cy + 3);
        t.add(i + row * n, 0, i * CELL, row * CELL, CELL, CELL);
      }));
      t.refresh();
    }
  }

  private actorOf(u: Unit): Actor | undefined {
    const all = this.manifest.cutin?.actors;
    return all?.[u.name] ?? all?.[`cls${u.cls}`] ?? all?.['*'];
  }
  /** 地图内四向棋子；剧情头像与普通横幅仍从旧清单取图。 */
  private gridActorOf(u: Unit, target?: Unit) {
    const face = facesLeft(this.b, u) ? 1 : 2;
    const pose = target ? caocaoFacing(target.x - u.x, target.y - u.y, face) : face;
    const imported = this.gridCombat ? caocaoActors(u, true, sideOf(u))?.[pose] : undefined;
    if (imported && this.ready.has(imported)) return imported;
    const officer = this.gridCombat ? gridOfficer(u) : undefined;
    return officer && this.ready.has(officer) ? officer : this.actorOf(u);
  }

  private paintToken(s: Phaser.GameObjects.Image, u: Unit, acted: boolean, stride = false, stepPose?: SpriteFacing) {
    const remembered = this.mapPoses.get(u.slot);
    const pose = stepPose ?? (remembered?.x === u.x && remembered.y === u.y ? remembered.pose : (facesLeft(this.b, u) ? 1 : 2));
    const candidate = this.gridCombat ? caocaoActors(u, true, sideOf(u))?.[pose] : undefined;
    const imported = candidate && this.ready.has(candidate) ? candidate : undefined;
    const rider = imported ?? (this.gridCombat && !this.perUnit ? gridOfficer(u) : undefined);
    const key = rider && this.ready.get(rider);
    const texture = key || `tokens:${this.b.level}`;
    const frame = imported ? (stepPose !== undefined ? imported.anims.walk!.frames[stride ? 0 : 1] : imported.anims.idle.frames[stride ? 1 : 0])
      : key ? (stride ? 2 : 0) : this.frameOf(u, acted, stride);
    if (s.texture.key !== texture) s.setTexture(texture, frame);
    else s.setFrame(frame);
    if (imported) s.setFlipX(false);
    if (u.confused) s.setTint(0x8acfff);
    else if (key && acted) s.setTint(0x777777);
    else s.clearTint();
    this.tileUnitScale(u, s);
    return s;
  }

  private aimToken(u: Unit, d?: Unit) {
    const sprite = this.tk(u.slot);
    const left = facesLeft(this.b, u, d);
    const face = d ? caocaoFacing(d.x - u.x, d.y - u.y, left ? 1 : 2) : left ? 1 : 2;
    if (sprite.texture.key.startsWith('actor:caocao/')) {
      this.mapPoses.set(u.slot, { x: u.x, y: u.y, pose: face });
      this.breath.delete(u.slot);
      this.paintToken(sprite, u, u.acted && this.b.stage === 'player' && u.mode === 7);
    } else {
      sprite.setFlipX(this.mirror && left);
      if (this.gridCombat) this.tileUnitScale(u, sprite);
    }
  }

  /** 取该朝向的两张待机帧并集。攻击/步行动作不改变布局，呼吸也不会让血条抖动。 */
  private standingBounds(u: Unit, s: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite) {
    const key = s.texture.key;
    const index = Number(s.frame.name);
    const imported = key.startsWith('actor:caocao/') && Number.isFinite(index);
    const idle = imported ? Math.floor(index / 8) * 8 : key.startsWith('actor:') ? 0 : this.frameOf(u, false);
    const frame = s.texture.has(String(idle)) ? s.texture.get(idle) : s.frame;
    const cached = this.opaqueIdleBounds.get(frame);
    if (cached) return cached;
    if (this.silhouetteContext === undefined) {
      this.silhouetteContext = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    }
    const g = this.silhouetteContext;
    const measure = (f: Phaser.Textures.Frame) => {
      const { cutX, cutY, cutWidth, cutHeight } = f;
      if (g && cutWidth > 0 && cutHeight > 0) {
        try {
          if (g.canvas.width !== cutWidth) g.canvas.width = cutWidth;
          if (g.canvas.height !== cutHeight) g.canvas.height = cutHeight;
          g.clearRect(0, 0, cutWidth, cutHeight);
          g.drawImage(f.source.image as CanvasImageSource, cutX, cutY, cutWidth, cutHeight, 0, 0, cutWidth, cutHeight);
          return opaqueFrameBounds(g.getImageData(0, 0, cutWidth, cutHeight).data, cutWidth, cutHeight);
        } catch { /* 跨源图集读取失败时，按整格留空。 */ }
      }
      return null;
    };
    const first = measure(frame) ?? { left: 0, right: frame.cutWidth, top: 0, bottom: frame.cutHeight };
    const other = imported && s.texture.has(String(idle + 1)) ? measure(s.texture.get(idle + 1)) : null;
    const box = other ? { left: Math.min(first.left, other.left), right: Math.max(first.right, other.right),
      top: Math.min(first.top, other.top), bottom: Math.max(first.bottom, other.bottom) } : first;
    const bounds = { first, box };
    this.opaqueIdleBounds.set(frame, bounds);
    return bounds;
  }

  private boardSilhouette(u: Unit, s: GridFigure): StandingOutline {
    const { first, box } = this.standingBounds(u, s);
    const cos = Math.cos(s.rotation), sin = Math.sin(s.rotation);
    const dx = (x: number) => ((s.flipX ? s.width - x : x) - s.displayOriginX) * s.scaleX;
    const dy = (y: number) => (y - s.displayOriginY) * s.scaleY;
    const y = s.y + sin * dx((box.left + box.right) / 2) + cos * dy((box.top + box.bottom) / 2);
    const halfHeight = (Math.abs(sin * s.scaleX) * (box.right - box.left) + Math.abs(cos * s.scaleY) * (box.bottom - box.top)) / 2;
    return {
      width: Math.abs(cos * s.scaleX) * (first.right - first.left) + Math.abs(sin * s.scaleY) * (first.bottom - first.top),
      x: s.x + cos * dx((first.left + first.right) / 2) - sin * dy((first.top + first.bottom) / 2),
      top: y - halfHeight, bottom: y + halfHeight,
    };
  }

  /** 特殊模式的兵力条采用演出中的兵力，而不是已预先结算的规则状态。 */
  private drawOfficerMarks() {
    const g = this.officerMarks;
    if (!g) return;
    const depth = this.gridCombat ? 7.5 : 1.8;
    if (g.depth !== depth) g.setDepth(depth);
    g.clear();
    const cam = this.cameras.main;
    // 整条随棋子卷出视口，不向内推到相邻棋子上；真正的地图边界另有预留。
    const rim = this.boardRim;
    const occupied: { left: number; top: number; width: number }[] = [];
    for (const u of this.b?.units ?? []) {
      const token = this.tokens.get(u.slot);
      const actor = this.gridCombat ? this.gridActorsAtImpact.get(u.slot) : undefined;
      const s = actor ?? token;
      if (!s?.visible || !s.alpha) continue;
      const x = Math.round(s.x);
      if (!this.gridCombat) {
        if (!(s.texture.key.startsWith('actor:duel/') || s.texture.key.startsWith('actor:caocao/'))) continue;
        const y = Math.round(s.y + CELL * .43);
        const color = u.acted && u.mode === 7 && this.b.stage === 'player' ? 0x999999 : ORIGINAL_SIDES[sideOf(u)];
        g.fillStyle(INK, .9).fillRect(x - 13, y - 2, 26, 6);
        g.fillStyle(color).fillRect(x - 10, y, 20, 2);
        continue;
      }
      if (x < cam.scrollX || x >= cam.scrollX + this.viewW || s.y < cam.scrollY - 2 || s.y >= cam.scrollY + this.viewH) continue;
      const silhouette = this.gridStanding.get(u.slot) ?? this.boardSilhouette(u, token ?? s);
      const w = Math.max(4, Math.min(Math.floor(this.viewW - rim * 2), Math.round(silhouette.width))), h = HP_HEIGHT;
      const alpha = s.alpha;
      const left = Math.round(Phaser.Math.Clamp(silhouette.x - w / 2, rim, this.b.w * CELL - w - rim));
      const desired = this.hpPlacement === 'above' ? silhouette.top - HP_GAP - h : silhouette.bottom + HP_GAP;
      const y0 = rim;
      const y1 = this.b.h * CELL - rim - h;
      let top = Math.round(Phaser.Math.Clamp(desired, y0, y1));
      // Edge clamping must not put neighboring units' bars onto each other.
      const overlap = () => occupied.some(rect => left < rect.left + rect.width + 2 && left + w + 2 > rect.left
        && Math.abs(rect.top - top) < h + 2);
      const step = top <= (y0 + y1) / 2 ? h + 2 : -(h + 2);
      while (overlap() && top + step >= y0 && top + step <= y1) top += step;
      if (overlap()) continue;
      occupied.push({ left, top, width: w });
      const max = Math.max(1, maxHp(u.cls, u.level));
      const trail = this.damageTrail;
      const phase = trail ? (this.time.now - trail.at) / trail.duration : 1;
      if (phase >= 1) this.damageTrail = undefined;
      drawBattleMeter(g, left, top, w, sideOf(u), this.hpOf(u.slot) / max, alpha,
        trail?.slot === u.slot && phase < 1 ? { previous: trail.hp / max, phase } : undefined);
    }
  }

  private actorAnim(ac: Actor) {
    const texture = `actor:${ac.sheet}`;
    return ac.animSet === undefined ? texture : `${texture}:${ac.animSet}`;
  }

  /** 清单是外来的数据：帧表里的帧号都得在图集里，查过了才登记动画；不对就报错并退回没有特写的演法。 */
  private prepare(ac: Actor) {
    const key = `actor:${ac.sheet}`, anim = this.actorAnim(ac);
    const total = this.textures.exists(key) ? this.textures.get(key).frameTotal - 1 : 0; // 不算整图那一帧
    for (const name of ['idle', 'walk', 'attack', 'hurt'] as const) {
      const an = ac.anims?.[name];
      if (name === 'walk' && !an) continue;
      if (!an?.frames?.length || !(an.fps > 0) || an.frames.some((f) => !Number.isInteger(f) || f < 0 || f >= total))
        return console.error(`战斗特写：图集 ${ac.sheet}（共 ${total} 帧）的 ${name} 动作帧表不对`);
    }
    for (const name of ['idle', 'walk', 'attack', 'hurt'] as const) {
      const an = ac.anims[name];
      if (!an) continue;
      if (!this.anims.exists(`${anim}:${name}`))
        // 掉帧时宁可放慢也不跳帧：像素动画一跳帧就会「顿一下」，不像原版那样连续。
        this.anims.create({ key: `${anim}:${name}`, frames: this.anims.generateFrameNumbers(key, { frames: an.frames }), frameRate: an.fps, repeat: name === 'idle' || name === 'walk' ? -1 : 0, skipMissedFrames: false });
    }
    this.ready.set(ac, key);
  }
  private cutinActorOf(u: Unit, left: boolean) {
    const imported = this.b?.combatMode === 'special' ? caocaoActors(u, true, sideOf(u))?.[left ? 2 : 1] : undefined;
    return imported && this.ready.has(imported) ? imported : this.actorOf(u);
  }

  /** 这两支部队交手时有没有特写可播。 */
  hasCutin = (a: Unit, d: Unit) => this.ready.has(this.cutinActorOf(a, true)!) && this.ready.has(this.cutinActorOf(d, false)!);

  /** 战斗特写：近战攻击方走近后出手，远程保持距离；命中帧同步伤害与受击。 */
  private async cutin(a: Unit, d: Unit, defenderHp: number, onImpact?: () => void) {
    const h = 160 * RES, top = (this.viewH - h) / 2;
    const box = this.add.container(0, top + 14 * RES).setDepth(20).setAlpha(0);
    box.add(this.textures.exists('cutin:bg') ? this.add.image(0, 0, 'cutin:bg').setOrigin(0).setDisplaySize(this.viewW, h) : this.add.rectangle(0, 0, this.viewW, h, 0x10141c, 0.94).setOrigin(0));
    const actor = (u: Unit, left: boolean, hp: number) => {
      const ac = this.cutinActorOf(u, left)!;
      const key = this.ready.get(ac)!;
      const anim = this.actorAnim(ac);
      const home = this.viewW * (left ? 0.28 : 0.72);
      const s = this.add.container(home, h - 4 * RES);
      // 繁体 DOS MAIN.EXE 0x31f34..0x31f50：交手前兵力每600多一人，最多5人，本次演出中不减员。
      const count = Math.min(5, Math.floor(hp / 600) + 1);
      const slots = [[0, 0], [-20, -24], [-40, -48], [-40, 0], [-60, -24]];
      const sprites = slots.slice(0, count).map(([x, y]) => {
        const soldier = this.add.sprite((left ? x : -x) * RES, y * RES, key)
          .setOrigin(0.5, 1).setScale(Math.min(ac.scale ?? RES, RES)).setFlipX(!ac.localUrl && !left);
        soldier.anims.timeScale = 1 / Math.max(this.speed, 0.25);
        soldier.play(`${anim}:idle`);
        s.add(soldier);
        return soldier;
      });
      s.sort('y');
      box.add(s);
      // 帧图的呼吸只有 0/-1/-2 三档，放大后会一跳一跳；叠一层平滑位移把档位之间补上。
      const baseY = s.y;
      const breath = this.tweens.add({ targets: s, y: baseY - 2 * RES, duration: 620 * Math.max(this.speed, 0.3),
        yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      return { s, sprites, key: anim, ac, home, breath, baseY };
    };
    const [att, def] = [actor(a, true, this.hpOf(a.slot)), actor(d, false, defenderHp)];
    const ranged = TB.range[a.cls] >= 2 && TB.range[a.cls] !== 255;
    box.setScrollFactor(0, 0, true); // 钉在画面上，不跟地图卷动
    await this.tween({ targets: box, y: top, alpha: 1, duration: 150, ease: 'Cubic.easeOut' });
    await this.wait(ranged ? 260 : 80);
    // 行进与挥刀时脚下固定，避免呼吸补间让整队上下漂浮。
    for (const act of [att, def]) { act.breath.stop(); act.s.y = act.baseY; }
    let startX: number | undefined;
    if (!ranged) {
      const gap = Math.min(52 * RES, this.viewW * 0.22);
      startX = att.s.x;
      att.home = def.s.x - gap;
    }
    await new Promise<void>((done) => {
      const animation = att.ac.anims.attack;
      const at = animation.impact ?? animation.frames.length - 1;
      let hit = false;
      const impact = () => {
        if (hit) return;
        hit = true;
        if (startX !== undefined) att.s.x = att.home;
        onImpact?.();
        // 命中这一下给一点原版式的反馈：轻晃、闪白、守方被震退，再接后仰帧。
        this.cameras.main.shake(90 * Math.max(this.speed, 0.35), 0.0025);
        def.sprites.forEach((s) => s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL));
        this.time.delayedCall(70, () => def.sprites.forEach((s) => s.clearTint().setTintMode(Phaser.TintModes.MULTIPLY)));
        void this.tween({ targets: def.s, x: def.home + 9 * RES, duration: 110, yoyo: true, ease: 'Quad.easeOut' });
        def.sprites.forEach((s) => s.play(`${def.key}:hurt`).chain(`${def.key}:idle`));
      };
      const advance = (_an: unknown, frame: Phaser.Animations.AnimationFrame) => {
        const index = frame.index - 1;
        if (startX !== undefined) {
          const progress = Phaser.Math.Clamp(index / Math.max(at, 1), 0, 1);
          att.s.x = startX + (att.home - startX) * progress;
        }
        if (index >= at) impact();
      };
      const finish = () => {
        impact();
        att.sprites[0].off('animationupdate', advance);
        att.sprites.forEach((s) => s.play(`${att.key}:idle`));
        box.destroy();
        done();
      };
      att.sprites[0].on('animationupdate', advance);
      att.sprites[0].once('animationcomplete', finish);
      att.sprites.forEach((s) => s.play(`${att.key}:attack`));
      if (at <= 0) impact();
    });
    att.breath.stop();
    def.breath.stop();
  }

  private tk(slot: number) {
    return this.tokens.get(slot)!;
  }

  /** 棋子帧号按动作分组：0 站立、1 行走、2 已行动站立、3 已行动行走。
   * 普通列 = 兵种×2+阵营，专属列见 tokenColumn。 */
  private frameOf(u: Unit, acted: boolean, walking = false) {
    if (this.perUnit) return this.b.units.findIndex((v) => v.slot === u.slot) + (acted ? this.b.units.length : 0);
    const row = (acted ? 2 : 0) + (walking ? 1 : 0);
    const wanted = tokenColumn(u);
    // 旧资源缺少专属列时安全回退；新图集完整保留原版编号。
    const col = wanted < this.tokenColumns ? wanted : u.cls * 2 + (u.slot >= 15 ? 1 : 0);
    return row * this.tokenColumns + col;
  }

  /** 把棋子对齐到当前状态：位置、是否在场；我军已行动的换成灰色那一帧，混乱的歪倒并发紫。 */
  sync() {
    this.hoverCell = ''; // 单位走入 / 离开鼠标所在格后，下帧刷新该格信息。
    this.b.units.forEach(u => this.syncUnit(u));
    this.refreshFormation();
    this.drawOfficerMarks();
  }
  private syncUnit(u: Unit) {
    const done = u.acted && this.b.stage === 'player' && u.mode === 7;
    const s = this.paintToken(this.tk(u.slot), u, done).setPosition(mid(u.x), mid(u.y)).setDepth(2 + u.y / 100).setVisible(u.on).setAlpha(1);
    s.setAngle(u.confused ? -16 : 0).setFlipX(this.mirror && !s.texture.key.startsWith('actor:caocao/') && facesLeft(this.b, u)).setTintMode(Phaser.TintModes.MULTIPLY);
    this.hp.set(u.slot, u.hp);
    this.breath.set(u.slot, 0); // 位置归零了，下一次呼吸重新算差值
  }
  /** 画面上这支部队此刻显示的兵力（事件还没播到的扣减不算）。 */
  hpOf = (slot: number) => this.hp.get(slot) ?? 0;

  /** 面板或键盘选人时，让金框和地形情报跟到选中的格。 */
  locateCell(x: number, y: number) {
    // 下一次指针事件会重新启用悬停，避免旧鼠标坐标在下一帧抢回金框。
    this.pointerOnCanvas = false;
    void this.focus(x, y, true);
    this.hover(x, y);
  }

  private hover(x: number, y: number) {
    const cell = `${x},${y}`;
    if (cell === this.hoverCell) return;
    this.hoverCell = cell;
    this.cursor.clear();
    if (!this.b || x < 0 || y < 0 || x >= this.b.w || y >= this.b.h) return;
    this.cursor.lineStyle(6, GOLD, 1).strokeRect(x * CELL + 3, y * CELL + 3, CELL - 6, CELL - 6);
    this.onHover(x, y);
  }

  /**
   * 高亮一批格子：移动范围用原版亮蓝，攻击/策略范围用橙，道具对象用青绿（绿地上也看得清）。
   * `extra` 是同时要画的另一层（选中部队时把「站到哪儿能打到」的格子一起画出来），先画它再盖上移动格。
   * 直角方框，和原版光标一致；底下那层只描整片的外沿，否则几十个格子一起描边会糊成一片。
   */
  mark(cells: [number, number][], kind: 'move' | 'attack' | 'aid', extra?: { cells: [number, number][]; kind: 'attack' | 'aid' }) {
    this.marks.clear();
    if (extra) this.paint(extra.cells, extra.kind, 0.3, 'edge');
    this.paint(cells, kind, 0.34, 'cell');
  }
  private paint(cells: [number, number][], kind: 'move' | 'attack' | 'aid', alpha: number, border: 'none' | 'cell' | 'edge') {
    const color = { move: 0x8acfff, attack: CINNABAR, aid: 0x3cf0b0 }[kind];
    const zone = new Set(cells.map(([x, y]) => `${x},${y}`));
    for (const [x, y] of cells) {
      this.marks.fillStyle(color, alpha).fillRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4);
      if (border === 'cell') this.marks.lineStyle(5, color, 1).strokeRect(x * CELL + 3, y * CELL + 3, CELL - 6, CELL - 6);
      if (border !== 'edge') continue;
      // 只画这一片的外沿：邻居不在这片里，才描这一条边
      const [l, t, r, b] = [x * CELL + 3, y * CELL + 3, (x + 1) * CELL - 3, (y + 1) * CELL - 3];
      this.marks.lineStyle(5, color, 0.9);
      if (!zone.has(`${x},${y - 1}`)) this.marks.lineBetween(l, t, r, t);
      if (!zone.has(`${x},${y + 1}`)) this.marks.lineBetween(l, b, r, b);
      if (!zone.has(`${x - 1},${y}`)) this.marks.lineBetween(l, t, l, b);
      if (!zone.has(`${x + 1},${y}`)) this.marks.lineBetween(r, t, r, b);
    }
  }
  unmark() {
    this.marks.clear();
  }

  /** 行动定位始终生效；镜头跟随开关只控制移动中的连续追踪。 */
  focus(x: number, y: number, instant = false, target?: Unit): Promise<void> {
    const cam = this.cameras.main;
    const [x2, y2] = [target?.x ?? x, target?.y ?? y];
    const tx = Phaser.Math.Clamp(mid((x + x2) / 2) - this.viewW / 2, 0, Math.max(0, this.b.w * CELL - this.viewW));
    const ty = Phaser.Math.Clamp(mid((y + y2) / 2) - this.viewH / 2, 0, Math.max(0, this.b.h * CELL - this.viewH));
    const visible = Math.min(x, x2) * CELL >= cam.scrollX + CELL && Math.max(x, x2) * CELL <= cam.scrollX + this.viewW - 2 * CELL && Math.min(y, y2) * CELL >= cam.scrollY + CELL && Math.max(y, y2) * CELL <= cam.scrollY + this.viewH - 2 * CELL;
    if (visible) return Promise.resolve();
    if (instant || !this.motionDuration) return cam.setScroll(tx, ty), Promise.resolve();
    return this.tween({ targets: cam, scrollX: tx, scrollY: ty, duration: 300, ease: 'Sine.easeInOut' });
  }

  private tween(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    const delay = this.attackMotion !== undefined && typeof config.delay === 'number' ? config.delay * this.attackMotion : config.delay;
    return new Promise((done) =>
      this.tweens.add({ ...config, ...(delay !== undefined && { delay }),
        duration: Math.max(1, ((config.duration as number) ?? 200) * this.motionDuration), onComplete: () => done() }));
  }
  private wait(ms: number): Promise<void> {
    return new Promise((done) => this.time.delayedCall(Math.max(1, ms * this.motionDuration), done));
  }

  /** 头顶飘字。 */
  private async float(u: Unit, text: string, color: string) {
    if (this.attackMotion === 0) return;
    const s = this.tk(u.slot);
    const t = this.add.text(s.x, s.y - 30, convert(text), { ...FONT, fontFamily: gameFont(), color }).setOrigin(0.5, 1).setDepth(9).setScale(0.6);
    await this.tween({ targets: t, y: t.y - 44, scale: 1, duration: 420, ease: 'Back.easeOut' });
    await this.tween({ targets: t, alpha: 0, duration: 260, delay: 180 });
    t.destroy();
  }
  /** 一笔特效：一张染色的贴图从 from 的样子变到 to 的样子，然后消失。关掉动效时不画。 */
  private async puff(key: string, x: number, y: number, tint: number, from: { scale: number; alpha?: number; angle?: number }, to: Record<string, unknown>, duration: number, delay = 0) {
    if (!this.motionDuration) return;
    if (delay) await this.wait(delay);
    const im = this.add.image(x, y, key).setTint(tint).setDepth(8).setScale(from.scale).setAlpha(from.alpha ?? 1).setAngle(from.angle ?? 0);
    // 形状先快后慢地展开，透明度反过来先慢后快：一开始看得清，收尾才淡掉
    await this.tween({ targets: im, ease: 'Cubic.easeOut', ...to, ...('alpha' in to && { alpha: { value: to.alpha, ease: 'Cubic.easeIn' } }), duration });
    im.destroy();
  }
  /** 几颗光点从棋子四周升起（恢复、升级）。 */
  private sparkle(u: Unit, tint: number) {
    const s = this.tk(u.slot);
    return Promise.all([
      this.puff('circle_02', s.x, s.y, tint, { scale: 0.25, alpha: 0.9 }, { scale: 0.62, alpha: 0 }, 520),
      ...[-30, -8, 14, 32].map((dx, i) =>
        this.puff('star_06', s.x + dx, s.y + 18 - (i % 2) * 20, tint, { scale: 0.12 }, { y: s.y - 52 - (i % 2) * 14, scale: 0.3, alpha: 0 }, 560, i * 70)),
    ]);
  }

  /** 施法者的起势：脚下亮起家族色的法阵，头顶旋起一小圈光，身体轻轻一抬。一次施法只画一遍。 */
  private async castBegin(u: Unit, id: number) {
    const s = this.tk(u.slot);
    const tint = MOOD_TINT[castMood(id)];
    await Promise.all([
      this.puff('circle_02', s.x, s.y + 24, tint, { scale: 0.24, alpha: 0.9 }, { scale: 0.82, alpha: 0 }, 460),
      this.puff('twirl_01', s.x, s.y - 8, tint, { scale: 0.16, angle: 0 }, { scale: 0.46, angle: 150, alpha: 0 }, 480, 80),
      this.gridCombat ? this.wait(300) : this.tween({ targets: s, y: s.y - 5, duration: 150, yoyo: true, ease: 'Quad.easeOut' }),
    ]);
  }

  /**
   * 受术：按策略家族各画一套，不再一律是同一簇火花。
   * 火往上烧、水从脚下冲起、石从头顶砸落、扰心是紫色旋涡、振气金光上升、丧气压顶而下、回复绿光、火药大爆。
   */
  private async castHit(d: Unit, id: number, ok: boolean) {
    const s = this.tk(d.slot);
    const mood = castMood(id);
    const tint = MOOD_TINT[mood];
    const jobs: Promise<unknown>[] = [];
    switch (mood) {
      case 'fire':
        jobs.push(
          ...[-26, 2, 26, -10, 14].map((dx, i) =>
            this.puff(i % 2 ? 'flame_06' : 'flame_05', s.x + dx, s.y + 28, i % 2 ? 0xd9731f : CINNABAR, { scale: 0.4 }, { y: s.y - 64, scale: 0.9, alpha: 0 }, 640, i * 80)),
          this.puff('smoke_04', s.x, s.y - 10, INK, { scale: 0.3, alpha: 0.55 }, { y: s.y - 82, scale: 0.75, alpha: 0 }, 760, 240));
        break;
      case 'water':
        jobs.push(
          this.puff('circle_05', s.x, s.y + 30, tint, { scale: 0.3, alpha: 0.95 }, { y: s.y - 74, scale: 1.05, alpha: 0 }, 700),
          ...[-24, 0, 24].map((dx, i) =>
            this.puff('twirl_01', s.x + dx, s.y + 22, 0x9fd8f5, { scale: 0.26, angle: 0 }, { y: s.y - 50, scale: 0.85, angle: 320, alpha: 0 }, 720, i * 90)));
        break;
      case 'rock':
        jobs.push(
          ...[-30, 0, 26].map((dx, i) =>
            this.puff('scorch_01', s.x + dx, s.y - 220, 0x6b5a45, { scale: 0.9, alpha: 1 }, { y: s.y + 14, scale: 1, alpha: 0.15 }, 560, i * 130)),
          this.puff('circle_05', s.x, s.y + 6, 0xcbb894, { scale: 0.25, alpha: 0.9 }, { scale: 1.15, alpha: 0 }, 520, 380),
          this.puff('smoke_04', s.x, s.y, INK, { scale: 0.4, alpha: 0.5 }, { y: s.y - 52, scale: 0.9, alpha: 0 }, 640, 340));
        if (this.motionDuration) this.cameras.main.shake(180 * this.motionDuration, 0.007);
        break;
      case 'mind':
        jobs.push(
          this.puff('twirl_01', s.x, s.y - 24, tint, { scale: 0.34, angle: 0 }, { scale: 0.95, angle: 360, alpha: 0 }, 760),
          this.puff('twirl_01', s.x, s.y + 6, tint, { scale: 0.28, angle: 360 }, { scale: 0.85, angle: -40, alpha: 0 }, 760, 120),
          this.puff('circle_05', s.x, s.y, tint, { scale: 0.3, alpha: 0.85 }, { scale: 1, alpha: 0 }, 640));
        break;
      case 'gloom':
        jobs.push(
          this.puff('circle_05', s.x, s.y - 92, tint, { scale: 1.1, alpha: 0.85 }, { y: s.y + 16, scale: 0.9, alpha: 0 }, 700),
          this.puff('smoke_04', s.x - 18, s.y - 6, INK, { scale: 0.5, alpha: 0.65 }, { y: s.y - 56, scale: 1, alpha: 0 }, 700, 100),
          this.puff('smoke_04', s.x + 20, s.y + 8, INK, { scale: 0.44, alpha: 0.55 }, { y: s.y - 46, scale: 0.9, alpha: 0 }, 680, 240));
        break;
      case 'rally':
      case 'heal':
        jobs.push(this.sparkle(d, mood === 'heal' ? GREEN : GOLD));
        break;
      case 'blast':
        jobs.push(
          this.puff('circle_05', s.x, s.y, BLAST, { scale: 0.3, alpha: 1 }, { scale: 1.6, alpha: 0 }, 420),
          this.puff('scorch_01', s.x, s.y, CINNABAR, { scale: 0.4, alpha: 1 }, { scale: 1.5, alpha: 0 }, 520),
          this.puff('smoke_04', s.x, s.y - 20, INK, { scale: 0.4, alpha: 0.8 }, { y: s.y - 110, scale: 1.1, alpha: 0 }, 760, 160));
        if (this.motionDuration) this.cameras.main.shake(260 * this.motionDuration, 0.012);
        break;
    }
    if (ok) jobs.push(this.gridCombat ? this.wait(400) : this.tween({ targets: s, x: s.x + 6, duration: 50, yoyo: true, repeat: 3 }));
    await Promise.all(jobs);
  }

  /** 伤害提示抢先响应但不盖住血条；把原来的三段飘字压成一次提亮、一次快收。 */
  private async contactCaption(u: Unit, label: string, blocked: boolean) {
    const s = this.tk(u.slot), cam = this.cameras.main;
    const t = this.add.text(s.x, s.y, convert(label), {
      ...FONT, fontFamily: gameFont(), color: blocked ? '#c4f2ff' : '#ffe1a0', stroke: '#291c22',
    }).setName('grid-contact:caption').setOrigin(.5, 1).setDepth(9).setScale(.82);
    const margin = t.width * .54 + 8;
    const outline = this.gridStanding.get(u.slot) ?? this.boardSilhouette(u, s);
    const top = outline.top - (this.hpPlacement === 'above' ? HP_HEIGHT + HP_GAP : 0);
    t.x = Phaser.Math.Clamp(s.x, cam.scrollX + margin, cam.scrollX + this.viewW - margin);
    t.y = Math.max(cam.scrollY + t.height + 24, top - 3);
    try {
      await this.tween({ targets: t, y: t.y - 11, scale: 1, duration: 64, ease: 'Cubic.easeOut' });
      await this.tween({ targets: t, y: t.y - 6, alpha: 0, duration: 220, ease: 'Linear' });
    } finally { t.destroy(); }
  }

  /** 动画在脚点弯曲，逻辑坐标与点选格完全不动。 */
  private bend(u: Unit, sprite: GridFigure) {
    const { box } = this.standingBounds(u, sprite);
    const middle = (box.right + box.left) / 2;
    const footX = sprite.flipX ? sprite.width - middle : middle;
    const footY = box.bottom - 3;
    const { displayOriginX:x, displayOriginY:y, rotation, scaleX, scaleY } = sprite;
    const bend = (degrees: number) => {
      const radians = degrees * Math.PI / 180;
      const o = pivotForBend(x, y, footX, footY, scaleX, scaleY, radians);
      sprite.setDisplayOrigin(o.x, o.y).setRotation(rotation + radians);
    };
    return bend;
  }

  private gridSwing(a: Unit, d: Unit, blocked: boolean) {
    const start = this.gridStanding.get(a.slot)!;
    const end = this.gridStanding.get(d.slot)!;
    const [sa, sd] = [this.tk(a.slot), this.tk(d.slot)];
    const dx = sd.x - sa.x, dy = sd.y - sa.y, distance = Math.hypot(dx, dy) || 1;
    const shot = shotOf(a.cls);
    const kind = blocked ? 'block' : contactOf(a.cls);
    const launch = { x: start.x + dx / distance * Math.min(start.width * .28, CELL * .23),
      y: start.top + (start.bottom - start.top) * .48 + dy / distance * CELL * .06 };
    const target = contactPoint(launch, end, kind);
    const flight = (t: number) => shotPose(shot!, t, launch.x, launch.y, target.x, target.y, CELL);
    return { shot, kind, target, flight, direction: leanDirection(dx, dy), angle: shot ? flight(1).angle : target.angle };
  }

  /** 小幅局部回弹，保留可辨的武将轮廓；没有全身涂白、镜头抖动与重复闪烁。 */
  private async gridContact(def: GridFigure, d: Unit, kind: ContactKind,
    target: ReturnType<typeof contactPoint>, angle: number, direction: number) {
    const fx = makeContact(this, kind, target.x, target.y, angle, target.size);
    const flex = this.bend(d, def);
    const lean = direction * (kind === 'block' ? -2.8 : kind === 'stone' ? 10 : kind === 'arrow' ? 5.5 : 9);
    const clock = { t: 0 };
    const draw = () => {
      const t = clock.t;
      fx.update(t);
      flex(lean * impactRecoil(t, kind === 'block'));
    };
    try {
      draw();
      await this.tween({ targets: clock, t: 1, duration: kind === 'block' ? 183 : 214, ease: 'Linear', onUpdate: draw });
    } finally {
      flex(0);
      fx.destroy();
    }
  }

  private makeGridMissile(shot: Shot) {
    const missile = this.add.graphics().setName(`grid-flight:${shot}`).setDepth(8).setVisible(false);
    if (shot === 'stone') {
      missile.fillStyle(0x332f35).fillRect(-6, -5, 12, 10).fillStyle(0x987f67).fillRect(-4, -4, 8, 6)
        .fillStyle(0xefcd91).fillRect(-3, -3, 4, 2);
    } else {
      const length = shot === 'bolt' ? 17 : 25;
      missile.lineStyle(5, INK).lineBetween(-length, 0, 0, 0)
        .lineStyle(2, shot === 'bolt' ? 0xeee1bf : 0xffcc76).lineBetween(-length, 0, 0, 0)
        .fillStyle(0xe8efeb).fillTriangle(1, 0, -6, -3, -6, 3);
    }
    return missile;
  }

  /** 格子交锋：按帧原地挥击。只有远程投射物移动，攻守双方不离格。 */
  private async gridStrike(a: Unit, d: Unit, onImpact?: () => void, blocked = false) {
    const tokens = [this.tk(a.slot), this.tk(d.slot)];
    const visible = tokens.map((s) => s.visible);
    const actors = [a, d].map((u, i) => {
      const token = tokens[i];
      const spec = this.gridActorOf(u, i ? a : d);
      const ac = spec && this.ready.has(spec) ? spec : undefined;
      const key = ac ? this.ready.get(ac)! : token.texture.key;
      const sprite = this.add.sprite(token.x, token.y, key, ac?.anims.idle.frames[0] ?? token.frame.name)
        .setName(`grid-actor:${u.slot}`).setDepth(7);
      sprite.setFlipX(!ac?.localUrl && facesLeft(this.b, u, i ? a : d));
      this.tileUnitScale(u, sprite, ac ? CELL / Math.max(ac.frameWidth, ac.frameHeight) : 1);
      if (!ac) sprite.setTint(token.tintTopLeft);
      sprite.anims.timeScale = 1 / Math.max(this.motionDuration, 0.125);
      return { sprite, ac, anim: ac && this.actorAnim(ac) };
    });
    const [att, def] = actors;
    const attack = att.ac!.anims.attack; // strike 已检查攻击方的图集。
    const { shot, kind, target, flight, angle, direction } = this.gridSwing(a, d, blocked);
    const flex = this.bend(a, att.sprite);
    const winding = direction * (shot ? (shot === 'stone' ? 5 : 3.5) : 7);
    const missile = shot ? this.makeGridMissile(shot) : undefined;
    tokens.forEach((s, i) => {
      s.setVisible(false);
      this.gridActorsAtImpact.set(i === 0 ? a.slot : d.slot, actors[i].sprite);
    });
    try {
      let hurt: Promise<void> = Promise.resolve();
      let contact: Promise<void> = Promise.resolve();
      await new Promise<void>((done) => {
        const at = attack.impact ?? attack.frames.length - 1;
        let hit = false;
        const impact = () => {
          if (hit) return;
          hit = true;
          if (!blocked && def.ac) {
            hurt = new Promise<void>((finish) => def.sprite.once('animationcomplete', () => finish()));
            def.sprite.play(`${def.anim}:hurt`);
          }
          if (missile) missile.setVisible(true).setPosition(target.x, target.y).setRotation(angle);
          contact = this.gridContact(def.sprite, d, kind, target, angle, direction);
          onImpact?.(); // 动作帧、局部火花、血条和声音共用同一接触点。
          missile?.setVisible(false);
        };
        const update = (_an: unknown, frame: Phaser.Animations.AnimationFrame) => {
          const index = frame.index - 1;
          flex(winding * swingAt(index, at));
          if (missile && index < at && !hit) {
            const start = Math.floor(at * .40);
            const pose = flight((index - start) / Math.max(1, at - start));
            missile.setVisible(index >= start).setPosition(pose.x, pose.y).setRotation(pose.angle);
          }
          if (index >= at) impact();
        };
        att.sprite.on('animationupdate', update);
        att.sprite.once('animationcomplete', () => {
          impact();
          att.sprite.off('animationupdate', update);
          flex(0);
          att.sprite.play(`${att.anim}:idle`);
          done();
        });
        att.sprite.play(`${att.anim}:attack`);
        flex(winding * swingAt(0, at));
        if (at <= 0) impact();
      });
      await Promise.all([hurt, contact]);
    } finally {
      missile?.destroy();
      this.gridActorsAtImpact.delete(a.slot);
      this.gridActorsAtImpact.delete(d.slot);
      actors.forEach(({ sprite }) => { this.tweens.killTweensOf(sprite); sprite.destroy(); });
      tokens.forEach((s, i) => s.setVisible(visible[i]));
    }
  }

  /** 没有攻击帧的棋子也在原格出手：身体倾一下，挥击或弹道到目标格。 */
  private async staticGridStrike(a: Unit, d: Unit, onImpact?: () => void, blocked = false) {
    const sa = this.tk(a.slot), sd = this.tk(d.slot);
    const depth = sa.depth;
    const { shot, kind, target, flight, angle, direction } = this.gridSwing(a, d, blocked);
    const flex = this.bend(a, sa);
    const wind = direction * (shot ? 4 : 8);
    const pose = { turn: 0 };
    const missile = shot ? this.makeGridMissile(shot) : undefined;
    this.gridActorsAtImpact.set(a.slot, sa);
    this.gridActorsAtImpact.set(d.slot, sd);
    sa.setDepth(7);
    try {
      await this.tween({ targets: pose, turn: -wind, duration: 124, ease: 'Quad.easeInOut', onUpdate: () => flex(pose.turn) });
      if (missile) {
        const clock = { t: 0 };
        flex(wind);
        await this.tween({ targets: clock, t: 1, duration: 186, ease: 'Linear', onUpdate: () => {
          const p = flight(clock.t);
          missile.setVisible(true).setPosition(p.x, p.y).setRotation(p.angle);
        } });
      } else await this.wait(45);
      pose.turn = wind;
      flex(wind);
      const contact = this.gridContact(sd, d, kind, target, angle, direction);
      onImpact?.();
      missile?.setVisible(false);
      await Promise.all([this.tween({ targets: pose, turn: 0, duration: 155, ease: 'Cubic.easeOut',
        onUpdate: () => flex(pose.turn) }), contact]);
    } finally {
      missile?.destroy();
      this.gridActorsAtImpact.delete(a.slot);
      this.gridActorsAtImpact.delete(d.slot);
      flex(0);
      sa.setDepth(depth);
    }
  }

  /** 特殊模式原格交锋；正常模式保留 DOS 特写及缺图时的原版演出。 */
  private async strike(a: Unit, d: Unit, onImpact?: () => void, blocked = false) {
    if (this.gridCombat) {
      this.aimToken(a, d);
      this.aimToken(d, a);
      this.gridStanding.set(a.slot, this.boardSilhouette(a, this.tk(a.slot)));
      this.gridStanding.set(d.slot, this.boardSilhouette(d, this.tk(d.slot)));
      try {
        await (this.ready.has(this.gridActorOf(a, d)!)
          ? this.gridStrike(a, d, onImpact, blocked)
          : this.staticGridStrike(a, d, onImpact, blocked));
      } finally {
        this.gridStanding.delete(a.slot);
        this.gridStanding.delete(d.slot);
      }
      return;
    }
    const [sa, sd] = [this.tk(a.slot), this.tk(d.slot)];
    const state = [sa, sd].map((s) => ({ x: s.x, y: s.y, depth: s.depth, flipX: s.flipX, tint: s.tintTopLeft }));
    try {
      const [dx, dy] = [sd.x - sa.x, sd.y - sa.y];
      const len = Math.hypot(dx, dy) || 1;
      this.aimToken(a, d); this.aimToken(d, a); // 无图集的近战回退同样先面向对手。
      const [ux, uy] = [dx / len, dy / len];
      const angle = Phaser.Math.RadToDeg(Math.atan2(dy, dx));
      const ranged = TB.range[a.cls] >= 2 && TB.range[a.cls] !== 255;
      const [hx, hy] = [sa.x, sa.y];
      sa.setDepth(7);
      if (ranged) {
        await this.tween({ targets: sa, x: hx - ux * 8, y: hy - uy * 8, duration: 110, ease: 'Quad.easeOut' });
        void this.tween({ targets: sa, x: hx, y: hy, duration: 160, ease: 'Back.easeOut' });
        // trace_06 是竖着的一道细痕，转 90° 让它顺着飞行方向
        await Promise.all([-9, 0, 9].map((off, i) =>
          this.puff('trace_06', sa.x - uy * off, sa.y + ux * off, INK, { scale: 0.34, angle: angle + 90 }, { x: sd.x - uy * off, y: sd.y + ux * off, ease: 'Quad.easeIn' }, 190, i * 45)));
      } else {
        await this.tween({ targets: sa, x: hx - ux * 12, y: hy - uy * 12, duration: 120, ease: 'Quad.easeOut' });
        await this.tween({ targets: sa, x: hx + ux * CELL * 0.42, y: hy + uy * CELL * 0.42, duration: 90, ease: 'Cubic.easeIn' });
      }
      onImpact?.();
      if (blocked) {
        if (!ranged) await this.tween({ targets: sa, x: hx, y: hy, duration: 160, ease: 'Sine.easeInOut' });
        return;
      }
      this.cameras.main.shake(110 * this.motionDuration, 0.004);
      sd.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      this.time.delayedCall(this.attackMotion === undefined ? 70 : 70 * this.attackMotion,
        () => sd.clearTint().setTintMode(Phaser.TintModes.MULTIPLY));
      await Promise.all([
        // slash_03 是一道朝右鼓的弧，转到出手方向上
        ranged || this.puff('slash_03', sd.x - ux * 10, sd.y - uy * 10, INK, { scale: 0.42, angle: angle - 28 }, { scale: 0.86, angle: angle + 22, alpha: 0 }, 320),
        this.puff('scorch_01', sd.x, sd.y, CINNABAR, { scale: 0.24, alpha: 0.95 }, { scale: 0.7, alpha: 0 }, 300),
        this.tween({ targets: sd, x: sd.x + ux * 10, y: sd.y + uy * 10, duration: 60, yoyo: true, repeat: 1, ease: 'Quad.easeOut' }),
        ranged || this.tween({ targets: sa, x: hx, y: hy, duration: 200, delay: this.attackMotion === undefined ? 60 * this.speed : 60, ease: 'Quad.easeOut' }),
      ]);
    } finally {
      [sa, sd].forEach((s, i) => s.setPosition(state[i].x, state[i].y).setDepth(state[i].depth)
        .setFlipX(state[i].flipX).setTint(state[i].tint).setTintMode(Phaser.TintModes.MULTIPLY));
    }
  }

  /** onImpact 同步命中兵力与声音；onActionEnd 在攻击动作结束时收起对阵条。 */
  async play(ev: Ev, onImpact?: () => void, onActionEnd?: () => void): Promise<void> {
    const accelerated = this.gridCombat && (ev.t === 'hit' || ev.t === 'block' || ev.t === 'castbegin' || ev.t === 'cast');
    if (accelerated) this.attackMotion = this.speed / this.attackRate;
    try { await this.playEvent(ev, onImpact, onActionEnd); }
    finally { if (accelerated) this.attackMotion = undefined; }
  }

  private async playEvent(ev: Ev, onImpact?: () => void, onActionEnd?: () => void): Promise<void> {
    const b = this.b;
    const unit = (slot: number) => bySlot(b, slot)!;
    switch (ev.t) {
      case 'skill':
        if (this.speed) await this.float(unit(ev.slot), convert(PASSIVE_SKILLS[ev.skill].name), '#ffcf55');
        break;
      case 'move': {
        const s = this.tk(ev.slot);
        const u = unit(ev.slot);
        await this.focus(ev.path[0][0], ev.path[0][1], true);
        if (this.cameraFollow && this.speed) {
          this.autoFollowing = true;
          this.cameras.main.startFollow(s, false, 0.2, 0.2);
        }
        s.setDepth(7); // 走子时提起来，压在别的棋子上面
        const [endX, endY] = ev.path[ev.path.length - 1];
        const [fromX, fromY] = ev.path.at(-2) ?? [endX, endY];
        if (ev.path.length > 1) this.mapPoses.set(u.slot, { x: endX, y: endY,
          pose: caocaoFacing(endX - fromX, endY - fromY, facesLeft(b, u) ? 1 : 2) });
        if (!this.speed || ev.path.length < 2) {
          if (ev.path.length > 1) playSfx('step', 0.85);
          s.setPosition(mid(endX), mid(endY)).setDepth(2 + endY / 100).setFlipX(this.mirror && facesLeft(b, u));
          this.paintToken(s, u, false);
          this.refreshFormation();
          await this.focus(endX, endY, true);
          this.cameras.main.stopFollow();
          this.autoFollowing = false;
          break;
        }
        const progress = { step: 0 }, steps = ev.path.length - 1;
        let sounded = -1;
        this.moving.add(ev.slot);
        try {
          // 整条路线共用时钟，避免每半格重新创建 tween 时空等一帧。
          await this.tween({ targets: progress, step: steps, duration: steps * 105, ease: 'Linear', onUpdate: () => {
            const i = Math.min(steps - 1, Math.floor(progress.step)), k = progress.step - i;
            const [x0, y0] = ev.path[i], [x, y] = ev.path[i + 1];
            if (i > sounded) {
              for (; sounded < i; sounded++) playSfx('step', 0.85);
              if (!this.cameraFollow) void this.focus(x, y, true);
            }
            if (x !== x0 && this.mirror) s.setFlipX(x < x0);
            s.setPosition(mid(x0 + (x - x0) * k), mid(y0 + (y - y0) * k));
            this.paintToken(s, u, false, k < 0.5,
              caocaoFacing(x - x0, y - y0, facesLeft(b, u) ? 1 : 2));
          } });
        } finally {
          this.moving.delete(ev.slot);
          this.cameras.main.stopFollow();
          this.autoFollowing = false;
        }
        this.paintToken(s, u, false);
        s.setFlipX(!s.texture.key.startsWith('actor:caocao/') && this.mirror && facesLeft(b, u)); // 原棋子使用规则层的左右朝向
        s.setDepth(2 + ev.path[ev.path.length - 1][1] / 100);
        this.refreshFormation();
        break;
      }
      case 'hit': {
        const [a, d] = [unit(ev.a), unit(ev.d)];
        const defenderHp = this.hpOf(d.slot);
        const cutin = !this.gridCombat && this.hasCutin(a, d);
        // 有特写时横幅盖住战场，镜头不必再慢慢卷过去（那 300ms 全成了出手前的空等）。
        await this.focus(a.x, a.y, this.speed > 0 && cutin, d);
        let caption: Promise<void> | undefined;
        const impact = () => {
          this.hp.set(d.slot, defenderHp - ev.dmg);
          const fx = sfxOf(ev, b);
          if (fx) playSfx(fx, 1, this.gridCombat ? contactOf(a.cls) : undefined);
          if (this.gridCombat && this.motionDuration) {
            this.damageTrail = { slot: d.slot, hp: defenderHp, at: this.time.now, duration: 245 * this.motionDuration };
            caption = this.contactCaption(d, `-${ev.dmg}`, false);
          }
          onImpact?.();
        };
        if (!this.motionDuration) impact();
        else if (cutin) {
          this.aimToken(a, d); this.aimToken(d, a);
          await this.cutin(a, d, defenderHp, impact);
        }
        else await this.strike(a, d, impact);
        onActionEnd?.();
        if (this.gridCombat) await caption;
        else await this.float(d, `-${ev.dmg}`, '#ffcf55');
        break;
      }
      case 'block': {
        const [a, d] = [unit(ev.a), unit(ev.d)];
        await this.focus(a.x, a.y, false, d);
        let caption: Promise<void> | undefined;
        const impact = () => {
          playSfx('hit', this.gridCombat ? 1 : .45, this.gridCombat ? 'block' : undefined);
          if (this.motionDuration) {
            const s = this.tk(d.slot);
            caption = this.gridCombat ? this.contactCaption(d, '格挡', true)
              : this.puff('circle_02', s.x, s.y - 10, PURPLE, { scale: 0.24, alpha: 0.95 }, { scale: 0.58, alpha: 0 }, 280);
          }
          onImpact?.();
        };
        if (this.motionDuration) await this.strike(a, d, impact, true);
        else impact();
        onActionEnd?.();
        if (this.gridCombat) await caption;
        else await Promise.all([caption, this.float(d, '格挡', '#8acfff')]);
        break;
      }
      case 'castbegin': {
        const a = unit(ev.slot);
        this.aimToken(a);
        await this.focus(a.x, a.y);
        if (this.attackMotion !== 0) await this.castBegin(a, ev.id);
        break;
      }
      case 'cast': {
        const d = unit(ev.d);
        this.hp.set(d.slot, this.hpOf(d.slot) - ev.dmg);
        await this.focus(d.x, d.y);
        if (this.attackMotion !== 0) await Promise.all([this.castHit(d, ev.id, ev.ok), this.float(d, ev.ok ? `-${ev.dmg}` : '识破', ev.ok ? '#ffcf55' : '#8acfff')]);
        break;
      }
      case 'duel': {
        // 单挑：你来我往三个回合，不扣兵力
        const [a, d] = [unit(ev.a), unit(ev.d)];
        await this.focus(d.x, d.y);
        const clash = () => playSfx('hit_heavy', 1, this.gridCombat ? 'slash' : undefined);
        if (!this.speed) { clash(); break; }
        await this.strike(d, a, clash);
        await this.strike(a, d, clash);
        await this.strike(a, d, clash);
        break;
      }
      case 'retreat':
        await this.tween({ targets: this.tk(ev.slot), alpha: 0, scale: 0.6, duration: 360, ease: 'Quad.easeIn' });
        this.tk(ev.slot).setVisible(false);
        this.refreshFormation();
        break;
      case 'recover':
        this.hp.set(ev.slot, this.hpOf(ev.slot) + ev.hp);
        await Promise.all([this.sparkle(unit(ev.slot), GREEN), this.float(unit(ev.slot), ev.hp ? `+${ev.hp}` : `士气+${ev.morale}`, '#00ba75')]);
        break;
      case 'aid': {
        // 策略补给：命中后按家族画一遍受术（回复绿光 / 振气金光 / 扰心紫旋 / 丧气压顶），再飘数值
        const d = unit(ev.d);
        if (ev.ok) this.hp.set(d.slot, this.hpOf(d.slot) + ev.hp);
        await this.focus(d.x, d.y);
        if (ev.ok) {
          const label = ev.hp ? `+${ev.hp}` : ev.morale ? `士气${ev.morale > 0 ? '+' : ''}${ev.morale}` : '回復';
          const bright = ev.hp > 0 || ev.morale > 0;
          await Promise.all([this.castHit(d, ev.id, true), this.float(d, label, bright ? '#00ba75' : '#8acfff')]);
        } else await this.float(d, '识破', '#8acfff');
        break;
      }
      case 'confuse': {
        const s = this.tk(ev.slot);
        if (ev.on) void this.puff('twirl_01', s.x, s.y - 30, PURPLE, { scale: 0.3 }, { angle: 360, alpha: 0 }, 700);
        await this.float(unit(ev.slot), ev.on ? '混乱' : '恢复', '#8acfff');
        break;
      }
      case 'exp':
        if (ev.levels) await Promise.all([this.sparkle(unit(ev.slot), GOLD), this.float(unit(ev.slot), '升级', '#ffcf55')]);
        break;
      case 'gain':
        await this.float(unit(ev.slot), '获得', '#ffcf55');
        break;
      case 'give':
        await this.float(unit(ev.d), '授予', '#ffcf55');
        break;
      case 'drop':
        await this.float(unit(ev.slot), '舍弃', '#8acfff');
        break;
      case 'hp': {
        this.hp.set(ev.slot, Math.max(0, this.hpOf(ev.slot) + ev.delta));
        await this.float(unit(ev.slot), String(ev.delta), '#ef6500');
        break;
      }
      case 'spawn': {
        if (this.gridCombat) {
          for (const slot of ev.slots) {
            const u = unit(slot);
            if (u && this.tokens.has(slot)) this.syncUnit(u);
          }
          this.refreshFormation();
          this.drawOfficerMarks();
        } else this.sync();
        await Promise.all(ev.slots.map((slot) => {
          const s = this.tk(slot);
          return this.puff('circle_05', s.x, s.y, CINNABAR, { scale: 0.2, alpha: 0.9 }, { scale: 0.9, alpha: 0 }, 480);
        }));
        break;
      }
      case 'terrain': {
        // 地形被改：在原图上盖一块同尺寸的色块，标出火烧/水攻改过的格子
        const t = this.add.rectangle(ev.x * CELL, ev.y * CELL, CELL, CELL, 0xef6500, 0.45).setOrigin(0).setDepth(0.5);
        await this.tween({ targets: t, alpha: 0.18, duration: 400 });
        break;
      }
      case 'stage':
        await this.wait(260);
        break;
      default:
        break; // objective / drama / talk 由界面层处理
    }
  }
}
