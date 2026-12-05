// AUTO-SYNCED FROM shared/color-challenge-core/game-model.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《30秒口红色感挑战》纯函数游戏状态机与卡面 3 步热身生成器
 * 对应原版：app.js 核心状态机（与任何 UI/DOM/Taro 彻底解耦）
 */
import {
  TIME_INIT,
  applyCorrectTime,
  applyWrongTime,
  computeQuestionScore,
  createQuestionScheduler,
  deltaE2000,
  estimatePercentile,
  formatDateBadge,
  getBeijingDateKey,
  getDailySeed,
  getMatrixDifficultyLabel,
  getMistakeSimilarityTag,
  hexToLab,
  randomSeed18,
  type QuestionScheduler,
} from './color-math';
import {
  FINISH_LABELS,
  LIPSTICK_SHADES,
  getFamilyMeta,
  getNextRankTier,
  getRankTier,
  getShadeById,
  getWarmupPreviewTier,
} from './shades.config';
import type {
  AnswerOutcome,
  GameMode,
  GameStateSnapshot,
  GameStats,
  LipstickShade,
  PkTarget,
  PlayerProfile,
  QuestionA,
  QuestionB,
  ResultReport,
  ShadeFamilyKey,
  WarmupStep,
} from './types';

export function createEmptyStats(): GameStats {
  return {
    totalCorrect: 0,
    totalWrong: 0,
    fastSnaps: 0,
    reactionSumSec: 0,
    aTotal: 0,
    aCorrect: 0,
    bTotal: 0,
    bCorrect: 0,
    minDe: null,
    mistakes: [],
    shadeEvents: [],
  };
}

export function createDefaultProfile(playerId = ''): PlayerProfile {
  return {
    v: 1,
    playerId: playerId || `dy_${Math.random().toString(36).slice(2, 10)}`,
    nickname: '神秘色感官',
    bestScore: 0,
    bestCombo: 0,
    bestTierName: '',
    totalGames: 0,
    soundEnabled: true,
    unlockedShades: [],
  };
}

export function mergeSavedProfile(base: PlayerProfile, saved: Partial<PlayerProfile> | null | undefined): PlayerProfile {
  if (!saved || typeof saved !== 'object') return { ...base, unlockedShades: [...base.unlockedShades] };
  const mergedBest = Math.max(base.bestScore, typeof saved.bestScore === 'number' ? saved.bestScore : 0);
  const unlockedSet = new Set<string>(base.unlockedShades);
  if (Array.isArray(saved.unlockedShades)) {
    for (const id of saved.unlockedShades) {
      if (LIPSTICK_SHADES.some((s) => s.id === id)) unlockedSet.add(id);
    }
  }
  return {
    v: 1,
    playerId: typeof saved.playerId === 'string' && saved.playerId ? saved.playerId : base.playerId,
    nickname: typeof saved.nickname === 'string' && saved.nickname.trim() ? saved.nickname.trim() : base.nickname,
    bestScore: mergedBest,
    bestCombo: Math.max(base.bestCombo, typeof saved.bestCombo === 'number' ? saved.bestCombo : 0),
    bestTierName: mergedBest > 0 ? saved.bestTierName || getRankTier(mergedBest).name : '',
    totalGames: Math.max(base.totalGames, typeof saved.totalGames === 'number' ? saved.totalGames : 0),
    soundEnabled: typeof saved.soundEnabled === 'boolean' ? saved.soundEnabled : base.soundEnabled,
    unlockedShades: Array.from(unlockedSet),
  };
}

export class ColorChallengeEngine {
  private state: GameStateSnapshot;
  private scheduler: QuestionScheduler | null = null;

  constructor() {
    this.state = {
      screen: 'HOME',
      mode: 'endless',
      family: 'all',
      runId: 0,
      seed: 1,
      pkTarget: null,
      qNum: 0,
      currentQ: null,
      score: 0,
      combo: 0,
      maxCombo: 0,
      timeLeft: TIME_INIT,
      gainBudgetUsed: 0,
      locked: false,
      stats: createEmptyStats(),
      lastReport: null,
    };
  }

  getSnapshot(): GameStateSnapshot {
    return {
      ...this.state,
      stats: {
        ...this.state.stats,
        mistakes: [...this.state.stats.mistakes],
        shadeEvents: [...this.state.stats.shadeEvents],
      },
    };
  }

