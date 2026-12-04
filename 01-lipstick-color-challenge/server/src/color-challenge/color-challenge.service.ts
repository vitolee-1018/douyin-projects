/**
 * 《30秒口红色感挑战》服务端核心业务与排行榜/全网翻车率存储服务
 * - 复用同源纯 TS 引擎 buildDailyCardWarmupPack 生成卡面全态 CardData
 * - 维护有界内存全服日榜/总榜（最近 7 天日榜 + 单桶 Top 500）与 60 支合法色号翻车率统计
 * - 强校验入参：服务端强制 dateKey、60 支白名单校验、理论分数上限与安全昵称生成
 */
import { Injectable } from '@nestjs/common';
import {
  LIPSTICK_SHADES,
  buildDailyCardWarmupPack,
  getBeijingDateKey,
  getRankTier,
  getShadeNameOrFallback,
  type GameMode,
  type ShadeFailStatInput,
  type ShadeFamilyKey,
} from './core';
import type { CardData, WarmupCardStep } from '../card-data/card-data.types';

const VALID_SHADE_IDS = new Set<string>(LIPSTICK_SHADES.map((s) => s.id));
const MAX_BOARD_PLAYERS = 500;
const MAX_DAILY_BUCKETS = 7;
const MIN_FAIL_STAT_SAMPLES = 20;
const MAX_REALISTIC_SCORE = 60000;
const MAX_REALISTIC_COUNT = 120;

const SAFE_NICKNAME_PREFIXES = [
  '丝绒鉴色官',
  '玫瑰试色师',
  '浆果辨色官',
  '奶茶色感师',
  '珊瑚鉴色官',
  '番茄试色官',
  '高定色感官',
  '潘通鉴色师',
];

function buildSafeNickname(playerId: string): string {
  let hash = 0;
  for (let i = 0; i < playerId.length; i += 1) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  const prefix = SAFE_NICKNAME_PREFIXES[hash % SAFE_NICKNAME_PREFIXES.length];
  const suffix = String((hash % 900) + 100);
  return `${prefix}#${suffix}`;
}

export interface ScoreRecord {
  playerId: string;
  nickname: string;
  boardKey: string;
  dateKey: string;
  score: number;
  maxCombo: number;
  correctCount: number;
  tierLevel: number;
  updatedAt: number;
}

interface ShadeStatAccumulator {
  totalAttempts: number;
  wrongCount: number;
  confusedMap: Map<string, number>;
}

export interface SubmitRunInput {
  playerId?: string;
  mode?: GameMode;
  family?: ShadeFamilyKey;
  score?: number;
  maxCombo?: number;
  correctCount?: number;
  shadeEvents?: Array<{ shadeId: string; correct: boolean; confusedShadeId?: string }>;
}

@Injectable()
export class ColorChallengeService {
  // 按 "boardKey::dateKey" 存储各玩家最高分记录（有界：最多 7 天日榜 + 1 总榜，单桶 Top 500）
  private readonly boards = new Map<string, Map<string, ScoreRecord>>();
  // 60 支合法口红全网作答与翻车率统计（白名单锁定最多 60 项）
  private readonly shadeStats = new Map<string, ShadeStatAccumulator>();

  constructor() {
    this.seedInitialStats();
  }

  /** 预置热门色号初始参考基线（防止零数据冷启动），真实对局上报后实时累加演化 */
  private seedInitialStats(): void {
    const baselines: Array<[string, number, number, string]> = [
      ['101', 120, 74, '103'],
      ['103', 110, 82, '104'],
      ['301', 140, 102, '302'],
      ['401', 96, 65, '402'],
      ['501', 88, 59, '502'],
      ['201', 104, 58, '202'],
    ];
    for (const [shadeId, total, wrong, confusedId] of baselines) {
      const acc: ShadeStatAccumulator = {
        totalAttempts: total,
        wrongCount: wrong,
        confusedMap: new Map([[confusedId, wrong]]),
      };
      this.shadeStats.set(shadeId, acc);
    }
  }

  private pruneDailyBuckets(): void {
    const dailyKeys = Array.from(this.boards.keys())
      .filter((k) => k.startsWith('daily::'))
      .sort();
    while (dailyKeys.length > MAX_DAILY_BUCKETS) {
      const oldest = dailyKeys.shift();
      if (oldest) this.boards.delete(oldest);
    }
  }

