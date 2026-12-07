import { Injectable } from '@nestjs/common';
import {
  ITEMS,
  getBeijingDateKey,
  getCardDailyDemoConfig,
} from './core';
import type { CardData } from '../card-data/card-data.types';
import { CARD_CAT_URLS, CARD_ITEM_URLS } from './card-assets.config';

export interface RankEntry {
  playerId: string;
  shopName: string;
  shopTitle: string;
  score: number;
  cats: number;
  dex: number;
  isNpc?: boolean;
  updatedAt: number;
}

const NPC_STAR_BOARD: RankEntry[] = [
  { playerId: 'npc-1', shopName: '可颂香草猫咖', shopTitle: '五星猫咖传奇', score: 1680, cats: 6, dex: 20, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-2', shopName: '草莓巴菲小馆', shopTitle: '明星甜品店主', score: 1120, cats: 5, dex: 17, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-3', shopName: '布丁的法式窗台', shopTitle: '法式烘焙名厨', score: 780, cats: 4, dex: 14, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-4', shopName: '奶泡拉花研究所', shopTitle: '人气猫咖主理人', score: 460, cats: 3, dex: 11, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-5', shopName: '蛋挞黄油烘焙屋', shopTitle: '奶油甜品学徒', score: 240, cats: 2, dex: 8, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-6', shopName: '焦糖午后猫舍', shopTitle: '奶油甜品学徒', score: 120, cats: 2, dex: 6, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-7', shopName: '小满的甜点角', shopTitle: '见习烘焙师', score: 55, cats: 1, dex: 4, isNpc: true, updatedAt: 0 },
];

const NPC_DAILY_BOARD: RankEntry[] = [
  { playerId: 'npc-d1', shopName: '雪球的午后茶', shopTitle: '法式烘焙名厨', score: 4860, cats: 5, dex: 16, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-d2', shopName: '摩卡手冲吧台', shopTitle: '人气猫咖主理人', score: 4520, cats: 4, dex: 13, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-d3', shopName: '草莓糖烘焙社', shopTitle: '奶油甜品学徒', score: 4180, cats: 3, dex: 10, isNpc: true, updatedAt: 0 },
  { playerId: 'npc-d4', shopName: '蛋挞试吃小摊', shopTitle: '见习烘焙师', score: 3820, cats: 1, dex: 6, isNpc: true, updatedAt: 0 },
];

@Injectable()
export class CatDessertService {
  private readonly starBoard = new Map<string, RankEntry>();
  private readonly dailyBoards = new Map<string, Map<string, RankEntry>>();

  /**
   * 组装《猫猫甜品屋》兴趣卡全态 CardData（首屏 2 步轻互动 + 招牌出炉迎新结果）
   */
  buildDailyCardData(dateKeyOverride?: string): CardData {
    const dateKey = dateKeyOverride || getBeijingDateKey();
    const demo = getCardDailyDemoConfig(dateKey);

    const step1ResultDef = ITEMS[demo.steps[0].resultId] || ITEMS.A2;
    const step2ResultDef = ITEMS[demo.steps[1].resultId] || ITEMS.A3;

    return {
      contractVersion: '1.0.0',
      displayMode: 'initial',
      views: {
        initial: {
          dateKey: demo.dateKey,
          dateBadge: demo.dateBadge,
          theme: demo.theme,
          featuredCatId: demo.featuredCatId,
          featuredCatName: demo.featuredCatName,
          featuredCatBreed: demo.featuredCatBreed,
          featuredCatImageUrl: CARD_CAT_URLS[demo.featuredCatId] || '',
          initialBark: `帮${demo.featuredCatName}点两枚相同甜品，合出今日招牌「${demo.finalItemName}」！`,
          initialTiles: demo.initialTiles.map((t) => ({
            slotIndex: t.slotIndex,
            itemId: t.itemId,
            name: t.name,
            level: t.level,
            chain: t.chain,
            color: t.color,
            accent: t.accent,
            imageUrl: CARD_ITEM_URLS[t.itemId] || '',
          })),
          steps: [
            {
              stepNumber: 1,
              targetPairId: demo.steps[0].targetPairId,
              targetPairName: demo.steps[0].targetPairName,
              resultId: demo.steps[0].resultId,
              resultName: demo.steps[0].resultName,
              resultLevel: demo.steps[0].resultLevel,
              resultColor: step1ResultDef.color,
              resultAccent: step1ResultDef.accent,
              resultImageUrl: CARD_ITEM_URLS[demo.steps[0].resultId] || '',
              catBark: demo.steps[0].catBark,
              hintText: demo.steps[0].hintText,
            },
            {
              stepNumber: 2,
              targetPairId: demo.steps[1].targetPairId,
              targetPairName: demo.steps[1].targetPairName,
              resultId: demo.steps[1].resultId,
              resultName: demo.steps[1].resultName,
              resultLevel: demo.steps[1].resultLevel,
              resultColor: step2ResultDef.color,
              resultAccent: step2ResultDef.accent,
              resultImageUrl: CARD_ITEM_URLS[demo.steps[1].resultId] || '',
              catBark: demo.steps[1].catBark,
              hintText: demo.steps[1].hintText,
            },
          ],
          rewardStar: demo.rewardStar,
          rewardEnergy: demo.rewardEnergy,
        },
        result: {
          finalItemId: demo.finalItemId,
          finalItemName: demo.finalItemName,
          finalItemColor: step2ResultDef.color,
          finalItemImageUrl: CARD_ITEM_URLS[demo.finalItemId] || '',
          resultHeadline: `招牌「${demo.finalItemName}」出炉啦！`,
          resultQuote: demo.resultQuote,
          rewardStar: demo.rewardStar,
          rewardEnergy: demo.rewardEnergy,
          ctaLabel: '进店领礼开业',
          retryLabel: '再合一次',
        },
      },
      meta: {
        dateKey: demo.dateKey,
        source: 'server',
      },
    };
  }