  /** 启动一局新挑战（对应原版 startGame） */
  startRun(params: {
    mode: GameMode;
    seed?: number;
    pkTarget?: PkTarget | null;
    family?: ShadeFamilyKey;
  }): GameStateSnapshot {
    const mode = params.mode;
    const family: ShadeFamilyKey = mode === 'daily' ? 'all' : params.family || 'all';
    const hasValidSeed =
      typeof params.seed === 'number' &&
      Number.isInteger(params.seed) &&
      params.seed >= 1 &&
      params.seed <= 262143;
    const seed = hasValidSeed
      ? (params.seed as number)
      : mode === 'daily'
        ? getDailySeed()
        : randomSeed18();

    this.scheduler = createQuestionScheduler(seed, family);
    this.state = {
      screen: 'PLAYING',
      mode,
      family,
      runId: this.state.runId + 1,
      seed,
      pkTarget: params.pkTarget || null,
      qNum: 1,
      currentQ: this.scheduler.nextQuestion(1),
      score: 0,
      combo: 0,
      maxCombo: 0,
      timeLeft: TIME_INIT,
      gainBudgetUsed: 0,
      locked: false,
      stats: createEmptyStats(),
      lastReport: null,
    };
    return this.getSnapshot();
  }

  /** 提交答题（对应原版 handleAnswer，纯逻辑无副作用） */
  submitAnswer(
    pickedIdx: number,
    reactionSecRaw: number,
    unlockedShades: readonly string[],
  ): { snapshot: GameStateSnapshot; outcome: AnswerOutcome | null } {
    const q = this.state.currentQ;
    if (this.state.locked || this.state.screen !== 'PLAYING' || !q) {
      return { snapshot: this.getSnapshot(), outcome: null };
    }

    this.state.locked = true;
    const reactionSec = Number.isFinite(reactionSecRaw)
      ? Math.max(0.05, Math.min(60, reactionSecRaw))
      : 1.0;

    let isCorrect = false;
    let pickedShadeId: string | undefined;
    let pickedOptName = '';
    let pickedOptHex = '';

    if (q.type === 'A') {
      const opt = q.options[pickedIdx];
      if (!opt) {
        this.state.locked = false;
        return { snapshot: this.getSnapshot(), outcome: null };
      }
      isCorrect = opt.isCorrect;
      pickedShadeId = opt.id;
      pickedOptName = opt.name;
      pickedOptHex = opt.hex;
      this.state.stats.aTotal += 1;
    } else {
      const totalCells = q.gridSize * q.gridSize;
      if (!Number.isInteger(pickedIdx) || pickedIdx < 0 || pickedIdx >= totalCells) {
        this.state.locked = false;
        return { snapshot: this.getSnapshot(), outcome: null };
      }
      isCorrect = pickedIdx === q.oddIndex;
      this.state.stats.bTotal += 1;
    }

    if (isCorrect) {
      this.state.combo += 1;
      if (this.state.combo > this.state.maxCombo) this.state.maxCombo = this.state.combo;
      this.state.stats.totalCorrect += 1;
      this.state.stats.reactionSumSec += reactionSec;
      const isFastSnap = reactionSec <= 1.0;
      if (isFastSnap) this.state.stats.fastSnaps += 1;

      let newlyUnlockedShade: LipstickShade | null = null;
      if (q.type === 'A') {
        this.state.stats.aCorrect += 1;
        this.state.stats.shadeEvents.push({ shadeId: q.target.id, correct: true });
        if (!unlockedShades.includes(q.target.id)) {
          newlyUnlockedShade = q.target;
        }
      } else {
        this.state.stats.bCorrect += 1;
        this.state.stats.shadeEvents.push({ shadeId: q.shadeId, correct: true });
        if (this.state.stats.minDe === null || q.realDe < this.state.stats.minDe) {
          this.state.stats.minDe = q.realDe;
        }
      }

      const pts = computeQuestionScore(q.type, q.qNum, reactionSec, this.state.combo);
      this.state.score += pts;

      const tRes = applyCorrectTime(this.state.timeLeft, this.state.gainBudgetUsed, q.qNum, this.state.combo);
      this.state.timeLeft = tRes.timeLeft;
      this.state.gainBudgetUsed = tRes.gainBudgetUsed;

      const isFeverMilestone = this.state.combo % 10 === 0;
      return {
        snapshot: this.getSnapshot(),
        outcome: {
          isCorrect: true,
          pointsGained: pts,
          timeDeltaSec: tRes.actualGain,
          isFeverMilestone,
          isFastSnap,
          newlyUnlockedShade,
          nextDelayMs: 180,
          shouldFinish: false,
          feedbackText: `+${pts} 分${isFastSnap ? ' · 一眼锁定！' : ''}`,
        },
      };
    }

    // 答错分支：连击归零 + 扣时 + 进入 FEEDBACK_BRIEF（450ms 期间停表避免双罚）
    this.state.combo = 0;
    this.state.stats.totalWrong += 1;
    this.state.screen = 'FEEDBACK_BRIEF';

    const wRes = applyWrongTime(this.state.timeLeft, q.qNum);
    this.state.timeLeft = wRes.timeLeft;

    if (q.type === 'A') {
      this.state.stats.shadeEvents.push({
        shadeId: q.target.id,
        correct: false,
        confusedShadeId: pickedShadeId,
      });
    } else {
      this.state.stats.shadeEvents.push({ shadeId: q.shadeId, correct: false });
    }

    if (this.state.stats.mistakes.length < 3) {
      if (q.type === 'A') {
        const realDeA = deltaE2000(hexToLab(q.target.hex), hexToLab(pickedOptHex));
        this.state.stats.mistakes.push({
          label: `误选 ${pickedOptName} → 正解 ${q.target.name}`,
          tagText: getMistakeSimilarityTag(realDeA),
          hexA: pickedOptHex,
          hexB: q.target.hex,
          shadeId: q.target.id,
          pickedShadeId,
        });
      } else {
        this.state.stats.mistakes.push({
          label: `「${q.shadeName}」${q.gridSize}×${q.gridSize} 姐妹色盘`,
          tagText: getMistakeSimilarityTag(q.realDe),
          hexA: q.baseHex,
          hexB: q.oddHex,
          shadeId: q.shadeId,
        });
      }
    }

    const feedbackText =
      q.type === 'A'
        ? `正确答案：${q.target.name}`
        : '真正不一样的那支已用金框标出';

    return {
      snapshot: this.getSnapshot(),
      outcome: {
        isCorrect: false,
        pointsGained: 0,
        timeDeltaSec: -wRes.penalty,
        isFeverMilestone: false,
        isFastSnap: false,
        newlyUnlockedShade: null,
        nextDelayMs: 450,
        shouldFinish: this.state.timeLeft <= 0,
        feedbackText,
      },
    };
  }

