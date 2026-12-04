/**
 * 《30秒口红色感挑战》服务端核心业务与排行榜/PK战书/全网翻车率存储服务
 * - 复用同源纯 TS 引擎 buildDailyCardWarmupPack 生成卡面全态 CardData
 * - 维护全服日榜/总榜、真人异步 PK 战书与 60 支口红翻车率统计
 * - 内存态保证 0 依赖秒级可用；若后续在沙箱确认开通 MySQL/云数据库，可无缝切换底层 repository
 */
import { Injectable } from '@nestjs/common';
import {
  buildDailyCardWarmupPack,
  decodePkCode,
  getBeijingDateKey,
  getShadeNameOrFallback,
  type GameMode,
  type MistakeItem,
  type ShadeFailStatInput,
  type ShadeFamilyKey,
} from './core';
import type { CardData, WarmupCardStep } from '../card-data/card-data.types';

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

export interface PkChallengeRecord {
  pkCode: string;
  seed: number;
  creatorId: string;
  creatorNickname: string;
  creatorScore: number;
  creatorTierName: string;
  creatorMistakes: MistakeItem[];
  playCount: number;
  beatCount: number;
  createdAt: number;
}

interface ShadeStatAccumulator {
  totalAttempts: number;
  wrongCount: number;
  confusedMap: Map<string, number>;
}

export interface SubmitRunInput {
  playerId: string;
  nickname?: string;
  mode: GameMode;
  family: ShadeFamilyKey;
  dateKey?: string;
  seed: number;
  score: number;
  maxCombo: number;
  correctCount: number;
  tierLevel: number;
  tierName: string;
  pkCode?: string;
  targetPkCode?: string;
  mistakes?: MistakeItem[];
  shadeEvents?: Array<{ shadeId: string; correct: boolean; confusedShadeId?: string }>;
}

@Injectable()
export class ColorChallengeService {
  // 按 "boardKey::dateKey" 存储各玩家最高分记录
  private readonly boards = new Map<string, Map<string, ScoreRecord>>();
  // 按 6 位 pkCode 存储真人异步 PK 战书
  private readonly pkStore = new Map<string, PkChallengeRecord>();
  // 60 支口红全网作答与翻车率统计
  private readonly shadeStats = new Map<string, ShadeStatAccumulator>();

  constructor() {
    this.seedInitialStats();
  }

