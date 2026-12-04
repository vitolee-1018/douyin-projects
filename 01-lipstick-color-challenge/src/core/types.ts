// AUTO-SYNCED FROM shared/color-challenge-core/types.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《30秒口红色感挑战》核心纯数据层类型定义
 * 对应原版：shades-data.js / color-math.js / app.js 状态结构 + 抖音卡面 3 步热身 & 路线 1 服务端扩展类型
 */

export type ShadeFamilyKey = 'all' | 'tomato' | 'crimson' | 'rose' | 'milktea' | 'berry' | 'coral';

export type ConcreteFamilyKey = Exclude<ShadeFamilyKey, 'all'>;

export type FinishKey = 'gloss' | 'velvet' | 'matte' | 'satin';

export interface LipstickShade {
  id: string;
  code: string;
  name: string;
  family: ConcreteFamilyKey;
  finish: FinishKey;
  hex: string;
  tag: string;
}

export interface ShadeFamilyMeta {
  key: ShadeFamilyKey;
  label: string;
  shortLabel: string;
  hex: string;
  desc: string;
}

export interface RankTier {
  level: number;
  minScore: number;
  name: string;
  en: string;
  hex: string;
  quote: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
  inGamut?: boolean;
}

export interface LabColor {
  L: number;
  a: number;
  b: number;
}

export interface PkCodeDecoded {
  code: string;
  seed: number;
  challengerScore: number;
}

export interface LipstickOption {
  id: string;
  code: string;
  name: string;
  hex: string;
  de: number;
  isCorrect: boolean;
}

export interface QuestionA {
  type: 'A';
  qNum: number;
  seedVal: number;
  target: LipstickShade;
  hideNames: boolean;
  options: LipstickOption[];
  difficultyDe: number;
}

export interface QuestionB {
  type: 'B';
  qNum: number;
  gridSize: number;
  shadeId: string;
  shadeName: string;
  shadeCode: string;
  baseHex: string;
  oddHex: string;
  oddIndex: number;
  realDe: number;
}

export type GameQuestion = QuestionA | QuestionB;

export type GameScreen = 'HOME' | 'PLAYING' | 'FEEDBACK_BRIEF' | 'RESULT';

export type GameMode = 'endless' | 'daily' | 'pk';

export interface MistakeItem {
  label: string;
  tagText: string;
  hexA: string;
  hexB: string;
  shadeId?: string;
  pickedShadeId?: string;
}

export interface GameStats {
  totalCorrect: number;
  totalWrong: number;
  fastSnaps: number;
  reactionSumSec: number;
  aTotal: number;
  aCorrect: number;
  bTotal: number;
  bCorrect: number;
  minDe: number | null;
  mistakes: MistakeItem[];
  shadeEvents: Array<{
    shadeId: string;
    correct: boolean;
    confusedShadeId?: string;
  }>;
}

export interface PkTarget {
  code: string;
  score: number;
  challengerNickname?: string;
  challengerTierName?: string;
  challengerMistakes?: MistakeItem[];
}

export interface PlayerProfile {
  v: number;
  playerId: string;
  nickname: string;
  bestScore: number;
  bestCombo: number;
  bestTierName: string;
  totalGames: number;
  soundEnabled: boolean;
  unlockedShades: string[];
}

export interface ResultMeter {
  label: string;
  valText: string;
  pct: number;
}

export interface ResultReport {
  score: number;
  correctCount: number;
  maxCombo: number;
  avgReact: string;
  tierLevel: number;
  tierName: string;
  tierEn: string;
  tierHex: string;
  kicker: string;
  subline: string;
  percentile: number;
  nextTierText: string;
  summary: string;
  quote: string;
  aiReview?: string;
  mistakes: MistakeItem[];
  pkCode: string;
  seed: number;
  mode: GameMode;
  family: ShadeFamilyKey;
  modeLabel: string;
  isNewBest: boolean;
  pkTarget: PkTarget | null;
  meters: ResultMeter[];
}

export interface AnswerOutcome {
  isCorrect: boolean;
  pointsGained: number;
  timeDeltaSec: number;
  isFeverMilestone: boolean;
  isFastSnap: boolean;
  newlyUnlockedShade: LipstickShade | null;
  nextDelayMs: number;
  shouldFinish: boolean;
  feedbackText: string;
}

export interface GameStateSnapshot {
  screen: GameScreen;
  mode: GameMode;
  family: ShadeFamilyKey;
  runId: number;
  seed: number;
  pkTarget: PkTarget | null;
  qNum: number;
  currentQ: GameQuestion | null;
  score: number;
  combo: number;
  maxCombo: number;
  timeLeft: number;
  gainBudgetUsed: number;
  locked: boolean;
  stats: GameStats;
  lastReport: ResultReport | null;
}

/** 抖音信息流卡面 3 步热身试炼模型（对应门禁：核心操作 ≤ 3 步） */
export interface WarmupStepA {
  stepIndex: number;
  type: 'A';
  prompt: string;
  shade: LipstickShade;
  finishLabel: string;
  failRatePct: number;
  failHint: string;
  options: Array<{
    id: string;
    code: string;
    name: string;
    hex: string;
    isCorrect: boolean;
  }>;
}

export interface WarmupStepB {
  stepIndex: number;
  type: 'B';
  prompt: string;
  shadeId: string;
  shadeCode: string;
  shadeName: string;
  gridSize: number;
  baseHex: string;
  oddHex: string;
  oddIndex: number;
  difficultyLabel: string;
  failRatePct: number;
  failHint: string;
}

export type WarmupStep = WarmupStepA | WarmupStepB;

export interface WarmupPreviewTier {
  correctCount: number;
  title: string;
  badge: string;
  comment: string;
  accentHex: string;
}

export interface WarmupHandoffPayload {
  dateKey: string;
  correctCount: number;
  totalSteps: number;
  previewTitle: string;
  selectedFamily: ShadeFamilyKey;
  timestamp: number;
}
