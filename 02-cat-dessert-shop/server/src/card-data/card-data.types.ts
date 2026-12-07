// AUTO-SYNCED FROM opencard/card-data/types.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《猫猫甜品屋》兴趣卡 CardDataModel 类型定义（SSOT）
 * 覆盖首屏 2 步点击二合轻互动与结果迎新礼双态，由 sync-shared.mjs 自动同步至服务端。
 */

export interface CardDemoTilePayload {
  slotIndex: number;
  itemId: string;
  name: string;
  level: number;
  chain: string;
  color: string;
  accent: string;
  imageUrl: string;
}

export interface CardDemoStepPayload {
  stepNumber: 1 | 2;
  targetPairId: string;
  targetPairName: string;
  resultId: string;
  resultName: string;
  resultLevel: number;
  resultColor: string;
  resultAccent: string;
  resultImageUrl: string;
  catBark: string;
  hintText: string;
}

export interface CardInitialViewPayload {
  dateKey: string;
  dateBadge: string;
  theme: string;
  featuredCatId: number;
  featuredCatName: string;
  featuredCatBreed: string;
  featuredCatImageUrl: string;
  initialBark: string;
  initialTiles: CardDemoTilePayload[];
  steps: [CardDemoStepPayload, CardDemoStepPayload];
  rewardStar: number;
  rewardEnergy: number;
}

export interface CardResultViewPayload {
  finalItemId: string;
  finalItemName: string;
  finalItemColor: string;
  finalItemImageUrl: string;
  resultHeadline: string;
  resultQuote: string;
  rewardStar: number;
  rewardEnergy: number;
  ctaLabel: string;
  retryLabel: string;
}

export interface CardDataViews {
  initial: CardInitialViewPayload;
  result: CardResultViewPayload;
}

export interface CardData {
  contractVersion: string;
  displayMode: 'initial' | 'result';
  views: CardDataViews;
  userState?: {
    lastMergedItemId?: string;
  };
  meta?: {
    dateKey: string;
    source: string;
  };
}

/** 平台 ALL /api/dy_card/data 固定外层响应壳 */
export interface DyCardApiResponse {
  success: boolean;
  data: string;
  message?: string;
}