  /** 切入下一题（仅在 PLAYING / FEEDBACK_BRIEF 态允许推进） */
  advanceQuestion(): { snapshot: GameStateSnapshot; finished: boolean } {
    if (
      (this.state.screen !== 'PLAYING' && this.state.screen !== 'FEEDBACK_BRIEF') ||
      this.state.timeLeft <= 0 ||
      !this.scheduler
    ) {
      return { snapshot: this.getSnapshot(), finished: this.state.screen !== 'HOME' };
    }
    this.state.qNum += 1;
    this.state.currentQ = this.scheduler.nextQuestion(this.state.qNum);
    this.state.locked = false;
    this.state.screen = 'PLAYING';
    return { snapshot: this.getSnapshot(), finished: false };
  }

  /** 帧更新扣时（单帧 dt 硬限幅 <= 0.1s；NaN/非有限数直接忽略；FEEDBACK_BRIEF 与 locked 过渡期不扣表） */
  tick(dtSec: number): { snapshot: GameStateSnapshot; finished: boolean } {
    if (this.state.screen !== 'PLAYING' || this.state.locked || !Number.isFinite(dtSec) || dtSec <= 0) {
      return { snapshot: this.getSnapshot(), finished: false };
    }
    const clampedDt = Math.min(0.1, dtSec);
    this.state.timeLeft = Math.max(0, this.state.timeLeft - clampedDt);
    const finished = this.state.timeLeft <= 0;
    return { snapshot: this.getSnapshot(), finished };
  }