  private getFailStatsMap(): Record<string, ShadeFailStatInput> {
    const out: Record<string, ShadeFailStatInput> = {};
    for (const [shadeId, acc] of this.shadeStats.entries()) {
      if (acc.totalAttempts < MIN_FAIL_STAT_SAMPLES) continue;
      const failRatePct = Math.round((acc.wrongCount / acc.totalAttempts) * 100);
      let topConfusedId = '';
      let topConfusedCnt = -1;
      for (const [cid, cnt] of acc.confusedMap.entries()) {
        if (cnt > topConfusedCnt) {
          topConfusedCnt = cnt;
          topConfusedId = cid;
        }
      }
      out[shadeId] = {
        shadeId,
        failRatePct,
        confusedName: topConfusedId ? getShadeNameOrFallback(topConfusedId) : '姐妹色',
      };
    }
    return out;
  }

  getTopFailShades(limit = 3): Array<{
    shadeId: string;
    totalAttempts: number;
    failRatePct: number;
    confusedName: string;
  }> {
    const map = this.getFailStatsMap();
    return Object.values(map)
      .map((item) => ({
        shadeId: item.shadeId,
        totalAttempts: this.shadeStats.get(item.shadeId)?.totalAttempts || 0,
        failRatePct: item.failRatePct,
        confusedName: item.confusedName || '姐妹色',
      }))
      .sort((a, b) => b.failRatePct - a.failRatePct)
      .slice(0, limit);
  }

  /** 生成抖音信息流卡面全态 CardData（供 ALL /api/dy_card/data 调用） */
  buildDailyCardData(): CardData {
    const dateKey = getBeijingDateKey();
    const failMap = this.getFailStatsMap();
    const pack = buildDailyCardWarmupPack(dateKey, failMap);

    const steps: WarmupCardStep[] = pack.steps.map((step) => {
      if (step.type === 'A') {
        return {
          stepIndex: step.stepIndex,
          type: 'A',
          prompt: step.prompt,
          shadeId: step.shade.id,
          shadeCode: step.shade.code,
          shadeName: step.shade.name,
          shadeHex: step.shade.hex,
          shadeTag: step.shade.tag,
          finishLabel: step.finishLabel,
          failRatePct: step.failRatePct,
          failHint: step.failHint,
          options: step.options,
        };
      }
      return {
        stepIndex: step.stepIndex,
        type: 'B',
        prompt: step.prompt,
        shadeId: step.shadeId,
        shadeCode: step.shadeCode,
        shadeName: step.shadeName,
        gridSize: step.gridSize,
        baseHex: step.baseHex,
        oddHex: step.oddHex,
        oddIndex: step.oddIndex,
        difficultyLabel: step.difficultyLabel,
        failRatePct: step.failRatePct,
        failHint: step.failHint,
      };
    });

    return {
      contractVersion: '2.0.0',
      displayMode: 'initial',
      views: {
        initial: {
          kicker: `PANTONE LAB · ${pack.dateBadge}`,
          dateKey: pack.dateKey,
          dateBadge: pack.dateBadge,
          dailySeed: pack.dailySeed,
          headline: '测测你是人间潘通还是直男审美',
          subline: '3 步极速口红试炼，解锁完整 30 秒地狱微差',
          statHint: steps[0]?.failHint || '60 支经典口红色号微差试炼',
          steps,
        },
        result: {
          ctaLabel: '挑战完整30秒',
          ctaHint: '6 大色系专场 · 60 支图鉴 · 全服日榜 · AI 毒评',
          previewTiers: pack.previewTiers,
        },
      },
      userState: {},
      meta: {
        source: 'color-challenge-service',
        dateKey: pack.dateKey,
      },
    };
  }

