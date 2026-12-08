import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { CallOptions } from '@open-dy/ai_coding_sdk/openapi';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';
import {
  ITEMS,
  getBeijingDateKey,
  getCardDailyDemoConfig,
} from './core';
import type { CardData } from '../card-data/card-data.types';
import { CARD_CAT_URLS, CARD_ITEM_URLS } from './card-assets.config';
import { ContentSafetyService, type ShopNameCensorResult } from './content-safety.service';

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

interface RankDbRow extends RowDataPacket {
  player_id: string;
  shop_name: string;
  shop_title: string;
  score: number;
  cats: number;
  dex: number;
  updated_at: number;
}

interface CountDbRow extends RowDataPacket {
  cnt: number;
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
export class CatDessertService implements OnModuleDestroy {
  private readonly starBoard = new Map<string, RankEntry>();
  private readonly dailyBoards = new Map<string, Map<string, RankEntry>>();
  private pool: Pool | null = null;
  private lastDbFailAt = 0;

  constructor(private readonly contentSafetyService: ContentSafetyService) {}

  censorShopName(rawShopName: unknown, options?: CallOptions): Promise<ShopNameCensorResult> {
    return this.contentSafetyService.censorShopName(rawShopName, options, { allowCache: false });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      await p.end().catch(() => undefined);
    }
  }

