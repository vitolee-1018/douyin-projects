// AUTO-SYNCED FROM shared/cat-dessert-core/types.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《猫猫甜品屋》平台无关纯核心类型定义（SSOT）
 * 严格零 DOM / 零平台 SDK 依赖，供落地页、服务端与 Node 单元测试共用。
 */

export type ChainCode = 'A' | 'B' | 'C' | 'S' | 'G' | 'E' | 'T';
export type GeneratorId = 'G1' | 'G2';
export type ConsumableType = 'energy' | 'star';

export interface ItemDef {
  id: string;
  chain: ChainCode;
  level: number;
  maxLevel: number;
  name: string;
  sellCoin: number;
  starVal: number;
  gen?: GeneratorId | null;
  next?: string | null;
  color: string;
  accent: string;
  commemorative?: boolean;
  isGenerator?: boolean;
  isConsumable?: boolean;
  consumeType?: ConsumableType;
  value?: number;
}

export interface ChainMeta {
  label: string;
  badge: string;
  color: string;
  genId: GeneratorId | null;
  genName: string;
}

export interface GeneratorLevelConfig {
  lv: number;
  cap: number;
  regenMs: number;
  drops: Array<[string, number]>;
}

export interface GeneratorDef {
  id: GeneratorId;
  name: string;
  mainChain: 'A' | 'B';
  levels: GeneratorLevelConfig[];
}

export interface AreaTier {
  cost: number;
  title: string;
  desc: string;
  unlockCat?: number;
  perk: string;
}

export interface AreaDef {
  index: number;
  name: string;
  lv0: string;
  lv1: AreaTier;
  lv2: AreaTier;
}

export interface CatDef {
  id: number;
  name: string;
  breed: string;
  bodyColor: string;
  bellyColor: string;
  stripeColor: string;
  patchColor?: string;
  eyeColor: string;
  eyeColorRight?: string;
  accessory: 'chef_hat' | 'mint_bow' | 'berry_clip' | 'apron' | 'pink_ribbon' | 'berry_cape';
  homePos: { x: number; y: number };
  story: string[];
  barks: string[];
}

export interface PhotoFilterDef {
  id: number;
  name: string;
  tint: string;
  vignette: string;
}

export interface PhotoStickerDef {
  id: number;
  text: string;
  bg: string;
  border: string;
  fg: string;
}

export interface ShareTemplateDef {
  title: string;
  content: string;
}

export interface MealSlotDef {
  id: 'morning' | 'afternoon' | 'evening';
  name: string;
  startHour: number;
  endHour: number;
  energy: number;
  giftItem: string;
  desc: string;
}

export interface VipCustomerDef {
  id: string;
  name: string;
  tag: string;
  reqPool: string[];
}

export type AchievementMetric =
  | 'mrgSum'
  | 'webBrokenSum'
  | 'ordSum'
  | 'areaProg'
  | 'catCount'
  | 'feverSum'
  | 'dexCount';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  metric: AchievementMetric;
  target: number;
  star: number;
  energy: number;
  coin: number;
}

export interface ShopTitleDef {
  minAch: number;
  title: string;
}

export interface DailyMenu {
  dateKey: string;
  theme: string;
  stampLabel: string;
  reqs: [string, string, string];
  rewardStar: number;
  rewardEnergy: number;
}

export interface BoardCell {
  id: string;
  lock: number;
  bubbleUntil?: number;
  bubbleCoin?: number;
}

export interface GeneratorState {
  lv: number;
  chg: number;
  ts: number;
  pC: number;
  pH: number;
}

export interface OrderItem {
  id: number;
  slot: 0 | 1 | 2;
  customer: string;
  req: string[];
  star: number;
  en: number;
}

export interface DailyProgress {
  dateKey: string;
  steps: number;
  done: boolean;
  delivered: [boolean, boolean, boolean];
  score: number;
}

export interface CatsState {
  unlocked: number[];
  petCd: Record<string, number>;
}

export interface VipOrder {
  customer: string;
  req: string;
  star: number;
  coin: number;
  expiresAt: number;
}

export interface PhotoCatPlacement {
  id: number;
  x: number;
  y: number;
  pose: number;
  scale: number;
  flip: number;
}

export interface PhotoDessertPlacement {
  id: string;
  x: number;
  y: number;
}

export interface PhotoStickerPlacement {
  id: number;
  x: number;
  y: number;
  rot: number;
}

export interface PhotoState {
  filter: number;
  cats: PhotoCatPlacement[];
  desserts: PhotoDessertPlacement[];
  stickers: PhotoStickerPlacement[];
}

export interface LastUndoRecord {
  idx: number;
  id: string;
  coin: number;
  bonusEnergy: number;
  expiresAt: number;
}

