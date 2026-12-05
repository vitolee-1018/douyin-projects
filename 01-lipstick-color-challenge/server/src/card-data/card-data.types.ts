// AUTO-SYNCED FROM opencard/card-data/types.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * CardData 类型定义（SSOT）。
 * 对应《30秒口红色感挑战》兴趣卡卡面全态视图：3 步极速口红试炼 + 热身预览结果
 * 与 server/src/card-data/card-data.types.ts 保持完全一致。
 */

export interface WarmupCardOption {
  id: string;
  name: string;
  hex: string;
  isCorrect: boolean;
}

export interface WarmupCardStepA {
  stepIndex: number;
  type: 'A';
  prompt: string;
  shadeId: string;
  shadeName: string;
  shadeHex: string;
  shadeTag: string;
  finishLabel: string;
  failRatePct: number;
  failHint: string;
  options: WarmupCardOption[];
}

export interface WarmupCardStepB {
  stepIndex: number;
  type: 'B';
  prompt: string;
  shadeId: string;
  shadeName: string;
  gridSize: number;
  baseHex: string;
  oddHex: string;
  oddIndex: number;
  difficultyLabel: string;
  failRatePct: number;
  failHint: string;
}

export type WarmupCardStep = WarmupCardStepA | WarmupCardStepB;

export interface WarmupPreviewTierPayload {
  correctCount: number;
  title: string;
  badge: string;
  comment: string;
  accentHex: string;
}

export interface InitialViewPayload {
  kicker: string;
  dateKey: string;
  dateBadge: string;
  dailySeed: number;
  headline: string;
  subline: string;
  statHint: string;
  steps: WarmupCardStep[];
}

export interface ResultViewPayload {
  ctaLabel: string;
  ctaHint: string;
  previewTiers: WarmupPreviewTierPayload[];
}

export interface CardDataViews {
  initial: InitialViewPayload;
  result: ResultViewPayload;
}

export interface CardData {
  contractVersion: string;
  displayMode: 'initial' | 'result';
  views: CardDataViews;
  userState?: {
    lastCorrectCount?: number;
  };
  meta?: {
    source?: string;
    dateKey?: string;
  };
}

/** 平台 dy_card/data 外层响应壳（固定） */
export interface DyCardApiResponse {
  success: boolean;
  data: string;
  message?: string;
}
