/**
 * 《30秒口红色感挑战》服务端核心业务与排行榜/全网翻车率存储服务
 * - 复用同源纯 TS 引擎 buildDailyCardWarmupPack 生成卡面全态 CardData
 * - 维护有界内存全服日榜/总榜（最近 7 天日榜 + 单桶 Top 500）与 100 款合法色号翻车率统计
 * - 强校验入参：服务端强制 dateKey、100 款白名单校验、理论分数上限与安全昵称生成
 */
import { Injectable } from '@nestjs/common';
import {
  LIPSTICK_SHADES,
  buildDailyCardWarmupPack,
  computeQuestionScore,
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
const MAX_EVENTS_PER_SHADE_PER_RUN = 3;
const SUBMIT_RATE_WINDOW_MS = 60_000;
const SUBMIT_RATE_MAX_CALLS = 15;
const SUBMIT_ANON_MAX_CALLS = 60;
const MAX_SUBMIT_RATE_BUCKETS = 1000;

function computeMaxPossibleScore(correctCount: number, maxCombo: number): number {
  let total = 0;
  for (let i = 1; i <= correctCount; i += 1) {
    // 预留最多 10 题误答导致题号前移的合法余量，同时彻底阻断如 correctCount=1 报 60000 分的篡改
    const qNum = Math.min(31, i + 10);
    const combo = Math.min(maxCombo, i);
    total += computeQuestionScore('A', qNum, 0.5, combo);
  }
  return Math.min(MAX_REALISTIC_SCORE, total);
}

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

interface BoardSortedCache {
  dirty: boolean;
  sorted: ScoreRecord[];
  topList: Array<{
    rank: number;
    playerId: string;
    nickname: string;
    score: number;
    maxCombo: number;
    tierLevel: number;
  }>;
  rankByPlayerId: Map<string, number>;
}

@Injectable()
export class ColorChallengeService {
  // 按 "boardKey::dateKey" 存储各玩家最高分记录（有界：最多 7 天日榜 + 1 总榜，单桶 Top 500）
  private readonly boards = new Map<string, Map<string, ScoreRecord>>();
  // 排行榜有序切片按写入脏位缓存，避免每次读取重复全量排序
  private readonly boardSortedCache = new Map<string, BoardSortedCache>();
  // 100 款合法唇色全网作答与翻车率统计（白名单锁定最多 100 项）
  private readonly shadeStats = new Map<string, ShadeStatAccumulator>();
  private statsVersion = 0;
  // submitRun 滑动窗口限流桶
  private readonly submitRateBuckets = new Map<string, number[]>();
  // 每日 3 步热身题目骨架按北京时间日期缓存，避免每次卡面请求重复 Lab/ΔE 计算
  private cachedWarmupDateKey = '';
  private cachedWarmupPack: ReturnType<typeof buildDailyCardWarmupPack> | null = null;
  // 按 dateKey + statsVersion 缓存完整 CardData 对象
  private cachedCardDataKey = '';
  private cachedCardData: CardData | null = null;

  constructor() {
    this.seedInitialStats();
  }

  getDailyCardCacheKey(dateKey?: string): string {
    return `${dateKey || getBeijingDateKey()}::${this.statsVersion}`;
  }

  private markBoardDirty(bucketKey: string): void {
    const cached = this.boardSortedCache.get(bucketKey);
    if (cached) {
      cached.dirty = true;
    }
  }

  private buildSortedCache(bucketKey: string, bucket: Map<string, ScoreRecord>): BoardSortedCache {
    const sorted = Array.from(bucket.values()).sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
    const topList = sorted.slice(0, 20).map((r, idx) => ({
      rank: idx + 1,
      playerId: r.playerId,
      nickname: r.nickname,
      score: r.score,
      maxCombo: r.maxCombo,
      tierLevel: r.tierLevel,
    }));
    const rankByPlayerId = new Map<string, number>();
    for (let i = 0; i < sorted.length; i += 1) {
      rankByPlayerId.set(sorted[i].playerId, i + 1);
    }
    const entry: BoardSortedCache = {
      dirty: false,
      sorted,
      topList,
      rankByPlayerId,
    };
    this.boardSortedCache.set(bucketKey, entry);
    return entry;
  }

  private checkSubmitRateLimit(callerKey: string, maxCalls: number): boolean {
    const now = Date.now();
    if (this.submitRateBuckets.size >= MAX_SUBMIT_RATE_BUCKETS && !this.submitRateBuckets.has(callerKey)) {
      for (const [key, stamps] of this.submitRateBuckets.entries()) {
        if (stamps.every((ts) => now - ts >= SUBMIT_RATE_WINDOW_MS)) {
          this.submitRateBuckets.delete(key);
        }
      }
      if (this.submitRateBuckets.size >= MAX_SUBMIT_RATE_BUCKETS) {
        const oldestKey = this.submitRateBuckets.keys().next().value;
        if (oldestKey) this.submitRateBuckets.delete(oldestKey);
      }
    }
    const prev = this.submitRateBuckets.get(callerKey) || [];
    const recent = prev.filter((ts) => now - ts < SUBMIT_RATE_WINDOW_MS);
    if (recent.length >= maxCalls) {
      this.submitRateBuckets.set(callerKey, recent);
      return false;
    }
    recent.push(now);
    this.submitRateBuckets.set(callerKey, recent);
    return true;
  }

  private upsertBoard(
    boardKey: 'daily' | 'all',
    dateKey: string,
    record: ScoreRecord,
  ): { totalPlayers: number; currentRunRank: number | null } {
    const bucketKey = boardKey === 'daily' ? `${boardKey}::${dateKey}` : `${boardKey}::global`;
    let bucket = this.boards.get(bucketKey);
    if (!bucket) {
      bucket = new Map();
      this.boards.set(bucketKey, bucket);
      if (boardKey === 'daily') this.pruneDailyBuckets();
    }

    const prev = bucket.get(record.playerId);
    if (!prev || record.score > prev.score) {
      bucket.set(record.playerId, record);
      this.markBoardDirty(bucketKey);
    }

    if (bucket.size > MAX_BOARD_PLAYERS) {
      const sorted = Array.from(bucket.values()).sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
      const trimmed = sorted.slice(0, MAX_BOARD_PLAYERS);
      bucket.clear();
      for (const rec of trimmed) bucket.set(rec.playerId, rec);
      this.buildSortedCache(bucketKey, bucket);
    }

    // 按本局实际得分计算本局即时排名（避免历史更高分导致低分局误报「第 1 名」）
    let higherCount = 0;
    for (const rec of bucket.values()) {
      if (rec.playerId === record.playerId) continue;
      if (rec.score > record.score) higherCount += 1;
    }
    const currentRunRank = higherCount < MAX_BOARD_PLAYERS ? higherCount + 1 : null;
    return { totalPlayers: bucket.size, currentRunRank };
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
    this.statsVersion += 1;
  }

  private pruneDailyBuckets(): void {
    const dailyKeys = Array.from(this.boards.keys())
      .filter((k) => k.startsWith('daily::'))
      .sort();
    while (dailyKeys.length > MAX_DAILY_BUCKETS) {
      const oldest = dailyKeys.shift();
      if (oldest) {
        this.boards.delete(oldest);
        this.boardSortedCache.delete(oldest);
      }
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

  /** 生成抖音信息流卡面全态 CardData（供 ALL /api/dy_card/data 调用，按 dateKey + statsVersion 缓存） */
  buildDailyCardData(): CardData {
    const dateKey = getBeijingDateKey();
    const cacheKey = this.getDailyCardCacheKey(dateKey);
    if (this.cachedCardDataKey === cacheKey && this.cachedCardData) {
      return this.cachedCardData;
    }

    if (this.cachedWarmupDateKey !== dateKey || !this.cachedWarmupPack) {
      this.cachedWarmupPack = buildDailyCardWarmupPack(dateKey, {});
      this.cachedWarmupDateKey = dateKey;
    }
    const pack = this.cachedWarmupPack;
    const failMap = this.getFailStatsMap();

    const steps: WarmupCardStep[] = pack.steps.map((step) => {
      const shadeId = step.type === 'A' ? step.shade.id : step.shadeId;
      const liveStat = failMap[shadeId];
      const failRatePct = liveStat ? liveStat.failRatePct : step.failRatePct;
      const failHint = liveStat
        ? step.type === 'A'
          ? `全网 ${liveStat.failRatePct}% 的人容易把这支认成「${liveStat.confusedName || '姐妹色'}」`
          : `全网 ${liveStat.failRatePct}% 的人在 3×3 姐妹色矩阵眼花失手`
        : step.failHint;

      if (step.type === 'A') {
        return {
          stepIndex: step.stepIndex,
          type: 'A',
          prompt: step.prompt,
          shadeId: step.shade.id,
          shadeName: step.shade.name,
          shadeHex: step.shade.hex,
          shadeTag: step.shade.tag,
          finishLabel: step.finishLabel,
          failRatePct,
          failHint,
          options: step.options,
        };
      }
      return {
        stepIndex: step.stepIndex,
        type: 'B',
        prompt: step.prompt,
        shadeId: step.shadeId,
        shadeName: step.shadeName,
        gridSize: step.gridSize,
        baseHex: step.baseHex,
        oddHex: step.oddHex,
        oddIndex: step.oddIndex,
        difficultyLabel: step.difficultyLabel,
        failRatePct,
        failHint,
      };
    });

    const cardData: CardData = {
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
          statHint: steps[0]?.failHint || '100 款精选唇色微差挑战',
          steps,
        },
        result: {
          ctaLabel: '测完整30秒',
          ctaHint: '10大色系 · 100款唇色 · 全服日榜',
          previewTiers: pack.previewTiers,
        },
      },
      userState: {},
      meta: {
        source: 'color-challenge-service',
        dateKey: pack.dateKey,
      },
    };
    this.cachedCardDataKey = cacheKey;
    this.cachedCardData = cardData;
    return cardData;
  }

  /** 提交完整 30s 局战绩（强校验 + 限流 + 有界内存 + 服务端生成安全昵称与日期） */
  submitRun(
    rawInput: SubmitRunInput | undefined,
    openId?: string,
    clientIp?: string,
  ): {
    ok: boolean;
    myRank: number | null;
    totalPlayers: number;
    topFailShades: ReturnType<ColorChallengeService['getTopFailShades']>;
  } {
    if (!rawInput || typeof rawInput !== 'object') {
      return { ok: false, myRank: null, totalPlayers: 0, topFailShades: this.getTopFailShades(3) };
    }

    const callerKey = String(openId || clientIp || 'anon').slice(0, 64);
    const maxCalls = callerKey === 'anon' ? SUBMIT_ANON_MAX_CALLS : SUBMIT_RATE_MAX_CALLS;
    if (!this.checkSubmitRateLimit(callerKey, maxCalls)) {
      return { ok: false, myRank: null, totalPlayers: 0, topFailShades: this.getTopFailShades(3) };
    }

    const isDev = process.env.APP_ENV === 'DEV';
    // 生产环境无网关签发 openId 时拒绝写入公共榜与翻车率统计（防止伪造 playerId 刷榜）
    if (!isDev && !openId) {
      return { ok: true, myRank: null, totalPlayers: 0, topFailShades: this.getTopFailShades(3) };
    }

    const dateKey = getBeijingDateKey();
    const rawId = openId || rawInput.playerId || 'anon';
    const playerId = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'anon';
    const nickname = buildSafeNickname(playerId);
    const correctCount = Math.max(0, Math.min(MAX_REALISTIC_COUNT, Math.round(Number(rawInput.correctCount) || 0)));
    const maxCombo = Math.max(0, Math.min(correctCount, Math.round(Number(rawInput.maxCombo) || 0)));
    const rawScore = Math.max(0, Math.min(MAX_REALISTIC_SCORE, Math.round(Number(rawInput.score) || 0)));
    const maxPossibleScore = computeMaxPossibleScore(correctCount, maxCombo);
    if (rawScore > maxPossibleScore) {
      return { ok: false, myRank: null, totalPlayers: 0, topFailShades: this.getTopFailShades(3) };
    }
    const score = rawScore;
    const tierLevel = getRankTier(score).level;

    // 1. 仅统计 100 款合法色号白名单内的翻车事件（防自混淆、单局单色刷票与 OOM）
    let statsMutated = false;
    if (Array.isArray(rawInput.shadeEvents)) {
      const perShadeCount = new Map<string, number>();
      for (const ev of rawInput.shadeEvents.slice(0, 80)) {
        if (!ev || typeof ev.shadeId !== 'string' || !VALID_SHADE_IDS.has(ev.shadeId)) continue;
        const used = perShadeCount.get(ev.shadeId) || 0;
        if (used >= MAX_EVENTS_PER_SHADE_PER_RUN) continue;
        perShadeCount.set(ev.shadeId, used + 1);

        let acc = this.shadeStats.get(ev.shadeId);
        if (!acc) {
          acc = { totalAttempts: 0, wrongCount: 0, confusedMap: new Map() };
          this.shadeStats.set(ev.shadeId, acc);
        }
        acc.totalAttempts += 1;
        statsMutated = true;
        if (!ev.correct) {
          acc.wrongCount += 1;
          if (
            typeof ev.confusedShadeId === 'string' &&
            ev.confusedShadeId !== ev.shadeId &&
            VALID_SHADE_IDS.has(ev.confusedShadeId)
          ) {
            acc.confusedMap.set(ev.confusedShadeId, (acc.confusedMap.get(ev.confusedShadeId) || 0) + 1);
          }
        }
      }
    }
    if (statsMutated) {
      this.statsVersion += 1;
    }

    // 2. 更新全服排行榜（仅全色系有效成绩入榜；daily 同题赛同步计入日榜与总榜）
    let myRank: number | null = null;
    let totalPlayers = 0;
    if (rawInput.family === 'all' && score > 0 && correctCount > 0) {
      const now = Date.now();
      const baseRecord: Omit<ScoreRecord, 'boardKey'> = {
        playerId,
        nickname,
        dateKey,
        score,
        maxCombo,
        correctCount,
        tierLevel,
        updatedAt: now,
      };
      if (rawInput.mode === 'daily') {
        const dailyRes = this.upsertBoard('daily', dateKey, { ...baseRecord, boardKey: 'daily' });
        this.upsertBoard('all', dateKey, { ...baseRecord, boardKey: 'all' });
        myRank = dailyRes.currentRunRank;
        totalPlayers = dailyRes.totalPlayers;
      } else {
        const allRes = this.upsertBoard('all', dateKey, { ...baseRecord, boardKey: 'all' });
        myRank = allRes.currentRunRank;
        totalPlayers = allRes.totalPlayers;
      }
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

    let cached = this.boardSortedCache.get(bucketKey);
    if (!cached || cached.dirty) {
      cached = this.buildSortedCache(bucketKey, bucket);
    }

    const safePlayerId = String(playerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const myRank = safePlayerId ? (cached.rankByPlayerId.get(safePlayerId) ?? null) : null;

    return {
      ok: true,
      boardKey: normalizedBoard,
      dateKey: dKey,
      list: cached.topList,
      myRank,
      totalPlayers: cached.sorted.length,
      storageMode: 'memory',
    };
  }
}