  /** 结算本局并更新档案（幂等守卫：已在 RESULT 态重复调用直接返回既有战报，不重复累加 totalGames） */
  finishRun(profile: PlayerProfile, dateKey?: string): {
    snapshot: GameStateSnapshot;
    report: ResultReport;
    nextProfile: PlayerProfile;
  } {
    if (this.state.screen === 'RESULT' && this.state.lastReport) {
      return {
        snapshot: this.getSnapshot(),
        report: this.state.lastReport,
        nextProfile: profile,
      };
    }
    this.state.locked = true;
    this.state.screen = 'RESULT';

    const tier = getRankTier(this.state.score);
    const pct = estimatePercentile(this.state.score);
    const isNewBest = this.state.family === 'all' && this.state.score > profile.bestScore && this.state.score > 0;

    const nextProfile: PlayerProfile = {
      ...profile,
      unlockedShades: [...profile.unlockedShades],
      totalGames: profile.totalGames + 1,
      bestScore: isNewBest ? this.state.score : profile.bestScore,
      bestTierName: isNewBest ? tier.name : profile.bestTierName,
      bestCombo: Math.max(profile.bestCombo, this.state.maxCombo),
    };

    const nextTier = getNextRankTier(this.state.score);
    const nextTierText = nextTier
      ? `距下一档「${nextTier.name}」仅差 ${nextTier.minScore - this.state.score} 分`
      : '已登顶最高段位 · 传说级四色视者';

    const dKey = dateKey || getBeijingDateKey();
    const kicker =
      this.state.mode === 'daily'
        ? `DAILY REPORT · ${formatDateBadge(dKey)}`
        : this.state.mode === 'pk'
          ? 'VS 同题 PK 战报'
          : 'COLOR ACUITY REPORT';

    const subline =
      this.state.family !== 'all'
        ? '色系专场练习 · 不计入全色系榜'
        : `色感表现超越约 ${pct.toFixed(1)}% 挑战者`;

    const st = this.state.stats;
    const accA = st.aTotal > 0 ? Math.round((st.aCorrect / st.aTotal) * 100) : null;
    const accB = st.bTotal > 0 ? Math.round((st.bCorrect / st.bTotal) * 100) : null;
    const snapPct = st.totalCorrect > 0 ? Math.round((st.fastSnaps / st.totalCorrect) * 100) : 0;
    const avgReact = st.totalCorrect > 0 ? (st.reactionSumSec / st.totalCorrect).toFixed(2) : '0.00';

    const bTierPrefix = st.minDe !== null && st.minDe < 8 ? '已破地狱微差 · ' : '';
    const modeLabel =
      this.state.mode === 'daily'
        ? '今日同题赛'
        : this.state.mode === 'pk'
          ? '同题PK'
          : this.state.family === 'all'
            ? '无尽试炼'
            : `${getFamilyMeta(this.state.family).shortLabel}专场`;

    const report: ResultReport = {
      score: this.state.score,
      correctCount: st.totalCorrect,
      maxCombo: this.state.maxCombo,
      avgReact,
      tierLevel: tier.level,
      tierName: tier.name,
      tierEn: tier.en,
      tierHex: tier.hex,
      kicker,
      subline,
      percentile: pct,
      nextTierText,
      summary: `最高连击 ${this.state.maxCombo}x · 平均反应 ${avgReact}s · 答对 ${st.totalCorrect} 题`,
      quote: tier.quote,
      mistakes: st.mistakes.slice(0, 3),
      seed: this.state.seed,
      mode: this.state.mode,
      family: this.state.family,
      modeLabel,
      isNewBest,
      pkTarget: this.state.pkTarget,
      meters: [
        {
          label: '口红试色鉴色准确度',
          valText: accA !== null ? `${accA}%（${st.aCorrect}/${st.aTotal}）` : '未出题',
          pct: accA !== null ? accA : 0,
        },
        {
          label: '姐妹色微差辨析',
          valText: accB !== null ? `${bTierPrefix}${accB}%（${st.bCorrect}/${st.bTotal}）` : '未出题',
          pct: accB !== null ? accB : 0,
        },
        {
          label: '一眼锁定秒答率（≤1s）',
          valText: st.totalCorrect > 0 ? `${snapPct}%（${st.fastSnaps}/${st.totalCorrect}）` : '--',
          pct: snapPct,
        },
      ],
    };

    this.state.lastReport = report;
    return { snapshot: this.getSnapshot(), report, nextProfile };
  }

  /** 返回首页 */
  returnHome(): GameStateSnapshot {
    this.state.screen = 'HOME';
    this.state.locked = false;
    return this.getSnapshot();
  }
}