  /** 预置热门色号初始参考基线（防止零数据冷启动），真实对局上报后实时累加演化 */
  private seedInitialStats(): void {
    const baselines: Array<[string, number, number, string]> = [
      ['101', 120, 74, '103'], // 烂番茄红 vs 赤茶橘棕
      ['103', 110, 82, '104'], // 赤茶橘棕 vs 焦糖枫叶
      ['301', 140, 102, '302'], // 干枯玫瑰 vs 烟熏豆沙
      ['401', 96, 65, '402'], // 乌龙奶茶 vs 烤奶肉桂
      ['501', 88, 59, '502'], // 冰透浆果 vs 甜酷梅子
      ['201', 104, 58, '202'], // 蓝调正红 vs 复古丝绒红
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

  private getFailStatsMap(): Record<string, ShadeFailStatInput> {
    const out: Record<string, ShadeFailStatInput> = {};
    for (const [shadeId, acc] of this.shadeStats.entries()) {
      if (acc.totalAttempts <= 0) continue;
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

  /** 提交完整 30s 局战绩（写读分离：更新日榜/总榜、创建或更新 PK 战书、累计口红翻车率） */
  submitRun(input: SubmitRunInput): {
    ok: boolean;
    myRank: number | null;
    totalPlayers: number;
    topFailShades: ReturnType<ColorChallengeService['getTopFailShades']>;
  } {
    const dateKey = input.dateKey || getBeijingDateKey();
    const playerId = String(input.playerId || 'anon').slice(0, 64);
    const nickname = String(input.nickname || '神秘色感官').trim().slice(0, 20) || '神秘色感官';
    const score = Math.max(0, Math.min(999999, Math.round(Number(input.score) || 0)));

    // 1. 更新全网口红翻车率统计
    if (Array.isArray(input.shadeEvents)) {
      for (const ev of input.shadeEvents.slice(0, 80)) {
        if (!ev?.shadeId) continue;
        let acc = this.shadeStats.get(ev.shadeId);
        if (!acc) {
          acc = { totalAttempts: 0, wrongCount: 0, confusedMap: new Map() };
          this.shadeStats.set(ev.shadeId, acc);
        }
        acc.totalAttempts += 1;
        if (!ev.correct) {
          acc.wrongCount += 1;
          if (ev.confusedShadeId) {
            acc.confusedMap.set(ev.confusedShadeId, (acc.confusedMap.get(ev.confusedShadeId) || 0) + 1);
          }
        }
      }
    }

    // 2. 更新全服排行榜（仅全色系计入日榜/总榜）
    let myRank: number | null = null;
    let totalPlayers = 0;
    if (input.family === 'all' && score > 0) {
      const boardKey = input.mode === 'daily' ? 'daily' : 'all';
      const bucketKey = boardKey === 'daily' ? `${boardKey}::${dateKey}` : `${boardKey}::global`;
      let bucket = this.boards.get(bucketKey);
      if (!bucket) {
        bucket = new Map();
        this.boards.set(bucketKey, bucket);
      }
      const prev = bucket.get(playerId);
      if (!prev || score > prev.score) {
        bucket.set(playerId, {
          playerId,
          nickname,
          boardKey,
          dateKey,
          score,
          maxCombo: Math.max(0, Math.round(Number(input.maxCombo) || 0)),
          correctCount: Math.max(0, Math.round(Number(input.correctCount) || 0)),
          tierLevel: Math.max(1, Math.min(9, Math.round(Number(input.tierLevel) || 1))),
          updatedAt: Date.now(),
        });
      }

      const sorted = Array.from(bucket.values()).sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt);
      totalPlayers = sorted.length;
      const idx = sorted.findIndex((r) => r.playerId === playerId);
      myRank = idx >= 0 ? idx + 1 : null;
    }

    // 3. 保存本局生成的 6 位 PK 战书（供好友分享后拉取发起人真实战绩与错题）
    if (input.family === 'all' && input.pkCode && decodePkCode(input.pkCode)) {
      const code = input.pkCode.toUpperCase();
      if (!this.pkStore.has(code)) {
        // 控制内存上限 2000 条，淘汰最早记录
        if (this.pkStore.size >= 2000) {
          const oldestKey = this.pkStore.keys().next().value;
          if (oldestKey) this.pkStore.delete(oldestKey);
        }
        this.pkStore.set(code, {
          pkCode: code,
          seed: input.seed,
          creatorId: playerId,
          creatorNickname: nickname,
          creatorScore: score,
          creatorTierName: input.tierName || '口红试色进阶生',
          creatorMistakes: Array.isArray(input.mistakes) ? input.mistakes.slice(0, 3) : [],
          playCount: 0,
          beatCount: 0,
          createdAt: Date.now(),
        });
      }
    }

    // 4. 若本局为应战 PK，累计对方战书挑战次数与胜负
    if (input.targetPkCode) {
      const target = this.pkStore.get(input.targetPkCode.toUpperCase());
      if (target) {
        target.playCount += 1;
        if (score > target.creatorScore) target.beatCount += 1;
      }
    }

    return {
      ok: true,
      myRank,
      totalPlayers,
      topFailShades: this.getTopFailShades(3),
    };
  }

  getLeaderboard(boardKey: string, dateKey: string, playerId: string) {
    const normalizedBoard = boardKey === 'daily' ? 'daily' : 'all';
    const dKey = dateKey || getBeijingDateKey();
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
    const myIdx = playerId ? sorted.findIndex((r) => r.playerId === playerId) : -1;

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

  getPkChallenge(rawCode: string) {
    const decoded = decodePkCode(rawCode);
    if (!decoded) {
      return { ok: false, message: '无效挑战码' };
    }
    const stored = this.pkStore.get(decoded.code);
    if (stored) {
      return {
        ok: true,
        pkCode: stored.pkCode,
        seed: stored.seed,
        creatorNickname: stored.creatorNickname,
        creatorScore: stored.creatorScore,
        creatorTierName: stored.creatorTierName,
        creatorMistakes: stored.creatorMistakes,
        playCount: stored.playCount,
        beatCount: stored.beatCount,
      };
    }
    // 兜底：即使服务端未存该码（例如离线生成），仍凭确定性算法返回合法种子与目标分
    return {
      ok: true,
      pkCode: decoded.code,
      seed: decoded.seed,
      creatorNickname: '神秘挑战者',
      creatorScore: decoded.challengerScore,
      creatorTierName: '色感挑战者',
      creatorMistakes: [],
      playCount: 0,
      beatCount: 0,
    };
  }
}
