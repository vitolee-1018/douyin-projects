/**
 * 《30秒口红色感挑战》落地页业务控制层
 * - 统一使用 Date.now() 驱动 30s 倒计时，避免 rAF 高精度时间戳与 Date.now() 混用
 * - 切后台自动挂起待切题定时器并补偿单题反应时长，回前台无缝恢复
 * - 全异步回调受 mountedRef 与递增请求序号保护，防卸载后 setState 与 Tab 乱序覆盖
 * - 安全解析好友转发 PK 与卡面热身参数，所有外部入参均做边界收敛与 try/catch 解码
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDidHide, useDidShow, useLoad, useUnload } from '@tarojs/taro';
import {
  ColorChallengeEngine,
  LIPSTICK_SHADES,
  SHADE_FAMILIES,
  createDefaultProfile,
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
  enableShareMenuSafe,
  readStorageJson,
  removeStorageSafe,
  setKeepScreenOnSafe,
  showToastSafe,
  vibrateShortSafe,
  writeStorageJson,
  type SfxKey,
} from '@/lib/dy-microapp-bridge';
import {
  fetchAiEditorReview,
  fetchLeaderboardFromServer,
  submitRunToServer,
  type LeaderboardResponse,
  type ShadeFailStatItem,
} from '@/services/color-challenge-api';

const PROFILE_STORAGE_KEY = 'dy_cc_profile_v1';
const WARMUP_HANDOFF_KEY = 'cc_warmup_handoff';
const VALID_FAMILIES = new Set<ShadeFamilyKey>(SHADE_FAMILIES.map((f) => f.key));

function safeDecodeURIComponent(raw: string | undefined, fallback = ''): string {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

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

interface PendingNextMeta {
  dueAtMs: number;
  remainingMs: number;
  shouldFinish: boolean;
  expectedRunId: number;
}

export function useColorGame(audioSources: Partial<Record<SfxKey, string>>) {
  const engineRef = useRef<ColorChallengeEngine | null>(null);
  const profileRef = useRef<PlayerProfile | null>(null);
  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new ColorChallengeEngine();
    }
    return engineRef.current;
  }, []);
  const getProfile = useCallback(() => {
    if (!profileRef.current) {
      profileRef.current = createDefaultProfile();
    }
    return profileRef.current;
  }, []);

  const audioRef = useRef<MiniappAudioPlayer | null>(null);
  const mountedRef = useRef<boolean>(true);
  const lastTickMsRef = useRef<number>(0);
  const qStartMsRef = useRef<number>(0);
  const hiddenAtMsRef = useRef<number | null>(null);
  const isHiddenRef = useRef<boolean>(false);
  const activeRunIdRef = useRef<number>(0);
  const leaderboardReqSeqRef = useRef<number>(0);
  const lastCountdownSecRef = useRef<number>(0);

  // 独立倒计时订阅源（0.1s 精度节流），避免 60fps tick 驱动 1200 行根组件全量重渲染
  const timeLeftRef = useRef<number>(30.0);
  const lastPublishedTenthsRef = useRef<number>(300);
  const timeListenersRef = useRef<Set<(timeLeft: number) => void> | null>(null);
  const getTimeListeners = useCallback(() => {
    if (!timeListenersRef.current) {
      timeListenersRef.current = new Set();
    }
    return timeListenersRef.current;
  }, []);

  const nextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingNextRef = useRef<PendingNextMeta | null>(null);
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler();

  const [snapshot, setSnapshot] = useState<GameStateSnapshot>(() => getEngine().getSnapshot());
  const [profile, setProfile] = useState<PlayerProfile>(() => getProfile());
  const [selectedFamily, setSelectedFamily] = useState<ShadeFamilyKey>('all');
  const [pendingPk, setPendingPk] = useState<(PkTarget & { seed: number }) | null>(null);
  const [warmupBanner, setWarmupBanner] = useState<WarmupHandoffPayload | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<FeedbackBannerState | null>(null);
  const [timeDelta, setTimeDelta] = useState<TimeDeltaState | null>(null);
  const [answerHighlight, setAnswerHighlight] = useState<AnswerHighlightState | null>(null);
  const [newlyUnlocked, setNewlyUnlocked] = useState<LipstickShade | null>(null);
  const [countdownBig, setCountdownBig] = useState<number>(0);
  const [flashKind, setFlashKind] = useState<'none' | 'ok' | 'err'>('none');

  const [serverRankInfo, setServerRankInfo] = useState<{ myRank: number | null; totalPlayers: number } | null>(null);
  const [topFailShades, setTopFailShades] = useState<ShadeFailStatItem[]>([]);
  const [aiReviewText, setAiReviewText] = useState<string>('');
  const [aiReviewLoading, setAiReviewLoading] = useState<boolean>(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState<boolean>(false);

  const publishTimeLeft = useCallback(
    (nextTimeLeft: number, force = false) => {
      const clamped = Math.max(0, nextTimeLeft);
      timeLeftRef.current = clamped;
      const tenths = Math.round(clamped * 10);
      if (!force && tenths === lastPublishedTenthsRef.current) {
        return;
      }
      lastPublishedTenthsRef.current = tenths;
      getTimeListeners().forEach((listener) => {
        listener(clamped);
      });
    },
    [getTimeListeners],
  );

  const subscribeTimeLeft = useCallback(
    (listener: (timeLeft: number) => void) => {
      const listeners = getTimeListeners();
      listeners.add(listener);
      listener(timeLeftRef.current);
      return () => {
        listeners.delete(listener);
      };
    },
    [getTimeListeners],
  );

  const getTimeLeft = useCallback(() => timeLeftRef.current, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new MiniappAudioPlayer(audioSources);
      audioRef.current.setEnabled(getProfile().soundEnabled);
    }
    return audioRef.current;
  }, [audioSources, getProfile]);

  const clearAllTimers = useCallback(() => {
    cancelScheduledFrame();
    if (nextTimerRef.current) {
      clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
    }
    pendingNextRef.current = null;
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
    lastCountdownSecRef.current = 0;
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
    const { snapshot: finSnap, report, nextProfile } = getEngine().finishRun(getProfile(), dateKey);
    const runId = finSnap.runId;
    activeRunIdRef.current = runId;

    persistProfile(nextProfile);
    publishTimeLeft(finSnap.timeLeft, true);
    setSnapshot(finSnap);
    setFeedbackBanner(null);
    setAnswerHighlight(null);
    setFlashKind('none');
    setServerRankInfo(null);
    setAiReviewText('');
    setAiReviewLoading(true);

    ensureAudio().play('finish');
    vibrateShortSafe(report.isNewBest || report.maxCombo >= 10 ? 'medium' : 'heavy');

    void submitRunToServer({
      playerId: nextProfile.playerId,
      mode: report.mode,
      family: report.family,
      score: report.score,
      maxCombo: report.maxCombo,
      correctCount: report.correctCount,
      shadeEvents: finSnap.stats.shadeEvents,
    }).then((res) => {
      if (!mountedRef.current || activeRunIdRef.current !== runId) return;
      if (res) {
        setServerRankInfo({ myRank: res.myRank, totalPlayers: res.totalPlayers });
        if (Array.isArray(res.topFailShades)) {
          setTopFailShades(res.topFailShades);
        }
      }
    });

    void fetchAiEditorReview({
      score: report.score,
      correctCount: report.correctCount,
      maxCombo: report.maxCombo,
      avgReact: report.avgReact,
      modeLabel: report.modeLabel,
      mistakes: report.mistakes,
    }).then((review) => {
      if (!mountedRef.current || activeRunIdRef.current !== runId) return;
      setAiReviewLoading(false);
      if (review) {
        setAiReviewText(review);
      }
    });
  }, [clearAllTimers, ensureAudio, getEngine, getProfile, persistProfile, publishTimeLeft]);

  const scheduleNextTransition = useCallback(
    (delayMs: number, shouldFinish: boolean, expectedRunId: number) => {
      if (nextTimerRef.current) {
        clearTimeout(nextTimerRef.current);
        nextTimerRef.current = null;
      }
      const safeDelay = Math.max(0, delayMs);
      pendingNextRef.current = {
        dueAtMs: Date.now() + safeDelay,
        remainingMs: safeDelay,
        shouldFinish,
        expectedRunId,
      };
      nextTimerRef.current = setTimeout(() => {
        nextTimerRef.current = null;
        pendingNextRef.current = null;
        if (!mountedRef.current || activeRunIdRef.current !== expectedRunId) return;
        if (shouldFinish) {
          finalizeRun();
          return;
        }
        const { snapshot: advSnap, finished } = getEngine().advanceQuestion();
        if (finished) {
          finalizeRun();
          return;
        }
        qStartMsRef.current = Date.now();
        lastTickMsRef.current = Date.now();
        publishTimeLeft(advSnap.timeLeft, true);
        setAnswerHighlight(null);
        setFeedbackBanner(null);
        setFlashKind('none');
        setSnapshot(advSnap);
      }, safeDelay);
    },
    [finalizeRun, getEngine, publishTimeLeft],
  );

  // 实时倒计时帧循环：统一采用 Date.now()，通过独立 0.1s 节流订阅源仅更新倒计时叶子组件
  const runTickLoop = useCallback(() => {
    if (!mountedRef.current) return;
    const nowMs = Date.now();
    const engine = getEngine();
    const current = engine.getSnapshot();
    if (current.screen !== 'PLAYING' && current.screen !== 'FEEDBACK_BRIEF') {
      return;
    }

    if (current.screen === 'PLAYING' && !current.locked && !isHiddenRef.current) {
      const dtSec = Math.max(0, (nowMs - lastTickMsRef.current) / 1000);
      const { snapshot: nextSnap, finished } = engine.tick(dtSec);
      publishTimeLeft(nextSnap.timeLeft);

      const sec = Math.ceil(nextSnap.timeLeft);
      const nextBig = sec >= 1 && sec <= 3 ? sec : 0;
      if (nextBig !== lastCountdownSecRef.current) {
        lastCountdownSecRef.current = nextBig;
        setCountdownBig(nextBig);
        if (nextBig >= 1 && nextBig <= 3) {
          vibrateShortSafe('light');
        }
      }

      if (finished) {
        finalizeRun();
        return;
      }
    }

    lastTickMsRef.current = nowMs;
    scheduleNextFrame(runTickLoop);
  }, [finalizeRun, getEngine, publishTimeLeft, scheduleNextFrame]);

  const startGame = useCallback(
    (mode: GameMode, options?: { seed?: number; pkTarget?: PkTarget | null; family?: ShadeFamilyKey }) => {
      clearAllTimers();
      const targetFamily: ShadeFamilyKey =
        mode === 'daily' ? 'all' : options?.family || selectedFamily;
      const nextSnap = getEngine().startRun({
        mode,
        seed: options?.seed ?? (mode === 'daily' ? getDailySeed() : randomSeed18()),
        pkTarget: options?.pkTarget ?? null,
        family: targetFamily,
      });

      activeRunIdRef.current = nextSnap.runId;
      lastCountdownSecRef.current = 0;
      const now = Date.now();
      qStartMsRef.current = now;
      lastTickMsRef.current = now;

      publishTimeLeft(nextSnap.timeLeft, true);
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
    [clearAllTimers, ensureAudio, getEngine, publishTimeLeft, runTickLoop, scheduleNextFrame, selectedFamily],
  );

  const handleSelectAnswer = useCallback(
    (pickedIdx: number) => {
      const engine = getEngine();
      const before = engine.getSnapshot();
      const q = before.currentQ;
      if (!q || before.locked || before.screen !== 'PLAYING') return;

      const curProfile = getProfile();
      const reactionSec = Math.max(0.05, (Date.now() - qStartMsRef.current) / 1000);
      const { snapshot: nextSnap, outcome } = engine.submitAnswer(
        pickedIdx,
        reactionSec,
        curProfile.unlockedShades,
      );
      if (!outcome) return;

      publishTimeLeft(nextSnap.timeLeft, true);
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
          if (mountedRef.current) setTimeDelta(null);
        }, 650);
      }

      const audio = ensureAudio();
      if (outcome.isCorrect) {
        audio.play(outcome.isFeverMilestone ? 'fever' : 'correct');
        vibrateShortSafe(outcome.isFeverMilestone || outcome.isFastSnap ? 'medium' : 'light');

        if (outcome.newlyUnlockedShade) {
          const updatedProfile: PlayerProfile = {
            ...curProfile,
            unlockedShades: [...curProfile.unlockedShades, outcome.newlyUnlockedShade.id],
          };
          persistProfile(updatedProfile);
          setNewlyUnlocked(outcome.newlyUnlockedShade);
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => {
            if (mountedRef.current) setNewlyUnlocked(null);
          }, 1100);
        }
      } else {
        audio.play('wrong');
        vibrateShortSafe('heavy');
      }

      scheduleNextTransition(outcome.nextDelayMs, outcome.shouldFinish, nextSnap.runId);
    },
    [ensureAudio, getEngine, getProfile, persistProfile, publishTimeLeft, scheduleNextTransition],
  );

  const quitToHome = useCallback(() => {
    activeRunIdRef.current += 1;
    clearAllTimers();
    const homeSnap = getEngine().returnHome();
    publishTimeLeft(homeSnap.timeLeft, true);
    setSnapshot(homeSnap);
    setFeedbackBanner(null);
    setAnswerHighlight(null);
    setFlashKind('none');
  }, [clearAllTimers, getEngine, publishTimeLeft]);

  const toggleSound = useCallback(() => {
    const curProfile = getProfile();
    const nextEnabled = !curProfile.soundEnabled;
    const nextProfile: PlayerProfile = { ...curProfile, soundEnabled: nextEnabled };
    persistProfile(nextProfile);
    const audio = ensureAudio();
    audio.setEnabled(nextEnabled);
    if (nextEnabled) audio.play('tap');
    showToastSafe(nextEnabled ? '已开启音效' : '已关闭音效');
  }, [ensureAudio, getProfile, persistProfile]);

  const playTapFeedback = useCallback(() => {
    ensureAudio().play('tap');
    vibrateShortSafe('light');
  }, [ensureAudio]);

  const acceptSharePk = useCallback(() => {
    if (!pendingPk) return;
    startGame('pk', {
      seed: pendingPk.seed,
      family: pendingPk.family || 'all',
      pkTarget: pendingPk,
    });
  }, [pendingPk, startGame]);

  const loadLeaderboard = useCallback(async (boardKey: string) => {
    const reqSeq = leaderboardReqSeqRef.current + 1;
    leaderboardReqSeqRef.current = reqSeq;
    setLeaderboardLoading(true);
    const data = await fetchLeaderboardFromServer(boardKey, getProfile().playerId);
    if (!mountedRef.current || leaderboardReqSeqRef.current !== reqSeq) return;
    setLeaderboardLoading(false);
    setLeaderboard(data);
  }, [getProfile]);

  useLoad((query?: Record<string, string>) => {
    enableShareMenuSafe();
    const saved = readStorageJson<Partial<PlayerProfile>>(PROFILE_STORAGE_KEY);
    if (saved) {
      const merged = mergeSavedProfile(getProfile(), saved);
      profileRef.current = merged;
      setProfile(merged);
      audioRef.current?.setEnabled(merged.soundEnabled);
    }

    // 1. 解析好友转发带入的同题 PK 参数（严格校验合法整数 seed，非法参数直接忽略不建战书）
    if (query?.pkSeed) {
      const rawSeed = Number(query.pkSeed);
      if (Number.isInteger(rawSeed) && rawSeed >= 1 && rawSeed <= 262143) {
        const rawScore = Math.round(Number(query.pkScore) || 0);
        const scoreNum = Number.isFinite(rawScore) ? Math.max(0, Math.min(60000, rawScore)) : 0;
        const rawFam = safeDecodeURIComponent(query.pkFamily, 'all') as ShadeFamilyKey;
        const pkFamily: ShadeFamilyKey = VALID_FAMILIES.has(rawFam) ? rawFam : 'all';
        setPendingPk({
          seed: rawSeed,
          score: scoreNum,
          family: pkFamily,
          challengerNickname: safeDecodeURIComponent(query.pkName, '好友').slice(0, 20),
          challengerTierName: query.pkTier ? safeDecodeURIComponent(query.pkTier).slice(0, 20) : undefined,
        });
      }
    }

    // 2. 承接信息流卡面 3 步热身状态（query 优先，storage 兜底）
    if (query?.from === 'card' && query.warmupCorrect !== undefined) {
      const rawCorrect = Math.round(Number(query.warmupCorrect) || 0);
      const correctCount = Math.max(0, Math.min(3, rawCorrect));
      const previewTitle = safeDecodeURIComponent(query.previewTitle, '热身完成').slice(0, 20);
      const rawFam = safeDecodeURIComponent(query.family, 'all') as ShadeFamilyKey;
      const fam: ShadeFamilyKey = VALID_FAMILIES.has(rawFam) ? rawFam : 'all';
      setSelectedFamily(fam);
      setWarmupBanner({
        dateKey: getBeijingDateKey(),
        correctCount,
        totalSteps: 3,
        previewTitle,
        selectedFamily: fam,
        timestamp: Date.now(),
      });
      removeStorageSafe(WARMUP_HANDOFF_KEY);
    } else {
      const handoff = readStorageJson<WarmupHandoffPayload>(WARMUP_HANDOFF_KEY);
      if (handoff) {
        removeStorageSafe(WARMUP_HANDOFF_KEY);
        if (Date.now() - handoff.timestamp < 30 * 60 * 1000) {
          const fam = VALID_FAMILIES.has(handoff.selectedFamily) ? handoff.selectedFamily : 'all';
          setSelectedFamily(fam);
          setWarmupBanner({ ...handoff, selectedFamily: fam });
        }
      }
    }
  });

  useDidHide(() => {
    isHiddenRef.current = true;
    hiddenAtMsRef.current = Date.now();
    // 立即停止后台帧调度，确保后台 pending 渲染/帧任务为 0
    cancelScheduledFrame();
    audioRef.current?.stopAll();
    setKeepScreenOnSafe(false);
    // 清理短暂 UI 浮动提示定时器，避免后台异步 setState
    if (deltaTimerRef.current) {
      clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = null;
    }
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    // 切后台挂起未完成的切题定时器，避免后台自动切题
    if (nextTimerRef.current && pendingNextRef.current) {
      clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
      pendingNextRef.current.remainingMs = Math.max(0, pendingNextRef.current.dueAtMs - Date.now());
    }
  });

  useDidShow(() => {
    isHiddenRef.current = false;
    const now = Date.now();
    const hiddenDelta = hiddenAtMsRef.current !== null ? Math.max(0, now - hiddenAtMsRef.current) : 0;
    hiddenAtMsRef.current = null;
    if (hiddenDelta > 0) {
      qStartMsRef.current += hiddenDelta;
    }

    const cur = getEngine().getSnapshot();
    if (cur.screen === 'PLAYING' || cur.screen === 'FEEDBACK_BRIEF') {
      lastTickMsRef.current = now;
      setKeepScreenOnSafe(true);
      scheduleNextFrame(runTickLoop);
      if (pendingNextRef.current && !nextTimerRef.current) {
        const meta = pendingNextRef.current;
        scheduleNextTransition(meta.remainingMs, meta.shouldFinish, meta.expectedRunId);
      }
    }
  });

  useUnload(() => {
    mountedRef.current = false;
    clearAllTimers();
    audioRef.current?.destroy();
    audioRef.current = null;
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
    subscribeTimeLeft,
    getTimeLeft,
    startGame,
    handleSelectAnswer,
    quitToHome,
    toggleSound,
    playTapFeedback,
    acceptSharePk,
    loadLeaderboard,
  };
}
