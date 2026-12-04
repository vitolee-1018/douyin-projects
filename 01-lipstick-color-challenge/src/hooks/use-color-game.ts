/**
 * 《30秒口红色感挑战》落地页业务控制层（Step 5）
 * 职责：
 * - 持有 ColorChallengeEngine 实例，通过 useFrameScheduler 驱动 30s 实时倒计时
 * - 完整对接 Taro 生命周期（useLoad / useDidShow / useDidHide / useUnload）
 * - 统一管理定时器、防重入锁、音频轮询池、屏幕常亮与串行存档，销毁时零残留
 * - 异步对接服务端日榜、真人 PK 战书、全网口红翻车率与 AI 时尚主编毒评（异常静默降级）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDidHide, useDidShow, useLoad, useUnload } from '@tarojs/taro';
import {
  ColorChallengeEngine,
  LIPSTICK_SHADES,
  createDefaultProfile,
  decodePkCode,
  getBeijingDateKey,
  getDailySeed,
  mergeSavedProfile,
  randomSeed18,
  type GameMode,
  type GameStateSnapshot,
  type LipstickShade,
  type PkTarget,
  type PlayerProfile,
  type ShadeFamilyKey,
  type WarmupHandoffPayload,
} from '@/core';
import { useFrameScheduler } from '@/lib/canvas-game';
import {
  MiniappAudioPlayer,
  copyToClipboard,
  enableShareMenuSafe,
  readStorageJson,
  setKeepScreenOnSafe,
  showToastSafe,
  vibrateShortSafe,
  writeStorageJson,
  type SfxKey,
} from '@/lib/dy-microapp-bridge';
import {
  fetchAiEditorReview,
  fetchLeaderboardFromServer,
  fetchPkChallengeFromServer,
  submitRunToServer,
  type LeaderboardResponse,
  type ShadeFailStatItem,
} from '@/services/color-challenge-api';

const PROFILE_STORAGE_KEY = 'dy_cc_profile_v1';
const WARMUP_HANDOFF_KEY = 'cc_warmup_handoff';

export interface FeedbackBannerState {
  text: string;
  isOk: boolean;
}

export interface TimeDeltaState {
  text: string;
  isGain: boolean;
  seq: number;
}

export interface AnswerHighlightState {
  pickedIdx: number;
  correctIdx: number;
  isCorrect: boolean;
}

export function useColorGame(audioSources: Partial<Record<SfxKey, string>>) {
  const engineRef = useRef<ColorChallengeEngine>(new ColorChallengeEngine());
  const audioRef = useRef<MiniappAudioPlayer | null>(null);
  const lastTickMsRef = useRef<number>(0);
  const qStartMsRef = useRef<number>(0);
  const isHiddenRef = useRef<boolean>(false);
  const activeRunIdRef = useRef<number>(0);
  const lastCountdownSecRef = useRef<number>(0);

  const nextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileRef = useRef<PlayerProfile>(createDefaultProfile());

  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler();

  const [snapshot, setSnapshot] = useState<GameStateSnapshot>(() => engineRef.current.getSnapshot());
  const [profile, setProfile] = useState<PlayerProfile>(() => profileRef.current);
  const [selectedFamily, setSelectedFamily] = useState<ShadeFamilyKey>('all');
  const [pendingPk, setPendingPk] = useState<PkTarget | null>(null);
  const [warmupBanner, setWarmupBanner] = useState<WarmupHandoffPayload | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<FeedbackBannerState | null>(null);
  const [timeDelta, setTimeDelta] = useState<TimeDeltaState | null>(null);
  const [answerHighlight, setAnswerHighlight] = useState<AnswerHighlightState | null>(null);
  const [newlyUnlocked, setNewlyUnlocked] = useState<LipstickShade | null>(null);
  const [countdownBig, setCountdownBig] = useState<number>(0);
  const [flashKind, setFlashKind] = useState<'none' | 'ok' | 'err'>('none');

  // 路线 1 服务端增强态（全服榜 / 翻车榜 / AI 时尚主编毒评）
  const [serverRankInfo, setServerRankInfo] = useState<{ myRank: number | null; totalPlayers: number } | null>(null);
  const [topFailShades, setTopFailShades] = useState<ShadeFailStatItem[]>([]);
  const [aiReviewText, setAiReviewText] = useState<string>('');
  const [aiReviewLoading, setAiReviewLoading] = useState<boolean>(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new MiniappAudioPlayer(audioSources);
      audioRef.current.setEnabled(profileRef.current.soundEnabled);
    }
    return audioRef.current;
  }, [audioSources]);

  const clearAllTimers = useCallback(() => {
    cancelScheduledFrame();
    if (nextTimerRef.current) {
      clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
    }
    if (deltaTimerRef.current) {
      clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = null;
    }
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    audioRef.current?.stopAll();
    setKeepScreenOnSafe(false);
    setCountdownBig(0);
  }, [cancelScheduledFrame]);

  const persistProfile = useCallback((next: PlayerProfile) => {
    profileRef.current = next;
    setProfile(next);
    writeStorageJson(PROFILE_STORAGE_KEY, next);
  }, []);

  const finalizeRun = useCallback(() => {
    clearAllTimers();
    const dateKey = getBeijingDateKey();
    const { snapshot: finSnap, report, nextProfile } = engineRef.current.finishRun(profileRef.current, dateKey);
    const runId = finSnap.runId;
    activeRunIdRef.current = runId;

    persistProfile(nextProfile);
    setSnapshot(finSnap);
    setFeedbackBanner(null);
    setAnswerHighlight(null);
    setFlashKind('none');
    setServerRankInfo(null);
    setAiReviewText('');
    setAiReviewLoading(true);

    ensureAudio().play('finish');
    vibrateShortSafe(report.isNewBest || report.maxCombo >= 10 ? 'medium' : 'heavy');

    // 异步上报服务端：记录全服日榜、真人 PK 战书与全网口红翻车率（失败静默兜底）
    void submitRunToServer({
      playerId: nextProfile.playerId,
      nickname: nextProfile.nickname,
      mode: report.mode,
      family: report.family,
      dateKey,
      seed: report.seed,
      score: report.score,
      maxCombo: report.maxCombo,
      correctCount: report.correctCount,
      tierLevel: report.tierLevel,
      tierName: report.tierName,
      pkCode: report.pkCode,
      targetPkCode: report.pkTarget?.code,
      mistakes: report.mistakes,
      shadeEvents: finSnap.stats.shadeEvents,
    }).then((res) => {
      if (activeRunIdRef.current !== runId) return;
      if (res) {
        setServerRankInfo({ myRank: res.myRank, totalPlayers: res.totalPlayers });
        if (Array.isArray(res.topFailShades)) {
          setTopFailShades(res.topFailShades);
        }
      }
    });

    // 异步请求抖音内置 AI 时尚主编毒舌诊断（失败平滑回退静态金句）
    void fetchAiEditorReview({
      score: report.score,
      tierName: report.tierName,
      correctCount: report.correctCount,
      maxCombo: report.maxCombo,
      avgReact: report.avgReact,
      modeLabel: report.modeLabel,
      mistakes: report.mistakes,
    }).then((review) => {
      if (activeRunIdRef.current !== runId) return;
      setAiReviewLoading(false);
      if (review) {
        setAiReviewText(review);
      }
    });
  }, [clearAllTimers, ensureAudio, persistProfile]);

  // 实时倒计时帧循环（遵循 useFrameScheduler 与 dt <= 0.1s 限幅）
  const runTickLoop = useCallback(
    (nowMs: number) => {
      const current = engineRef.current.getSnapshot();
      if (current.screen !== 'PLAYING' && current.screen !== 'FEEDBACK_BRIEF') {
        return;
      }

      if (current.screen === 'PLAYING' && !isHiddenRef.current) {
        const dtSec = Math.max(0, (nowMs - lastTickMsRef.current) / 1000);
        const { snapshot: nextSnap, finished } = engineRef.current.tick(dtSec);
        setSnapshot(nextSnap);

        const sec = Math.ceil(nextSnap.timeLeft);
        if (sec >= 1 && sec <= 3) {
          setCountdownBig(sec);
          if (sec !== lastCountdownSecRef.current) {
            vibrateShortSafe('light');
          }
        } else if (lastCountdownSecRef.current !== 0) {
          setCountdownBig(0);
        }
        lastCountdownSecRef.current = sec >= 1 && sec <= 3 ? sec : 0;

        if (finished) {
          finalizeRun();
          return;
        }
      }

      lastTickMsRef.current = nowMs;
      scheduleNextFrame(runTickLoop);
    },
    [finalizeRun, scheduleNextFrame],
  );

  const startGame = useCallback(
    (mode: GameMode, options?: { seed?: number; pkTarget?: PkTarget | null; family?: ShadeFamilyKey }) => {
      clearAllTimers();
      const targetFamily = mode === 'endless' ? options?.family || selectedFamily : 'all';
      const nextSnap = engineRef.current.startRun({
        mode,
        seed: options?.seed ?? (mode === 'daily' ? getDailySeed() : randomSeed18()),
        pkTarget: options?.pkTarget ?? null,
        family: targetFamily,
      });

      activeRunIdRef.current = nextSnap.runId;
      lastCountdownSecRef.current = 0;
      qStartMsRef.current = Date.now();
      lastTickMsRef.current = Date.now();

      setSnapshot(nextSnap);
      setFeedbackBanner(null);
      setAnswerHighlight(null);
      setFlashKind('none');
      setTimeDelta(null);
      setNewlyUnlocked(null);

      ensureAudio().play('tap');
      vibrateShortSafe('light');
      setKeepScreenOnSafe(true);
      scheduleNextFrame(runTickLoop);
    },
    [clearAllTimers, ensureAudio, runTickLoop, scheduleNextFrame, selectedFamily],
  );

  const handleSelectAnswer = useCallback(
    (pickedIdx: number) => {
      const before = engineRef.current.getSnapshot();
      const q = before.currentQ;
      if (!q || before.locked || before.screen !== 'PLAYING') return;

      const reactionSec = Math.max(0.05, (Date.now() - qStartMsRef.current) / 1000);
      const { snapshot: nextSnap, outcome } = engineRef.current.submitAnswer(
        pickedIdx,
        reactionSec,
        profileRef.current.unlockedShades,
      );
      if (!outcome) return;

      setSnapshot(nextSnap);
      setFeedbackBanner({ text: outcome.feedbackText, isOk: outcome.isCorrect });
      setFlashKind(outcome.isCorrect ? 'ok' : 'err');

      const correctIdx = q.type === 'A' ? q.options.findIndex((o) => o.isCorrect) : q.oddIndex;
      setAnswerHighlight({ pickedIdx, correctIdx, isCorrect: outcome.isCorrect });

      if (Math.abs(outcome.timeDeltaSec) > 0.01) {
        const sign = outcome.timeDeltaSec > 0 ? '+' : '';
        const prefix = outcome.isFeverMilestone ? 'FEVER ' : '';
        setTimeDelta({
          text: `${prefix}${sign}${outcome.timeDeltaSec.toFixed(1)}s`,
          isGain: outcome.timeDeltaSec > 0,
          seq: Date.now(),
        });
        if (deltaTimerRef.current) clearTimeout(deltaTimerRef.current);
        deltaTimerRef.current = setTimeout(() => {
          setTimeDelta(null);
        }, 650);
      }

      const audio = ensureAudio();
      if (outcome.isCorrect) {
        audio.play(outcome.isFeverMilestone ? 'fever' : 'correct');
        vibrateShortSafe(outcome.isFeverMilestone || outcome.isFastSnap ? 'medium' : 'light');

        if (outcome.newlyUnlockedShade) {
          const updatedProfile: PlayerProfile = {
            ...profileRef.current,
            unlockedShades: [...profileRef.current.unlockedShades, outcome.newlyUnlockedShade.id],
          };
          persistProfile(updatedProfile);
          setNewlyUnlocked(outcome.newlyUnlockedShade);
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => {
            setNewlyUnlocked(null);
          }, 1100);
        }
      } else {
        audio.play('wrong');
        vibrateShortSafe('heavy');
      }

      const expectedRunId = nextSnap.runId;
      if (nextTimerRef.current) clearTimeout(nextTimerRef.current);
      nextTimerRef.current = setTimeout(() => {
        if (activeRunIdRef.current !== expectedRunId) return;
        if (outcome.shouldFinish) {
          finalizeRun();
          return;
        }
        const { snapshot: advSnap, finished } = engineRef.current.advanceQuestion();
        if (finished) {
          finalizeRun();
          return;
        }
        qStartMsRef.current = Date.now();
        lastTickMsRef.current = Date.now();
        setAnswerHighlight(null);
        setFeedbackBanner(null);
        setFlashKind('none');
        setSnapshot(advSnap);
      }, outcome.nextDelayMs);
    },
    [ensureAudio, finalizeRun, persistProfile],
  );

  const quitToHome = useCallback(() => {
    clearAllTimers();
    const homeSnap = engineRef.current.returnHome();
    setSnapshot(homeSnap);
    setFeedbackBanner(null);
    setAnswerHighlight(null);
    setFlashKind('none');
  }, [clearAllTimers]);

  const toggleSound = useCallback(() => {
    const nextEnabled = !profileRef.current.soundEnabled;
    const nextProfile: PlayerProfile = { ...profileRef.current, soundEnabled: nextEnabled };
    persistProfile(nextProfile);
    ensureAudio().setEnabled(nextEnabled);
    if (nextEnabled) ensureAudio().play('tap');
  }, [ensureAudio, persistProfile]);

  const acceptPkCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; error?: string }> => {
      const decoded = decodePkCode(rawCode);
      if (!decoded) {
        return { ok: false, error: '挑战码无效或输入有误，请核对 6 位字母数字' };
      }
      // 先尝试从服务端拉取真人战书详情（昵称/错题），失败则无感退回离线 6 位码解码数据
      const remote = await fetchPkChallengeFromServer(decoded.code);
      const target: PkTarget = {
        code: decoded.code,
        score: remote ? remote.creatorScore : decoded.challengerScore,
        challengerNickname: remote?.creatorNickname,
        challengerTierName: remote?.creatorTierName,
        challengerMistakes: remote?.creatorMistakes,
      };
      setPendingPk(target);
      startGame('pk', { seed: decoded.seed, pkTarget: target });
      return { ok: true };
    },
    [startGame],
  );

  const copyPkCodeText = useCallback(async (pkCode: string, score: number, tierName: string) => {
    const text = `我在《30秒口红色感挑战》拿下 ${score} 分（${tierName}）！同题挑战码：${pkCode}，敢不敢来测同一套口红色号？`;
    const ok = await copyToClipboard(text);
    showToastSafe(ok ? '挑战码已复制，发给好友直接 PK！' : '复制失败，请手动记录挑战码', ok ? 'success' : 'none');
  }, []);

  const loadLeaderboard = useCallback(async (boardKey: string) => {
    setLeaderboardLoading(true);
    const data = await fetchLeaderboardFromServer(boardKey, getBeijingDateKey(), profileRef.current.playerId);
    setLeaderboardLoading(false);
    setLeaderboard(data);
  }, []);

  // 启动加载：读本地 Profile、解析卡面 query / storage 热身交接与好友分享 PK 参数
  useLoad((query?: Record<string, string>) => {
    enableShareMenuSafe();
    const saved = readStorageJson<Partial<PlayerProfile>>(PROFILE_STORAGE_KEY);
    if (saved) {
      const merged = mergeSavedProfile(profileRef.current, saved);
      profileRef.current = merged;
      setProfile(merged);
      audioRef.current?.setEnabled(merged.soundEnabled);
    }

    // 1. 检查好友转发带入的同题 PK 参数（?pkCode=XXXXXX）
    if (query?.pkCode) {
      const decoded = decodePkCode(decodeURIComponent(query.pkCode));
      if (decoded) {
        const baseTarget: PkTarget = { code: decoded.code, score: decoded.challengerScore };
        setPendingPk(baseTarget);
        void fetchPkChallengeFromServer(decoded.code).then((remote) => {
          if (remote) {
            setPendingPk({
              code: decoded.code,
              score: remote.creatorScore,
              challengerNickname: remote.creatorNickname,
              challengerTierName: remote.creatorTierName,
              challengerMistakes: remote.creatorMistakes,
            });
          }
        });
      }
    }

    // 2. 承接信息流卡面 3 步热身状态（query 优先，storage 兜底，保证点卡内按钮或宿主按钮都连续）
    if (query?.from === 'card' && query.warmupCorrect !== undefined) {
      const correctCount = Number(query.warmupCorrect) || 0;
      const previewTitle = query.previewTitle ? decodeURIComponent(query.previewTitle) : '热身完成';
      const fam = (query.family as ShadeFamilyKey) || 'all';
      if (['all', 'tomato', 'crimson', 'rose', 'milktea', 'berry', 'coral'].includes(fam)) {
        setSelectedFamily(fam);
      }
      setWarmupBanner({
        dateKey: getBeijingDateKey(),
        correctCount,
        totalSteps: 3,
        previewTitle,
        selectedFamily: fam,
        timestamp: Date.now(),
      });
    } else {
      const handoff = readStorageJson<WarmupHandoffPayload>(WARMUP_HANDOFF_KEY);
      if (handoff && Date.now() - handoff.timestamp < 30 * 60 * 1000) {
        setWarmupBanner(handoff);
      }
    }
  });

  useDidHide(() => {
    isHiddenRef.current = true;
    audioRef.current?.stopAll();
    setKeepScreenOnSafe(false);
  });

  useDidShow(() => {
    isHiddenRef.current = false;
    const cur = engineRef.current.getSnapshot();
    if (cur.screen === 'PLAYING') {
      lastTickMsRef.current = Date.now();
      setKeepScreenOnSafe(true);
    }
  });

  useUnload(() => {
    clearAllTimers();
    audioRef.current?.destroy();
    audioRef.current = null;
  });

  useEffect(() => {
    return () => {
      clearAllTimers();
      audioRef.current?.destroy();
      audioRef.current = null;
    };
  }, [clearAllTimers]);

  return {
    snapshot,
    profile,
    selectedFamily,
    setSelectedFamily,
    pendingPk,
    warmupBanner,
    feedbackBanner,
    timeDelta,
    answerHighlight,
    newlyUnlocked,
    countdownBig,
    flashKind,
    serverRankInfo,
    topFailShades,
    aiReviewText,
    aiReviewLoading,
    leaderboard,
    leaderboardLoading,
    totalShadesCount: LIPSTICK_SHADES.length,
    startGame,
    handleSelectAnswer,
    quitToHome,
    toggleSound,
    acceptPkCode,
    copyPkCodeText,
    loadLeaderboard,
  };
}