  /** 提交完整 30s 局战绩（强校验 + 有界内存 + 服务端生成安全昵称与日期） */
  submitRun(
    rawInput: SubmitRunInput | undefined,
    openId?: string,
  ): {
    ok: boolean;
    myRank: number | null;
    totalPlayers: number;
    topFailShades: ReturnType<ColorChallengeService['getTopFailShades']>;
  } {
    if (!rawInput || typeof rawInput !== 'object') {
      return { ok: false, myRank: null, totalPlayers: 0, topFailShades: this.getTopFailShades(3) };
    }

    const dateKey = getBeijingDateKey();
    const rawId = openId || rawInput.playerId || 'anon';
    const playerId = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
    const nickname = buildSafeNickname(playerId);
    const score = Math.max(0, Math.min(MAX_REALISTIC_SCORE, Math.round(Number(rawInput.score) || 0)));
    const maxCombo = Math.max(0, Math.min(MAX_REALISTIC_COUNT, Math.round(Number(rawInput.maxCombo) || 0)));
    const correctCount = Math.max(0, Math.min(MAX_REALISTIC_COUNT, Math.round(Number(rawInput.correctCount) || 0)));
    const tierLevel = getRankTier(score).level;

    // 1. 仅统计 60 支合法色号白名单内的翻车事件（防无限 Key OOM 与假色号污染）
    if (Array.isArray(rawInput.shadeEvents)) {
      for (const ev of rawInput.shadeEvents.slice(0, 80)) {
        if (!ev || typeof ev.shadeId !== 'string' || !VALID_SHADE_IDS.has(ev.shadeId)) continue;
        let acc = this.shadeStats.get(ev.shadeId);
        if (!acc) {
          acc = { totalAttempts: 0, wrongCount: 0, confusedMap: new Map() };
          this.shadeStats.set(ev.shadeId, acc);
        }
        acc.totalAttempts += 1;
        if (!ev.correct) {
          acc.wrongCount += 1;
          if (typeof ev.confusedShadeId === 'string' && VALID_SHADE_IDS.has(ev.confusedShadeId)) {
            acc.confusedMap.set(ev.confusedShadeId, (acc.confusedMap.get(ev.confusedShadeId) || 0) + 1);
          }
        }
      }
    }

    // 2. 更新全服排行榜（仅全色系有效成绩入榜，单桶保留 Top 500）
    let myRank: number | null = null;
    let totalPlayers = 0;
    if (rawInput.family === 'all' && score > 0 && correctCount > 0) {
      const boardKey = rawInput.mode === 'daily' ? 'daily' : 'all';
      const bucketKey = boardKey === 'daily' ? `${boardKey}::${dateKey}` : `${boardKey}::global`;
      let bucket = this.boards.get(bucketKey);
      if (!bucket) {
        bucket = new Map();
        this.boards.set(bucketKey, bucket);
        if (boardKey === 'daily') this.pruneDailyBuckets();
      }

      const prev = bucket.get(playerId);
      if (!prev || score > prev.score) {
        bucket.set(playerId, {
          playerId,
          nickname,
          boardKey,
          dateKey,
          score,
          maxCombo,
          correctCount,
          tierLevel,
          updatedAt: Date.now(),
        });
      }

      const sorted = Array.from(bucket.values()).sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
      if (sorted.length > MAX_BOARD_PLAYERS) {
        const trimmed = sorted.slice(0, MAX_BOARD_PLAYERS);
        bucket.clear();
        for (const rec of trimmed) bucket.set(rec.playerId, rec);
      }

      totalPlayers = bucket.size;
      const idx = sorted.findIndex((r) => r.playerId === playerId);
      myRank = idx >= 0 && idx < MAX_BOARD_PLAYERS ? idx + 1 : null;
    }

    return {
      ok: true,
      myRank,
      totalPlayers,
      topFailShades: this.getTopFailShades(3),
    };
  }

  getLeaderboard(boardKey: string, playerId: string) {
    const normalizedBoard = boardKey === 'daily' ? 'daily' : 'all';
    const dKey = getBeijingDateKey();
    const bucketKey = normalizedBoard === 'daily' ? `${normalizedBoard}::${dKey}` : `${normalizedBoard}::global`;
    const bucket = this.boards.get(bucketKey);
    if (!bucket || bucket.size === 0) {
      return {
        ok: true,
        boardKey: normalizedBoard,
        dateKey: dKey,
        list: [],
        myRank: null,
        totalPlayers: 0,
        storageMode: 'memory',
      };
    }

    const sorted = Array.from(bucket.values()).sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
    const safePlayerId = String(playerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const myIdx = safePlayerId ? sorted.findIndex((r) => r.playerId === safePlayerId) : -1;

    return {
      ok: true,
      boardKey: normalizedBoard,
      dateKey: dKey,
      list: sorted.slice(0, 20).map((r, idx) => ({
        rank: idx + 1,
        playerId: r.playerId,
        nickname: r.nickname,
        score: r.score,
        maxCombo: r.maxCombo,
        tierLevel: r.tierLevel,
      })),
      myRank: myIdx >= 0 ? myIdx + 1 : null,
      totalPlayers: sorted.length,
      storageMode: 'memory',
    };
  }
}
