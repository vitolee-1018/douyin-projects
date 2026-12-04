/**
 * 《30秒口红色感挑战》兴趣卡落地页主视图（Step 6）
 * 严格遵循：
 * - 单向数据流：全部状态由 useColorGame 驱动，视图层严禁直接修改核心数据
 * - 样式约束：静态布局/颜色/字号全部使用标准 TailwindCSS className，内联 style 仅用于口红动态色值与进度百分比
 * - Canvas 约束：试色画布与海报画布统一走模板 useCanvas2D（Taro.createSelectorQuery）
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Canvas, ScrollView } from '@tarojs/components';
import { useShareAppMessage } from '@tarojs/taro';
import { CustomNavSpace } from '@/components/custom-nav-space';
import { UiButton } from '@/components/ui/button';
import { UiInput } from '@/components/ui/input';
import { useCanvas2D } from '@/lib/canvas-game';
import { exportCanvasToAlbum, showToastSafe } from '@/lib/dy-microapp-bridge';
import { drawLipstickSwatch, drawResultPoster } from '@/lib/swatch-canvas';
import { useColorGame } from '@/hooks/use-color-game';
import {
  FINISH_LABELS,
  LIPSTICK_SHADES,
  RANK_TIERS,
  SHADE_FAMILIES,
  TIME_INIT,
  formatDateBadge,
  getBeijingDateKey,
  getMatrixDifficultyLabel,
  getNextRankTier,
  getRankTier,
  getShadesByFamily,
  type LipstickShade,
} from '@/core';

import sfxTap from '@/assets/audio/tap.wav';
import sfxCorrect from '@/assets/audio/correct.wav';
import sfxFever from '@/assets/audio/fever.wav';
import sfxWrong from '@/assets/audio/wrong.wav';
import sfxFinish from '@/assets/audio/finish.wav';

const AUDIO_SOURCES = {
  tap: sfxTap,
  correct: sfxCorrect,
  fever: sfxFever,
  wrong: sfxWrong,
  finish: sfxFinish,
};

export default function IndexPage() {
  const game = useColorGame(AUDIO_SOURCES);
  const { snapshot, profile, selectedFamily } = game;

  const [previewShade, setPreviewShade] = useState<LipstickShade>(LIPSTICK_SHADES[0]);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [collectionSelectedId, setCollectionSelectedId] = useState<string | null>(null);
  const [pkModalOpen, setPkModalOpen] = useState(false);
  const [pkInput, setPkInput] = useState('');
  const [pkInputError, setPkInputError] = useState('');
  const [rankModalOpen, setRankModalOpen] = useState(false);
  const [rankBoard, setRankBoard] = useState<'daily' | 'all'>('daily');
  const [savingPoster, setSavingPoster] = useState(false);

  const dateKey = useMemo(() => getBeijingDateKey(), []);
  const dateBadge = useMemo(() => formatDateBadge(dateKey), [dateKey]);

  const {
    initCanvas: initHomeCanvas,
    canvasReady: homeCanvasReady,
    canvasEpoch: homeCanvasEpoch,
    canvasInitFailed: homeCanvasFailed,
    ctxRef: homeCtxRef,
  } = useCanvas2D({
    canvasId: 'home-swatch-canvas',
    logicalWidth: 320,
    logicalHeight: 132,
  });

  const {
    initCanvas: initPlayCanvas,
    canvasReady: playCanvasReady,
    canvasEpoch: playCanvasEpoch,
    canvasInitFailed: playCanvasFailed,
    ctxRef: playCtxRef,
  } = useCanvas2D({
    canvasId: 'play-swatch-canvas',
    logicalWidth: 320,
    logicalHeight: 140,
  });

  const {
    initCanvas: initPosterCanvas,
    canvasRef: posterCanvasRef,
    ctxRef: posterCtxRef,
  } = useCanvas2D({
    canvasId: 'result-poster-canvas',
    logicalWidth: 900,
    logicalHeight: 1200,
  });

  useEffect(() => {
    if (snapshot.screen === 'HOME') {
      initHomeCanvas();
    }
  }, [snapshot.screen, initHomeCanvas]);

  useEffect(() => {
    if (snapshot.screen === 'HOME' && homeCanvasReady && homeCtxRef.current) {
      drawLipstickSwatch(homeCtxRef.current, previewShade, Number(previewShade.id), 320, 132);
    }
  }, [snapshot.screen, homeCanvasReady, homeCanvasEpoch, previewShade, homeCtxRef]);

  useEffect(() => {
    if ((snapshot.screen === 'PLAYING' || snapshot.screen === 'FEEDBACK_BRIEF') && snapshot.currentQ?.type === 'A') {
      initPlayCanvas();
    }
  }, [snapshot.screen, snapshot.currentQ?.type, initPlayCanvas]);

  useEffect(() => {
    const q = snapshot.currentQ;
    if (
      (snapshot.screen === 'PLAYING' || snapshot.screen === 'FEEDBACK_BRIEF') &&
      q?.type === 'A' &&
      playCanvasReady &&
      playCtxRef.current
    ) {
      drawLipstickSwatch(playCtxRef.current, q.target, q.seedVal, 320, 140);
    }
  }, [snapshot.screen, snapshot.runId, snapshot.currentQ, playCanvasReady, playCanvasEpoch, playCtxRef]);

  useEffect(() => {
    if (snapshot.screen === 'RESULT') {
      initPosterCanvas();
    }
  }, [snapshot.screen, initPosterCanvas]);

  useShareAppMessage(() => {
    const rep = snapshot.lastReport;
    if (rep && rep.pkCode) {
      return {
        title: `30秒口红色感挑战我拿下${rep.score}分（${rep.tierName}），敢不敢来测同一套口红？`,
        path: `/pages/index/index?pkCode=${encodeURIComponent(rep.pkCode)}`,
      };
    }
    return {
      title: '60支经典口红30秒色感挑战！你是人间潘通还是直男审美？',
      path: '/pages/index/index',
    };
  });

  const handleSavePoster = useCallback(async () => {
    const rep = snapshot.lastReport;
    if (!rep || savingPoster) return;
    setSavingPoster(true);
    try {
      if (!posterCtxRef.current || !posterCanvasRef.current) {
        initPosterCanvas();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const ctx = posterCtxRef.current;
      const canvas = posterCanvasRef.current;
      if (!ctx || !canvas) {
        showToastSafe('海报画布初始化中，请稍后再试');
        return;
      }
      drawResultPoster(ctx, rep, game.aiReviewText || undefined, 900, 1200);
      const res = await exportCanvasToAlbum(canvas);
      showToastSafe(res.message, res.ok ? 'success' : 'none');
    } finally {
      setSavingPoster(false);
    }
  }, [game.aiReviewText, initPosterCanvas, posterCanvasRef, posterCtxRef, savingPoster, snapshot.lastReport]);

  const handleSubmitPkModal = useCallback(async () => {
    setPkInputError('');
    const res = await game.acceptPkCode(pkInput);
    if (!res.ok) {
      setPkInputError(res.error || '挑战码格式不正确');
      return;
    }
    setPkModalOpen(false);
    setPkInput('');
  }, [game, pkInput]);

  const openLeaderboardModal = useCallback(
    (board: 'daily' | 'all') => {
      setRankBoard(board);
      setRankModalOpen(true);
      void game.loadLeaderboard(board);
    },
    [game],
  );

  const bestTier = useMemo(() => getRankTier(profile.bestScore), [profile.bestScore]);
  const nextTierForHome = useMemo(() => getNextRankTier(profile.bestScore), [profile.bestScore]);
  const familyShadesPreview = useMemo(() => getShadesByFamily(selectedFamily).slice(0, 6), [selectedFamily]);
  const collectionSelectedShade = useMemo(
    () => LIPSTICK_SHADES.find((s) => s.id === collectionSelectedId) || null,
    [collectionSelectedId],
  );

  const report = snapshot.lastReport;
  const isPlayingView =
    (snapshot.screen === 'PLAYING' || snapshot.screen === 'FEEDBACK_BRIEF') && Boolean(snapshot.currentQ);

  return (
    <View className="min-h-screen w-full bg-amber-50 text-stone-900 flex flex-col">
      <CustomNavSpace />

      {/* 1. HOME 首页视图 */}
      {snapshot.screen === 'HOME' ? (
        <ScrollView scrollY className="flex-1 w-full">
          <View className="px-4 pb-8 pt-2 flex flex-col gap-3">
            <View className="flex flex-row items-center justify-between">
              <View className="flex flex-col">
                <Text className="text-xs font-semibold tracking-widest text-stone-500">
                  PANTONE LAB · {dateKey.slice(0, 4)}.{dateBadge}
                </Text>
                <Text className="text-xl font-bold text-stone-900 mt-0.5">30秒口红色感挑战</Text>
              </View>
              <View
                className="px-3 py-1.5 rounded-full bg-white border border-stone-200 shadow-sm"
                onClick={game.toggleSound}
              >
                <Text className="text-xs font-medium text-stone-700">
                  {profile.soundEnabled ? '音效开' : '音效关'}
                </Text>
              </View>
            </View>

            {game.warmupBanner ? (
              <View className="rounded-xl bg-rose-950 px-3.5 py-2.5 flex flex-row items-center justify-between">
                <View className="flex flex-col flex-1 pr-2">
                  <Text className="text-xs text-amber-200 font-semibold">
                    卡面热身战绩：{game.warmupBanner.correctCount}/{game.warmupBanner.totalSteps} ·{' '}
                    {game.warmupBanner.previewTitle}
                  </Text>
                  <Text className="text-xs text-rose-100 mt-0.5">热身完成，马上挑战完整 30 秒地狱微差！</Text>
                </View>
                <View
                  className="px-3 py-1.5 rounded-lg bg-amber-300"
                  onClick={() => game.startGame('endless')}
                >
                  <Text className="text-xs font-bold text-stone-900">直接开战</Text>
                </View>
              </View>
            ) : null}

            {game.pendingPk ? (
              <View className="rounded-xl bg-amber-100 border border-amber-300 px-3.5 py-3 flex flex-row items-center justify-between">
                <View className="flex flex-col flex-1 pr-2">
                  <Text className="text-xs font-bold text-amber-900">
                    收到同题战书 · 目标 {game.pendingPk.score} 分
                  </Text>
                  <Text className="text-xs text-amber-800 mt-0.5">
                    {game.pendingPk.challengerNickname ? `来自「${game.pendingPk.challengerNickname}」 · ` : ''}
                    挑战码 {game.pendingPk.code}（100% 同题序）
                  </Text>
                </View>
                <View
                  className="px-3 py-1.5 rounded-lg bg-rose-700"
                  onClick={() => {
                    if (game.pendingPk) void game.acceptPkCode(game.pendingPk.code);
                  }}
                >
                  <Text className="text-xs font-bold text-white">迎战</Text>
                </View>
              </View>
            ) : null}

            <View className="rounded-2xl bg-white border border-stone-200 p-4 shadow-sm flex flex-col gap-3">
              <View className="flex flex-row items-center justify-between">
                <Text className="text-xs font-semibold text-stone-500">高定试色预览 · 60 支真实色号</Text>
                <Text className="text-xs font-medium text-rose-700">
                  {previewShade.code} {previewShade.name} · {FINISH_LABELS[previewShade.finish]}
                </Text>
              </View>

              <View className="w-full h-32 rounded-xl overflow-hidden bg-orange-100 relative flex items-center justify-center">
                <Canvas
                  id="home-swatch-canvas"
                  canvasId="home-swatch-canvas"
                  type="2d"
                  className="w-full h-full"
                />
                {homeCanvasFailed ? (
                  <View
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ backgroundColor: previewShade.hex }}
                  >
                    <Text className="text-sm font-bold text-white">{previewShade.name}</Text>
                  </View>
                ) : null}
                <View className="absolute right-2.5 bottom-2 px-2.5 py-0.5 rounded-full bg-stone-900/75">
                  <Text className="text-xs text-amber-100">{FINISH_LABELS[previewShade.finish]}</Text>
                </View>
              </View>

              <View className="flex flex-row items-center justify-between">
                <View className="flex flex-row items-center gap-2">
                  {familyShadesPreview.map((s) => {
                    const active = s.id === previewShade.id;
                    return (
                      <View
                        key={s.id}
                        className={
                          active
                            ? 'w-7 h-7 rounded-full border-2 border-stone-900 shadow-sm'
                            : 'w-6 h-6 rounded-full border border-stone-300'
                        }
                        style={{ backgroundColor: s.hex }}
                        onClick={() => setPreviewShade(s)}
                      />
                    );
                  })}
                </View>
                <Text className="text-xs text-stone-400">{previewShade.tag}</Text>
              </View>

              <View className="pt-1 border-t border-stone-100 flex flex-col gap-2">
                <View className="flex flex-row items-center justify-between">
                  <Text className="text-xs font-medium text-stone-600">选择试炼色系</Text>
                  <Text className="text-xs text-stone-400">
                    {selectedFamily === 'all' ? '全色系综合 · 计入全服榜' : '单色系专场练习'}
                  </Text>
                </View>
                <View className="flex flex-row flex-wrap gap-1.5">
                  {SHADE_FAMILIES.map((fam) => {
                    const active = selectedFamily === fam.key;
                    return (
                      <View
                        key={fam.key}
                        className={
                          active
                            ? 'px-2.5 py-1 rounded-full bg-stone-900 flex flex-row items-center gap-1'
                            : 'px-2.5 py-1 rounded-full bg-stone-100 flex flex-row items-center gap-1'
                        }
                        onClick={() => {
                          game.setSelectedFamily(fam.key);
                          const first = getShadesByFamily(fam.key)[0];
                          if (first) setPreviewShade(first);
                        }}
                      >
                        <View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: fam.hex }} />
                        <Text className={active ? 'text-xs font-semibold text-white' : 'text-xs text-stone-700'}>
                          {fam.shortLabel}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>

            <View className="flex flex-col gap-2.5">
              <View
                className="w-full py-3.5 rounded-xl bg-rose-700 shadow-sm flex items-center justify-center"
                onClick={() => game.startGame('endless')}
              >
                <Text className="text-base font-bold text-white">立即开始 30s 试炼</Text>
              </View>

              <View className="flex flex-row gap-2.5">
                <View
                  className="flex-1 py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
                  onClick={() => game.startGame('daily')}
                >
                  <Text className="text-sm font-semibold text-stone-800">今日同题赛 · {dateBadge}</Text>
                </View>
                <View
                  className="flex-1 py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
                  onClick={() => {
                    setPkInputError('');
                    setPkModalOpen(true);
                  }}
                >
                  <Text className="text-sm font-semibold text-stone-800">输入挑战码 PK</Text>
                </View>
              </View>
            </View>

            <View className="rounded-2xl bg-white border border-stone-200 p-3.5 flex flex-col gap-3">
              <View className="flex flex-row items-center justify-between">
                <Text className="text-xs font-semibold text-stone-800">
                  {profile.bestScore > 0
                    ? `历史最佳：${profile.bestScore} 分（${profile.bestTierName || bestTier.name}）`
                    : '尚未解锁段位 · 测测你是人间潘通吗？'}
                </Text>
                <Text className="text-xs text-stone-400">已试炼 {profile.totalGames} 局</Text>
              </View>

              <View className="flex flex-row items-center gap-1.5">
                {RANK_TIERS.map((tier) => {
                  const reached = tier.level <= bestTier.level && profile.bestScore > 0;
                  return (
                    <View
                      key={tier.level}
                      className={reached ? 'flex-1 h-2 rounded-full' : 'flex-1 h-2 rounded-full opacity-25'}
                      style={{ backgroundColor: tier.hex }}
                    />
                  );
                })}
              </View>

              <Text className="text-xs text-stone-500">
                {nextTierForHome
                  ? `下一档「${nextTierForHome.name}」还差 ${Math.max(0, nextTierForHome.minScore - profile.bestScore)} 分`
                  : '已登顶最高段位 · 传说级四色视者'}
              </Text>

              <View className="flex flex-row gap-2 pt-1 border-t border-stone-100">
                <View
                  className="flex-1 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center"
                  onClick={() => {
                    setCollectionSelectedId(profile.unlockedShades[0] || null);
                    setCollectionOpen(true);
                  }}
                >
                  <Text className="text-xs font-semibold text-amber-900">
                    口红图鉴 ({profile.unlockedShades.length}/{game.totalShadesCount})
                  </Text>
                </View>
                <View
                  className="flex-1 py-2.5 rounded-xl bg-stone-100 flex items-center justify-center"
                  onClick={() => openLeaderboardModal('daily')}
                >
                  <Text className="text-xs font-semibold text-stone-800">查看全服日榜</Text>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* 2. PLAYING / FEEDBACK_BRIEF 30s 实时对局视图 */}
      {isPlayingView && snapshot.currentQ ? (
        <View className="flex-1 px-4 pb-6 pt-2 flex flex-col gap-3">
          <View className="flex flex-row items-center justify-between">
            <View className="px-3 py-1 rounded-full bg-white border border-stone-200" onClick={game.quitToHome}>
              <Text className="text-xs text-stone-600">退出</Text>
            </View>
            <View className="flex flex-row items-center gap-2">
              <Text className="text-xs font-semibold text-stone-600">
                Q{snapshot.qNum} ·{' '}
                {snapshot.combo >= 10
                  ? 'FEVER'
                  : snapshot.qNum <= 5
                    ? '热身期'
                    : snapshot.qNum <= 10
                      ? '提速期'
                      : '极限微差'}
              </Text>
              <View className="px-2.5 py-1 rounded-full bg-white border border-stone-200" onClick={game.toggleSound}>
                <Text className="text-xs text-stone-600">{profile.soundEnabled ? '音' : '静'}</Text>
              </View>
            </View>
          </View>

          <View className="rounded-2xl bg-white border border-stone-200 p-3 flex flex-col gap-2">
            <View className="flex flex-row items-end justify-between">
              <View className="flex flex-row items-baseline gap-2">
                <Text className="text-2xl font-bold text-rose-700">{snapshot.score}</Text>
                <Text className="text-xs text-stone-400">分</Text>
                {snapshot.combo >= 2 ? (
                  <View
                    className={
                      snapshot.combo >= 10
                        ? 'px-2 py-0.5 rounded-full bg-amber-400'
                        : 'px-2 py-0.5 rounded-full bg-rose-100'
                    }
                  >
                    <Text
                      className={
                        snapshot.combo >= 10
                          ? 'text-xs font-bold text-stone-900'
                          : 'text-xs font-bold text-rose-700'
                      }
                    >
                      COMBO ×{snapshot.combo}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="flex flex-row items-center gap-1.5">
                {game.timeDelta ? (
                  <Text
                    className={
                      game.timeDelta.isGain
                        ? 'text-xs font-bold text-emerald-600'
                        : 'text-xs font-bold text-rose-600'
                    }
                  >
                    {game.timeDelta.text}
                  </Text>
                ) : null}
                <Text
                  className={
                    snapshot.timeLeft <= 5
                      ? 'text-lg font-bold text-rose-600'
                      : 'text-lg font-bold text-stone-900'
                  }
                >
                  {snapshot.timeLeft.toFixed(1)}s
                </Text>
              </View>
            </View>

            <View className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
              <View
                className={
                  snapshot.timeLeft <= 5
                    ? 'h-full rounded-full bg-rose-600'
                    : snapshot.timeLeft <= 10
                      ? 'h-full rounded-full bg-amber-500'
                      : 'h-full rounded-full bg-stone-900'
                }
                style={{ width: `${Math.max(0, Math.min(100, (snapshot.timeLeft / TIME_INIT) * 100)).toFixed(1)}%` }}
              />
            </View>

            {snapshot.pkTarget ? (
              <View className="flex flex-row items-center justify-between pt-0.5">
                <Text className="text-xs text-stone-500">同题 PK 对手：{snapshot.pkTarget.score} 分</Text>
                <Text
                  className={
                    snapshot.score >= snapshot.pkTarget.score
                      ? 'text-xs font-bold text-emerald-600'
                      : 'text-xs font-bold text-amber-700'
                  }
                >
                  {snapshot.score >= snapshot.pkTarget.score
                    ? `已反超 +${snapshot.score - snapshot.pkTarget.score} 分`
                    : `还差 ${snapshot.pkTarget.score - snapshot.score} 分`}
                </Text>
              </View>
            ) : null}
          </View>

          <View
            className={
              game.flashKind === 'ok'
                ? 'rounded-2xl bg-white border-2 border-emerald-400 p-4 shadow-sm flex flex-col gap-4 relative'
                : game.flashKind === 'err'
                  ? 'rounded-2xl bg-white border-2 border-rose-500 p-4 shadow-sm flex flex-col gap-4 relative'
                  : snapshot.combo >= 10
                    ? 'rounded-2xl bg-white border-2 border-amber-400 p-4 shadow-sm flex flex-col gap-4 relative'
                    : 'rounded-2xl bg-white border border-stone-200 p-4 shadow-sm flex flex-col gap-4 relative'
            }
          >
            <View className="flex flex-col gap-1">
              <View className="flex flex-row items-center justify-between">
                <View className="px-2.5 py-0.5 rounded-full bg-stone-100">
                  <Text className="text-xs font-semibold text-stone-700">
                    {snapshot.currentQ.type === 'A' ? '口红试色鉴色' : '姐妹色微差找不同'}
                  </Text>
                </View>
                {game.newlyUnlocked ? (
                  <View className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300">
                    <Text className="text-xs font-bold text-amber-900">NEW · 已收录 {game.newlyUnlocked.name}</Text>
                  </View>
                ) : null}
              </View>

              <Text className="text-base font-bold text-stone-900 mt-1">
                {snapshot.currentQ.type === 'A'
                  ? snapshot.currentQ.hideNames
                    ? '隐去色名，纯凭肉眼锁定色号！'
                    : '在肤色试色下，找出对应膏体色号'
                  : `找出这盘「${snapshot.currentQ.shadeName}」中唯一不同的一支`}
              </Text>
            </View>

            {snapshot.currentQ.type === 'A' ? (
              <View className="flex flex-col gap-3.5">
                <View className="w-full h-36 rounded-xl overflow-hidden bg-orange-100 relative flex items-center justify-center">
                  <Canvas
                    id="play-swatch-canvas"
                    canvasId="play-swatch-canvas"
                    type="2d"
                    className="w-full h-full"
                  />
                  {playCanvasFailed ? (
                    <View
                      className="absolute inset-0 flex items-center justify-center"
                      style={{ backgroundColor: snapshot.currentQ.target.hex }}
                    >
                      <Text className="text-sm font-bold text-white">口红试色</Text>
                    </View>
                  ) : null}
                  <View className="absolute right-2.5 bottom-2 px-2.5 py-0.5 rounded-full bg-stone-900/75">
                    <Text className="text-xs text-amber-100">
                      {FINISH_LABELS[snapshot.currentQ.target.finish]}
                    </Text>
                  </View>
                </View>

                <View className="grid grid-cols-2 gap-2.5">
                  {snapshot.currentQ.options.map((opt, idx) => {
                    const hl = game.answerHighlight;
                    const isReveal = Boolean(hl && idx === hl.correctIdx);
                    const isWrong = Boolean(hl && idx === hl.pickedIdx && !hl.isCorrect);
                    const cls = isReveal
                      ? 'rounded-xl p-2.5 bg-emerald-50 border-2 border-emerald-500 flex flex-row items-center gap-2.5'
                      : isWrong
                        ? 'rounded-xl p-2.5 bg-rose-50 border-2 border-rose-500 flex flex-row items-center gap-2.5'
                        : 'rounded-xl p-2.5 bg-stone-50 border border-stone-200 flex flex-row items-center gap-2.5';
                    return (
                      <View key={opt.id} className={cls} onClick={() => game.handleSelectAnswer(idx)}>
                        <View
                          className="w-9 h-9 rounded-lg border border-black/10 shrink-0"
                          style={{ backgroundColor: opt.hex }}
                        />
                        <View className="flex flex-col flex-1 overflow-hidden">
                          <Text className="text-sm font-bold text-stone-900 truncate">
                            {snapshot.currentQ?.type === 'A' && snapshot.currentQ.hideNames ? opt.code : opt.name}
                          </Text>
                          <Text className="text-xs text-stone-500">
                            {snapshot.currentQ?.type === 'A' && snapshot.currentQ.hideNames ? '盲测色号' : opt.code}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : (
              <View className="flex flex-col items-center gap-3">
                <View className="flex flex-row items-center gap-2">
                  <Text className="text-xs font-semibold text-stone-600">
                    {snapshot.currentQ.shadeCode} {snapshot.currentQ.shadeName} · {snapshot.currentQ.gridSize}×
                    {snapshot.currentQ.gridSize}
                  </Text>
                  <View className="px-2 py-0.5 rounded-full bg-amber-100">
                    <Text className="text-xs font-semibold text-amber-900">
                      {getMatrixDifficultyLabel(snapshot.currentQ.realDe)}
                    </Text>
                  </View>
                </View>

                <View className="w-full max-w-xs aspect-square p-2 rounded-2xl bg-stone-100 flex flex-wrap">
                  {Array.from({ length: snapshot.currentQ.gridSize * snapshot.currentQ.gridSize }).map((_, m) => {
                    const qB = snapshot.currentQ?.type === 'B' ? snapshot.currentQ : null;
                    if (!qB) return null;
                    const pct = `${(Math.floor(100000 / qB.gridSize) / 1000).toFixed(3)}%`;
                    const hl = game.answerHighlight;
                    const isReveal = Boolean(hl && m === qB.oddIndex);
                    const isWrong = Boolean(hl && m === hl.pickedIdx && !hl.isCorrect);
                    return (
                      <View key={m} className="p-1 box-border" style={{ width: pct, height: pct }}>
                        <View
                          className={
                            isReveal
                              ? 'w-full h-full rounded-lg border-2 border-amber-400 shadow-md'
                              : isWrong
                                ? 'w-full h-full rounded-lg border-2 border-stone-900 opacity-60'
                                : 'w-full h-full rounded-lg border border-black/10'
                          }
                          style={{ backgroundColor: m === qB.oddIndex ? qB.oddHex : qB.baseHex }}
                          onClick={() => game.handleSelectAnswer(m)}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            <View className="pt-2 border-t border-stone-100 h-9 flex items-center justify-center">
              {game.feedbackBanner ? (
                <Text
                  className={
                    game.feedbackBanner.isOk
                      ? 'text-xs font-bold text-emerald-700'
                      : 'text-xs font-bold text-rose-700'
                  }
                >
                  {game.feedbackBanner.text}
                </Text>
              ) : game.countdownBig > 0 ? (
                <Text className="text-base font-bold text-rose-600">最后 {game.countdownBig} 秒冲刺！</Text>
              ) : (
                <Text className="text-xs text-stone-400">
                  已答对 {snapshot.stats.totalCorrect} 题 · 最高连击 {snapshot.maxCombo}x
                </Text>
              )}
            </View>
          </View>
        </View>
      ) : null}

      {/* 3. RESULT 高定战报视图 */}
      {snapshot.screen === 'RESULT' && report ? (
        <ScrollView scrollY className="flex-1 w-full">
          <View className="px-4 pb-10 pt-2 flex flex-col gap-3">
            <View className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-sm">
              <View className="p-4 flex flex-col justify-between gap-4" style={{ backgroundColor: report.tierHex }}>
                <View className="flex flex-row items-center justify-between">
                  <Text className="text-xs font-semibold tracking-wider text-white/90">{report.kicker}</Text>
                  {report.isNewBest ? (
                    <View className="px-2.5 py-0.5 rounded-full bg-white/25">
                      <Text className="text-xs font-bold text-white">NEW BEST</Text>
                    </View>
                  ) : null}
                </View>
                <Text className="text-lg font-bold tracking-widest text-white">{report.tierEn}</Text>
              </View>

              <View className="p-4 flex flex-col gap-3">
                <View className="flex flex-row items-baseline justify-between">
                  <Text className="text-2xl font-bold text-stone-900">{report.tierName}</Text>
                  <View className="flex flex-row items-baseline gap-1">
                    <Text className="text-3xl font-bold text-rose-700">{report.score}</Text>
                    <Text className="text-xs text-stone-500">分</Text>
                  </View>
                </View>

                <View className="flex flex-col gap-0.5">
                  <Text className="text-xs text-stone-500">
                    {game.serverRankInfo?.myRank
                      ? `全服真实排名：第 ${game.serverRankInfo.myRank} 名（共 ${game.serverRankInfo.totalPlayers} 人参与）`
                      : report.subline}
                  </Text>
                  <Text className="text-xs font-semibold text-amber-700">{report.nextTierText}</Text>
                </View>

                {report.pkTarget ? (
                  <View
                    className={
                      report.score >= report.pkTarget.score
                        ? 'rounded-xl bg-emerald-50 border border-emerald-200 p-3'
                        : 'rounded-xl bg-rose-50 border border-rose-200 p-3'
                    }
                  >
                    <Text
                      className={
                        report.score >= report.pkTarget.score
                          ? 'text-xs font-bold text-emerald-800'
                          : 'text-xs font-bold text-rose-800'
                      }
                    >
                      {report.score > report.pkTarget.score
                        ? `同题 PK 胜出！反超对手 +${report.score - report.pkTarget.score} 分`
                        : report.score === report.pkTarget.score
                          ? `棋逢对手！与挑战者打成平手（${report.score} 分）`
                          : `惜败 ${report.pkTarget.score - report.score} 分（对手 ${report.pkTarget.score} 分），再来一局翻盘！`}
                    </Text>
                  </View>
                ) : null}

                <View className="rounded-xl bg-amber-50 border-l-4 border-amber-500 p-3 flex flex-col gap-1">
                  <View className="flex flex-row items-center justify-between">
                    <Text className="text-xs font-bold text-amber-900">
                      {game.aiReviewText ? 'AI 时尚主编毒舌诊断' : '色感实验室评语'}
                    </Text>
                    {game.aiReviewLoading ? (
                      <Text className="text-xs text-amber-700">主编正在审视你的错题…</Text>
                    ) : null}
                  </View>
                  <Text className="text-sm leading-5 text-stone-800">
                    {game.aiReviewText || report.quote}
                  </Text>
                </View>

                <View className="flex flex-col gap-2.5 pt-2 border-t border-stone-100">
                  {report.meters.map((m) => (
                    <View key={m.label} className="flex flex-col gap-1">
                      <View className="flex flex-row items-center justify-between">
                        <Text className="text-xs text-stone-600">{m.label}</Text>
                        <Text className="text-xs font-bold text-stone-900">{m.valText}</Text>
                      </View>
                      <View className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                        <View
                          className="h-full rounded-full bg-rose-700"
                          style={{ width: `${Math.max(4, Math.min(100, m.pct))}%` }}
                        />
                      </View>
                    </View>
                  ))}
                  <Text className="text-xs text-stone-500 pt-1">{report.summary}</Text>
                </View>

                {report.mistakes.length > 0 ? (
                  <View className="flex flex-col gap-2 pt-2 border-t border-stone-100">
                    <Text className="text-xs font-bold text-stone-800">本局失误复盘</Text>
                    {report.mistakes.map((mk, i) => (
                      <View
                        key={`${mk.label}-${i}`}
                        className="rounded-xl bg-stone-50 px-3 py-2 flex flex-row items-center justify-between gap-2"
                      >
                        <View className="flex flex-row items-center gap-1.5 flex-1 overflow-hidden">
                          <View className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: mk.hexA }} />
                          <View className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: mk.hexB }} />
                          <Text className="text-xs text-stone-800 truncate">{mk.label}</Text>
                        </View>
                        <Text className="text-xs text-stone-500 shrink-0">{mk.tagText}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {game.topFailShades.length > 0 ? (
                  <View className="rounded-xl bg-rose-50 px-3 py-2.5 flex flex-col gap-1">
                    <Text className="text-xs font-bold text-rose-900">全网最易翻车色号 TOP</Text>
                    {game.topFailShades.slice(0, 2).map((item) => {
                      const shade = LIPSTICK_SHADES.find((s) => s.id === item.shadeId);
                      return (
                        <Text key={item.shadeId} className="text-xs text-rose-800">
                          · {shade ? `${shade.code} ${shade.name}` : item.shadeId}：全网 {item.failRatePct}% 翻车（易混「
                          {item.confusedName}」）
                        </Text>
                      );
                    })}
                  </View>
                ) : null}

                {report.pkCode ? (
                  <View
                    className="rounded-xl bg-amber-50 border border-dashed border-amber-400 p-3 flex flex-col items-center gap-1"
                    onClick={() => void game.copyPkCodeText(report.pkCode, report.score, report.tierName)}
                  >
                    <Text className="text-xs text-stone-500">点击复制 6 位同题挑战码，发评论区或好友 PK</Text>
                    <Text className="text-2xl font-bold tracking-widest text-stone-900">{report.pkCode}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View className="flex flex-col gap-2.5">
              <View className="flex flex-row gap-2.5">
                <View
                  className="flex-1 py-3 rounded-xl bg-rose-700 flex items-center justify-center"
                  onClick={() => void handleSavePoster()}
                >
                  <Text className="text-sm font-bold text-white">
                    {savingPoster ? '海报生成中…' : '保存 3:4 战绩图'}
                  </Text>
                </View>
                <UiButton
                  openType="share"
                  className="flex-1 py-3 rounded-xl bg-stone-900 text-sm font-bold text-white leading-none flex items-center justify-center m-0"
                >
                  转发好友同题 PK
                </UiButton>
              </View>

              <View className="flex flex-row gap-2.5">
                <View
                  className="flex-1 py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
                  onClick={() =>
                    game.startGame(report.mode === 'daily' ? 'daily' : 'endless', {
                      family: report.family,
                    })
                  }
                >
                  <Text className="text-sm font-semibold text-stone-800">再来一局</Text>
                </View>
                <View
                  className="flex-1 py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
                  onClick={() => openLeaderboardModal(report.mode === 'daily' ? 'daily' : 'all')}
                >
                  <Text className="text-sm font-semibold text-stone-800">全服榜单</Text>
                </View>
                <View
                  className="flex-1 py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center"
                  onClick={game.quitToHome}
                >
                  <Text className="text-sm font-semibold text-stone-800">回首页</Text>
                </View>
              </View>
            </View>

            <View className="fixed left-full top-0 w-72 h-96 opacity-0 pointer-events-none">
              <Canvas
                id="result-poster-canvas"
                canvasId="result-poster-canvas"
                type="2d"
                className="w-full h-full"
              />
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* 4. 弹层 A：60 支口红图鉴 */}
      {collectionOpen ? (
        <View className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
          <View className="w-full max-h-screen bg-amber-50 rounded-t-2xl p-4 flex flex-col gap-3">
            <View className="flex flex-row items-center justify-between">
              <View className="flex flex-col">
                <Text className="text-base font-bold text-stone-900">60 支高定口红图鉴</Text>
                <Text className="text-xs text-stone-500">
                  已点亮 {profile.unlockedShades.length} / {game.totalShadesCount} 支（答对试色题自动解锁）
                </Text>
              </View>
              <View
                className="px-3 py-1 rounded-full bg-white border border-stone-200"
                onClick={() => setCollectionOpen(false)}
              >
                <Text className="text-xs text-stone-700">关闭</Text>
              </View>
            </View>

            {collectionSelectedShade ? (
              <View className="rounded-xl bg-white border border-stone-200 p-3 flex flex-row items-center gap-3">
                <View
                  className="w-12 h-12 rounded-xl border border-black/10 shrink-0"
                  style={{ backgroundColor: collectionSelectedShade.hex }}
                />
                <View className="flex flex-col">
                  <Text className="text-sm font-bold text-stone-900">
                    {collectionSelectedShade.code} {collectionSelectedShade.name}
                  </Text>
                  <Text className="text-xs text-stone-500">
                    {FINISH_LABELS[collectionSelectedShade.finish]} · {collectionSelectedShade.tag}
                  </Text>
                </View>
              </View>
            ) : null}

            <ScrollView scrollY className="h-96 w-full">
              <View className="flex flex-col gap-3 pb-4">
                {SHADE_FAMILIES.slice(1).map((fam) => {
                  const list = getShadesByFamily(fam.key);
                  const unlockedInFam = list.filter((s) => profile.unlockedShades.includes(s.id)).length;
                  return (
                    <View key={fam.key} className="flex flex-col gap-1.5">
                      <View className="flex flex-row items-center justify-between">
                        <Text className="text-xs font-bold text-stone-700">{fam.label}</Text>
                        <Text className="text-xs text-stone-400">
                          {unlockedInFam} / {list.length}
                        </Text>
                      </View>
                      <View className="grid grid-cols-5 gap-1.5">
                        {list.map((s) => {
                          const unlocked = profile.unlockedShades.includes(s.id);
                          return (
                            <View
                              key={s.id}
                              className={
                                unlocked
                                  ? 'rounded-lg bg-white p-1.5 border border-stone-200 flex flex-col items-center gap-1'
                                  : 'rounded-lg bg-stone-200/70 p-1.5 flex flex-col items-center gap-1 opacity-55'
                              }
                              onClick={() => {
                                if (unlocked) setCollectionSelectedId(s.id);
                              }}
                            >
                              <View
                                className="w-full h-6 rounded-md"
                                style={{ backgroundColor: unlocked ? s.hex : '#B8B0A8' }}
                              />
                              <Text className="text-xs text-stone-700 truncate w-full text-center">
                                {unlocked ? s.name : '待点亮'}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        </View>
      ) : null}

      {/* 5. 弹层 B：输入 6 位同题挑战码 PK */}
      {pkModalOpen ? (
        <View className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-6">
          <View className="w-full rounded-2xl bg-white p-5 flex flex-col gap-3">
            <Text className="text-base font-bold text-stone-900">输入好友 6 位同题挑战码</Text>
            <Text className="text-xs text-stone-500">双方进入 100% 相同口红色号与题序，30 秒正面交锋！</Text>
            <UiInput
              className="w-full px-3 py-2.5 rounded-xl bg-stone-100 text-base font-bold tracking-widest text-stone-900"
              placeholder="例如：3K9M2P"
              maxlength={8}
              value={pkInput}
              onInput={(e) => setPkInput(e.detail.value)}
            />
            {pkInputError ? <Text className="text-xs text-rose-600">{pkInputError}</Text> : null}
            <View className="flex flex-row gap-2.5 pt-1">
              <View
                className="flex-1 py-2.5 rounded-xl bg-stone-100 flex items-center justify-center"
                onClick={() => setPkModalOpen(false)}
              >
                <Text className="text-sm text-stone-600">取消</Text>
              </View>
              <View
                className="flex-1 py-2.5 rounded-xl bg-rose-700 flex items-center justify-center"
                onClick={() => void handleSubmitPkModal()}
              >
                <Text className="text-sm font-bold text-white">立即迎战</Text>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* 6. 弹层 C：全服日榜 / 总榜 */}
      {rankModalOpen ? (
        <View className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center">
          <View className="w-full bg-amber-50 rounded-t-2xl p-4 flex flex-col gap-3">
            <View className="flex flex-row items-center justify-between">
              <Text className="text-base font-bold text-stone-900">全服色感排行榜</Text>
              <View
                className="px-3 py-1 rounded-full bg-white border border-stone-200"
                onClick={() => setRankModalOpen(false)}
              >
                <Text className="text-xs text-stone-700">关闭</Text>
              </View>
            </View>

            <View className="flex flex-row gap-2">
              <View
                className={
                  rankBoard === 'daily'
                    ? 'flex-1 py-2 rounded-xl bg-stone-900 flex items-center justify-center'
                    : 'flex-1 py-2 rounded-xl bg-white border border-stone-200 flex items-center justify-center'
                }
                onClick={() => openLeaderboardModal('daily')}
              >
                <Text className={rankBoard === 'daily' ? 'text-xs font-bold text-white' : 'text-xs text-stone-700'}>
                  今日同题榜 ({dateBadge})
                </Text>
              </View>
              <View
                className={
                  rankBoard === 'all'
                    ? 'flex-1 py-2 rounded-xl bg-stone-900 flex items-center justify-center'
                    : 'flex-1 py-2 rounded-xl bg-white border border-stone-200 flex items-center justify-center'
                }
                onClick={() => openLeaderboardModal('all')}
              >
                <Text className={rankBoard === 'all' ? 'text-xs font-bold text-white' : 'text-xs text-stone-700'}>
                  全色系总榜
                </Text>
              </View>
            </View>

            <ScrollView scrollY className="h-80 w-full">
              {game.leaderboardLoading ? (
                <View className="py-12 flex items-center justify-center">
                  <Text className="text-xs text-stone-500">正在加载全服榜单…</Text>
                </View>
              ) : !game.leaderboard || game.leaderboard.list.length === 0 ? (
                <View className="py-12 flex items-center justify-center">
                  <Text className="text-xs text-stone-500">榜单虚位以待，快开一局拿下榜首！</Text>
                </View>
              ) : (
                <View className="flex flex-col gap-2 pb-4">
                  {game.leaderboard.list.map((row) => (
                    <View
                      key={`${row.rank}-${row.playerId}`}
                      className="rounded-xl bg-white border border-stone-200 px-3.5 py-2.5 flex flex-row items-center justify-between"
                    >
                      <View className="flex flex-row items-center gap-3">
                        <Text
                          className={
                            row.rank <= 3
                              ? 'text-sm font-bold text-rose-700 w-6 text-center'
                              : 'text-sm font-semibold text-stone-500 w-6 text-center'
                          }
                        >
                          {row.rank}
                        </Text>
                        <View className="flex flex-col">
                          <Text className="text-sm font-semibold text-stone-900">{row.nickname}</Text>
                          <Text className="text-xs text-stone-400">最高连击 {row.maxCombo}x</Text>
                        </View>
                      </View>
                      <Text className="text-sm font-bold text-stone-900">{row.score} 分</Text>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      ) : null}
    </View>
  );
}