  private getMysqlPool(): Pool | null {
    if (this.pool) return this.pool;
    // 短暂退避，避免 MySQL 不可达时每次请求阻塞
    if (this.lastDbFailAt && Date.now() - this.lastDbFailAt < 30000) {
      return null;
    }
    const address = process.env.MYSQL_ADDRESS?.trim();
    const user = process.env.MYSQL_USERNAME?.trim();
    const password = process.env.MYSQL_PASSWORD;
    if (!address || !user || !password) {
      return null;
    }
    const lastColon = address.lastIndexOf(':');
    if (lastColon === -1) return null;
    const host = address.substring(0, lastColon);
    const port = Number.parseInt(address.substring(lastColon + 1), 10);
    if (!host || Number.isNaN(port)) return null;

    this.pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database: 'myapp',
      waitForConnections: true,
      connectionLimit: 6,
      queueLimit: 0,
      connectTimeout: 4000,
    });
    return this.pool;
  }

  private markDbError(context: string, err: unknown): void {
    this.lastDbFailAt = Date.now();
    console.warn(`[cat-dessert-rank] ${context} fallback to memory:`, err instanceof Error ? err.message : err);
  }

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
          ctaLabel: '领迎新礼进店',
          retryLabel: '再试一次',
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

  private updateMemoryRank(
    board: 1 | 2,
    dateKey: string,
    entry: RankEntry,
  ): number {
    const targetMap = board === 2 ? this.getDailyMap(dateKey) : this.starBoard;
    const prev = targetMap.get(entry.playerId);
    const bestScore = prev ? Math.max(prev.score, entry.score) : entry.score;

    if (targetMap.size > 200 && !prev) {
      const firstKey = targetMap.keys().next().value;
      if (firstKey) targetMap.delete(firstKey);
    }

    targetMap.set(entry.playerId, {
      ...entry,
      score: bestScore,
    });
    return bestScore;
  }

  async submitRank(params: {
    playerId: string;
    board: number;
    score: number;
    shopName: string;
    shopTitle: string;
    cats: number;
    dex: number;
    options?: CallOptions;
  }) {
    const score = Math.max(0, Math.min(999999, Math.round(Number(params.score) || 0)));
    if (score <= 0) {
      return { ok: false, bestScore: 0 };
    }
    const board: 1 | 2 = params.board === 2 ? 2 : 1;
    const dateKey = getBeijingDateKey();
    const dbDateKey = board === 2 ? dateKey : 'ALL';
    const playerId = String(params.playerId || 'guest-bakery').trim().slice(0, 128) || 'guest-bakery';
    const shopName = await this.contentSafetyService.resolveSafeShopNameForRank(
      params.shopName,
      params.options,
    );
    const shopTitle = String(params.shopTitle || '见习烘焙师').trim().slice(0, 12) || '见习烘焙师';
    const cats = Math.max(1, Math.min(6, Math.round(Number(params.cats) || 1)));
    const dex = Math.max(1, Math.min(20, Math.round(Number(params.dex) || 1)));
    const now = Date.now();

    let bestScore = this.updateMemoryRank(board, dateKey, {
      playerId,
      shopName,
      shopTitle,
      score,
      cats,
      dex,
      updatedAt: now,
    });

    const pool = this.getMysqlPool();
    if (pool) {
      try {
        await pool.execute(
          `INSERT INTO cat_dessert_rank
            (board, date_key, player_id, shop_name, shop_title, score, cats, dex, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
            shop_name = VALUES(shop_name),
            shop_title = VALUES(shop_title),
            score = GREATEST(score, VALUES(score)),
            cats = GREATEST(cats, VALUES(cats)),
            dex = GREATEST(dex, VALUES(dex)),
            updated_at = VALUES(updated_at)`,
          [board, dbDateKey, playerId, shopName, shopTitle, score, cats, dex, now],
        );
        const [rows] = await pool.execute<RankDbRow[]>(
          `SELECT score FROM cat_dessert_rank WHERE board = ? AND date_key = ? AND player_id = ? LIMIT 1`,
          [board, dbDateKey, playerId],
        );
        if (rows.length > 0) {
          bestScore = Math.max(bestScore, Number(rows[0].score) || 0);
        }
      } catch (err) {
        this.markDbError('submitRank', err);
      }
    }

    return { ok: true, bestScore, shopName };
  }

  async getLeaderboard(boardNum: number, playerId?: string) {
    const board: 1 | 2 = boardNum === 2 ? 2 : 1;
    const dateKey = getBeijingDateKey();
    const dbDateKey = board === 2 ? dateKey : 'ALL';
    const npcBase = board === 2 ? NPC_DAILY_BOARD : NPC_STAR_BOARD;

    let liveEntries: RankEntry[] = [];
    let selfEntryFromDb: RankEntry | null = null;
    let dbHigherCount: number | null = null;
    let usedMysql = false;

    const pool = this.getMysqlPool();
    if (pool) {
      try {
        const [rows] = await pool.execute<RankDbRow[]>(
          `SELECT player_id, shop_name, shop_title, score, cats, dex, updated_at
           FROM cat_dessert_rank
           WHERE board = ? AND date_key = ?
           ORDER BY score DESC, updated_at ASC
           LIMIT 20`,
          [board, dbDateKey],
        );
        liveEntries = rows.map((r) => ({
          playerId: r.player_id,
          shopName: r.shop_name,
          shopTitle: r.shop_title,
          score: Number(r.score) || 0,
          cats: Number(r.cats) || 1,
          dex: Number(r.dex) || 1,
          updatedAt: Number(r.updated_at) || 0,
        }));
        usedMysql = true;

        if (playerId && !liveEntries.some((e) => e.playerId === playerId)) {
          const [selfRows] = await pool.execute<RankDbRow[]>(
            `SELECT player_id, shop_name, shop_title, score, cats, dex, updated_at
             FROM cat_dessert_rank
             WHERE board = ? AND date_key = ? AND player_id = ?
             LIMIT 1`,
            [board, dbDateKey, playerId],
          );
          if (selfRows.length > 0) {
            const sr = selfRows[0];
            selfEntryFromDb = {
              playerId: sr.player_id,
              shopName: sr.shop_name,
              shopTitle: sr.shop_title,
              score: Number(sr.score) || 0,
              cats: Number(sr.cats) || 1,
              dex: Number(sr.dex) || 1,
              updatedAt: Number(sr.updated_at) || 0,
            };
            const [cntRows] = await pool.execute<CountDbRow[]>(
              `SELECT COUNT(*) AS cnt
               FROM cat_dessert_rank
               WHERE board = ? AND date_key = ? AND score > ?`,
              [board, dbDateKey, selfEntryFromDb.score],
            );
            dbHigherCount = Number(cntRows[0]?.cnt) || 0;
          }
        }
      } catch (err) {
        this.markDbError('getLeaderboard', err);
      }
    }

    if (!usedMysql) {
      const liveMap = board === 2 ? this.getDailyMap(dateKey) : this.starBoard;
      liveEntries = Array.from(liveMap.values());
    }

    const merged = [...npcBase, ...liveEntries]
      .sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt)
      .slice(0, 20);

    let myRank: number | null = null;
    let myScore: number | null = null;
    if (playerId) {
      const idx = merged.findIndex((item) => item.playerId === playerId);
      if (idx >= 0) {
        myRank = idx + 1;
        myScore = merged[idx].score;
      } else if (selfEntryFromDb) {
        const selfScore = selfEntryFromDb.score;
        myScore = selfScore;
        const npcHigher = npcBase.filter((n) => n.score > selfScore).length;
        myRank = (dbHigherCount || 0) + npcHigher + 1;
      } else if (!usedMysql) {
        const liveMap = board === 2 ? this.getDailyMap(dateKey) : this.starBoard;
        const selfEntry = liveMap.get(playerId);
        if (selfEntry) myScore = selfEntry.score;
      }
    }

    return {
      ok: true,
      board,
      dateKey,
      source: usedMysql ? 'mysql' : 'memory',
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