// =========================================================
// 抖音信息流卡面 3 步极速试炼数据包生成器（服务端 ALL /api/dy_card/data 使用）
// 遵循门禁：核心操作 <= 3 步（第1步经典色4选1 -> 第2步姐妹色4选1 -> 第3步 3×3 微差找不同）
// =========================================================
export interface ShadeFailStatInput {
  shadeId: string;
  failRatePct: number;
  confusedName?: string;
}

export function buildDailyCardWarmupPack(
  dateKey?: string,
  failStatsMap?: Record<string, ShadeFailStatInput>,
): {
  dateKey: string;
  dateBadge: string;
  dailySeed: number;
  steps: WarmupStep[];
  previewTiers: ReturnType<typeof getWarmupPreviewTier>[];
} {
  const dKey = dateKey || getBeijingDateKey();
  const dailySeed = getDailySeed(dKey);
  const scheduler = createQuestionScheduler(dailySeed, 'all');

  // 抽出每日同题的前 3 个典型挑战：Q1(题型A 经典入门)、Q3(题型A 热门色)、Q4(题型B 3×3 姐妹色矩阵)
  const q1 = scheduler.nextQuestion(1) as QuestionA;
  scheduler.nextQuestion(2);
  const q3 = scheduler.nextQuestion(3) as QuestionA;
  const q4 = scheduler.nextQuestion(4) as QuestionB;

  const resolveFailInfo = (shadeId: string, fallbackPct: number, fallbackConfused: string) => {
    const stat = failStatsMap?.[shadeId];
    const pct = stat && stat.failRatePct >= 5 && stat.failRatePct <= 95 ? Math.round(stat.failRatePct) : fallbackPct;
    const confused = stat?.confusedName || fallbackConfused;
    return {
      failRatePct: pct,
      failHint: `全网 ${pct}% 的人容易把这支认成「${confused}」`,
    };
  };

  const q1Distractor = q1.options.find((o) => !o.isCorrect)?.name || '赤茶橘棕';
  const q3Distractor = q3.options.find((o) => !o.isCorrect)?.name || '烟熏豆沙';
  const f1 = resolveFailInfo(q1.target.id, 62, q1Distractor);
  const f2 = resolveFailInfo(q3.target.id, 74, q3Distractor);
  const f3 = resolveFailInfo(q4.shadeId, 68, `${q4.shadeName}姐妹色`);

  const steps: WarmupStep[] = [
    {
      stepIndex: 0,
      type: 'A',
      prompt: '猜猜这支高人气试色是哪支？',
      shade: q1.target,
      finishLabel: FINISH_LABELS[q1.target.finish],
      failRatePct: f1.failRatePct,
      failHint: f1.failHint,
      options: q1.options.map((o) => ({
        id: o.id,
        name: o.name,
        hex: o.hex,
        isCorrect: o.isCorrect,
      })),
    },
    {
      stepIndex: 1,
      type: 'A',
      prompt: '姐妹色进阶，别被质地骗了！',
      shade: q3.target,
      finishLabel: FINISH_LABELS[q3.target.finish],
      failRatePct: f2.failRatePct,
      failHint: f2.failHint,
      options: q3.options.map((o) => ({
        id: o.id,
        name: o.name,
        hex: o.hex,
        isCorrect: o.isCorrect,
      })),
    },
    {
      stepIndex: 2,
      type: 'B',
      prompt: `找出「${q4.shadeName}」中唯一不同的一支`,
      shadeId: q4.shadeId,
      shadeName: q4.shadeName,
      gridSize: q4.gridSize,
      baseHex: q4.baseHex,
      oddHex: q4.oddHex,
      oddIndex: q4.oddIndex,
      difficultyLabel: getMatrixDifficultyLabel(q4.realDe),
      failRatePct: f3.failRatePct,
      failHint: `全网 ${f3.failRatePct}% 的人在这盘姐妹色微差翻车`,
    },
  ];

  return {
    dateKey: dKey,
    dateBadge: formatDateBadge(dKey),
    dailySeed,
    steps,
    previewTiers: [0, 1, 2, 3].map((c) => getWarmupPreviewTier(c)),
  };
}

export function getShadeNameOrFallback(id: string): string {
  return getShadeById(id)?.name || '姐妹色';
}