export interface GameState {
  v: number;
  ts: number;
  en: number;
  enTs: number;
  teaCd: number;
  star: number;
  starSum: number;
  coin: number;
  milkBuysToday: number;
  milkBuyDay: string;
  recCnt: number;
  mrgSum: number;
  ordSum: number;
  shopName: string;
  firstDay: string;
  dayCount: number;
  feverMeter: number;
  feverUntil: number;
  comboCount: number;
  lastMergeAt: number;
  gen: Record<GeneratorId, GeneratorState>;
  board: Array<BoardCell | null>;
  fridge: string[];
  orders: OrderItem[];
  nextOrderId: number;
  slot3RefreshAt: number;
  daily: DailyProgress;
  areas: number[];
  cats: CatsState;
  dex: string[];
  dexClaimed: string[];
  achClaimed: string[];
  webBrokenSum: number;
  feverSum: number;
  petSum: number;
  orderStreak: number;
  vipOrder: VipOrder | null;
  mealsDay: string;
  mealsClaimed: string[];
  supplyNextAt: number;
  photo: PhotoState;
  lastUndo: LastUndoRecord | null;
  tutorialDone: boolean;
  guideSeen: boolean;
  muted: boolean;
  /** 已领取卡面热身迎新礼的日期 key（防重复领取） */
  handoffClaimedDay: string;
  /** 是否已领取「关注作者加满体力」 */
  followRefillDone: boolean;
  /** 「分享好友加满体力」统计日期与当日已领次数 */
  shareRefillDay: string;
  shareRefillCount: number;
}

export interface SerializedState {
  v: number;
  ts: number;
  en: number;
  enTs: number;
  teaCd: number;
  star: number;
  starSum: number;
  coin: number;
  mbt: number;
  mbd: string;
  recCnt: number;
  mrgSum: number;
  ordSum: number;
  shopName: string;
  firstDay: string;
  dayCount: number;
  fm: number;
  fu: number;
  gen: Record<GeneratorId, GeneratorState>;
  board: Array<0 | string | [string, number]>;
  fridge: string[];
  orders: OrderItem[];
  nextOrderId: number;
  daily: DailyProgress;
  areas: number[];
  cats: CatsState;
  dex: string[];
  dexCl: string[];
  achCl: string[];
  wb: number;
  fv: number;
  os: number;
  md: string;
  mc: string[];
  sn: number;
  photo: PhotoState;
  tut: 0 | 1;
  gs: 0 | 1;
  muted: 0 | 1;
  hcd?: string;
  frd?: 0 | 1;
  srd?: string;
  src?: number;
}

/** 兴趣卡卡面 -> 落地页交接的热身合成状态 */
export interface CardHandoffPayload {
  dateKey: string;
  mergedItemId: string;
  mergedItemName: string;
  mergeSteps: number;
  bonusStar: number;
  bonusEnergy: number;
  catId: number;
  timestamp: number;
}

/** 卡面每日轻量二合试玩配方 */
export interface CardDailyDemoTile {
  slotIndex: number;
  itemId: string;
  name: string;
  level: number;
  chain: ChainCode;
  color: string;
  accent: string;
  /** 在 sprites.png (7×4 网格) 中的列/行索引，便于精准裁切或展示 */
  spriteCol: number;
  spriteRow: number;
}

export interface CardDailyDemoStep {
  stepNumber: 1 | 2;
  targetPairId: string;
  targetPairName: string;
  resultId: string;
  resultName: string;
  resultLevel: number;
  catBark: string;
  hintText: string;
}

export interface CardDailyDemoConfig {
  dateKey: string;
  dateBadge: string;
  theme: string;
  featuredCatId: number;
  featuredCatName: string;
  featuredCatBreed: string;
  initialTiles: CardDailyDemoTile[];
  steps: [CardDailyDemoStep, CardDailyDemoStep];
  finalItemId: string;
  finalItemName: string;
  resultQuote: string;
  rewardStar: number;
  rewardEnergy: number;
}

export interface VisitSnapshotCompact {
  v: 1;
  n: string;
  d: number;
  f: number;
  a: number[];
  x: number;
  s: number;
  ds: string;
  c: Array<[number, number, number, number, number, number]>;
  p: Array<[string, number, number]>;
  k: Array<[number, number, number, number]>;
}

export interface VisitSnapshotParsed {
  shopName: string;
  dayCount: number;
  filter: number;
  areas: number[];
  dexCount: number;
  starSum: number;
  dailyStamp: string;
  cats: Array<{ id: number; x: number; y: number; pose: number; scale: number; flip: boolean }>;
  desserts: Array<{ id: string; x: number; y: number }>;
  stickers: Array<{ id: number; x: number; y: number; rot: number }>;
}

export interface MealStatusItem {
  id: MealSlotDef['id'];
  name: string;
  desc: string;
  energy: number;
  claimed: boolean;
  active: boolean;
  canClaim: boolean;
}

export interface AchievementProgressItem {
  id: string;
  title: string;
  desc: string;
  current: number;
  target: number;
  star: number;
  energy: number;
  coin: number;
  claimed: boolean;
  ready: boolean;
}

export interface RedDotSummary {
  supply: number;
  ach: number;
  dex: number;
  renovate: number;
}