  private getDailyMap(dateKey: string): Map<string, RankEntry> {
    if (this.dailyBoards.size > 7) {
      const oldestKey = this.dailyBoards.keys().next().value;
      if (oldestKey && oldestKey !== dateKey) {
        this.dailyBoards.delete(oldestKey);
      }
    }
    let map = this.dailyBoards.get(dateKey);
    if (!map) {
      map = new Map<string, RankEntry>();
      this.dailyBoards.set(dateKey, map);
    }
    return map;
  }

  submitRank(params: {
    playerId: string;
    board: number;
    score: number;
    shopName: string;
    shopTitle: string;
    cats: number;
    dex: number;
  }) {
    const score = Math.max(0, Math.min(999999, Math.round(Number(params.score) || 0)));
    if (score <= 0) {
      return { ok: false, bestScore: 0 };
    }
    const board = params.board === 2 ? 2 : 1;
    const dateKey = getBeijingDateKey();
    const targetMap = board === 2 ? this.getDailyMap(dateKey) : this.starBoard;

    const prev = targetMap.get(params.playerId);
    const bestScore = prev ? Math.max(prev.score, score) : score;

    if (targetMap.size > 200 && !prev) {
      const firstKey = targetMap.keys().next().value;
      if (firstKey) targetMap.delete(firstKey);
    }

    targetMap.set(params.playerId, {
      playerId: params.playerId,
      shopName: String(params.shopName || '我的猫猫甜品屋').trim().slice(0, 12) || '我的猫猫甜品屋',
      shopTitle: String(params.shopTitle || '见习烘焙师').slice(0, 12),
      score: bestScore,
      cats: Math.max(1, Math.min(6, Math.round(Number(params.cats) || 1))),
      dex: Math.max(1, Math.min(20, Math.round(Number(params.dex) || 1))),
      updatedAt: Date.now(),
    });

    return { ok: true, bestScore };
  }

  getLeaderboard(boardNum: number, playerId?: string) {
    const board = boardNum === 2 ? 2 : 1;
    const dateKey = getBeijingDateKey();
    const liveMap = board === 2 ? this.getDailyMap(dateKey) : this.starBoard;
    const npcBase = board === 2 ? NPC_DAILY_BOARD : NPC_STAR_BOARD;

    const merged = [...npcBase, ...Array.from(liveMap.values())]
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    let myRank: number | null = null;
    let myScore: number | null = null;
    if (playerId) {
      const idx = merged.findIndex((item) => item.playerId === playerId);
      if (idx >= 0) {
        myRank = idx + 1;
        myScore = merged[idx].score;
      } else {
        const selfEntry = liveMap.get(playerId);
        if (selfEntry) myScore = selfEntry.score;
      }
    }

    return {
      ok: true,
      board,
      dateKey,
      list: merged.map((entry, idx) => ({
        rank: idx + 1,
        shopName: entry.shopName,
        shopTitle: entry.shopTitle,
        score: entry.score,
        cats: entry.cats,
        dex: entry.dex,
        isSelf: Boolean(playerId && entry.playerId === playerId),
      })),
      myRank,
      myScore,
    };
  }
}
