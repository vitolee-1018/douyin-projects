/**
 * 《30秒口红色感挑战》兴趣卡落地页主视图
 * - 单向数据流：全部状态由 useColorGame 驱动，视图层严禁直接修改核心数据
 * - 样式约束：标准 TailwindCSS 类名，h-screen 全屏容器链 + 多端安全区适配
 * - Canvas 约束：试色画布统一走 useCanvas2D（条件画布按需初始化并清理陈旧引用，等比 DPR 锐化）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Canvas, ScrollView } from '@tarojs/components';
import { useShareAppMessage } from '@tarojs/taro';
import { CustomNavSpace } from '@/components/custom-nav-space';
import { UiButton } from '@/components/ui/button';
import { useCustomNavLayout } from '@/hooks/use-custom-nav-layout';
import { useCanvas2D } from '@/lib/canvas-game';
import { useColorGame } from '@/hooks/use-color-game';
import { useSwatchAnimation } from '@/hooks/use-swatch-animation';
import './index.scss';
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

const MATRIX_GRID_COLS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

const COMPACT_METER_LABELS = ['鉴色准确', '微差辨析', '一眼秒答'] as const;

export default function IndexPage() {
  const game = useColorGame(AUDIO_SOURCES);
  const { snapshot, profile, selectedFamily } = game;
  const navLayout = useCustomNavLayout();
  const modalPaddingTopStyle = useMemo(
    () => ({ paddingTop: `${Math.max(navLayout.paddingTop + 12, 88)}px` }),
    [navLayout.paddingTop],
  );
  const safeBottomStyle = useMemo(
    () => ({ paddingBottom: 'calc(env(safe-area-inset-bottom) + 20px)' }),
    [],
  );

  const [previewShade, setPreviewShade] = useState<LipstickShade>(LIPSTICK_SHADES[0]);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [collectionSelectedId, setCollectionSelectedId] = useState<string | null>(null);
  const [rankModalOpen, setRankModalOpen] = useState(false);
  const [rankBoard, setRankBoard] = useState<'daily' | 'all'>('daily');
  const [aiReviewExpanded, setAiReviewExpanded] = useState(false);

  // 每局重新结算时重置点评展开状态，确保结算页首屏保持紧凑
  useEffect(() => {
    setAiReviewExpanded(false);
  }, [snapshot.runId]);

  const dateKey = useMemo(() => getBeijingDateKey(), []);
  const dateBadge = useMemo(() => formatDateBadge(dateKey), [dateKey]);

  const {
    initCanvas: initHomeCanvas,
    resetCanvas: resetHomeCanvas,
    canvasReady: homeCanvasReady,
    canvasEpoch: homeCanvasEpoch,
    canvasInitFailed: homeCanvasFailed,
    canvasRectRef: homeRectRef,
    ctxRef: homeCtxRef,
  } = useCanvas2D({
    canvasId: 'home-swatch-canvas',
    logicalWidth: 320,
    logicalHeight: 140,
    autoInit: true,
  });

  const {
    initCanvas: initPlayCanvas,
    resetCanvas: resetPlayCanvas,
    canvasReady: playCanvasReady,
    canvasEpoch: playCanvasEpoch,
    canvasInitFailed: playCanvasFailed,
    canvasRectRef: playRectRef,
    ctxRef: playCtxRef,
  } = useCanvas2D({
    canvasId: 'play-swatch-canvas',
    logicalWidth: 320,
    logicalHeight: 140,
    autoInit: false,
  });

  const isPlayingView =
    (snapshot.screen === 'PLAYING' || snapshot.screen === 'FEEDBACK_BRIEF') && Boolean(snapshot.currentQ);
  const isPlayingTypeA = isPlayingView && snapshot.currentQ?.type === 'A';
  const prevHomeMountedRef = useRef<boolean>(true);
  const prevPlayTypeARef = useRef<boolean>(false);

  // HOME 条件挂载管理：仅在切回 HOME 时重新初始化，离开 HOME 时重置引用
  useEffect(() => {
    const isHome = snapshot.screen === 'HOME';
    if (isHome && !prevHomeMountedRef.current) {
      initHomeCanvas();
    } else if (!isHome && prevHomeMountedRef.current) {
      resetHomeCanvas();
    }
    prevHomeMountedRef.current = isHome;
  }, [snapshot.screen, initHomeCanvas, resetHomeCanvas]);

  useSwatchAnimation({
    enabled: snapshot.screen === 'HOME',
    canvasReady: homeCanvasReady,
    canvasEpoch: homeCanvasEpoch,
    ctxRef: homeCtxRef,
    rectRef: homeRectRef,
    shade: previewShade,
    seedVal: Number(previewShade.id),
    triggerKey: previewShade.id,
  });

  // PLAYING 题型 A 条件挂载管理：仅在 false -> true 时初始化，切离时重置避免旧节点陈旧绘制
  useEffect(() => {
    if (isPlayingTypeA && !prevPlayTypeARef.current) {
      initPlayCanvas();
    } else if (!isPlayingTypeA && prevPlayTypeARef.current) {
      resetPlayCanvas();
    }
    prevPlayTypeARef.current = isPlayingTypeA;
  }, [isPlayingTypeA, initPlayCanvas, resetPlayCanvas]);

  const playingTypeAShade = isPlayingTypeA && snapshot.currentQ?.type === 'A' ? snapshot.currentQ.target : null;
  const playingTypeASeed = isPlayingTypeA && snapshot.currentQ?.type === 'A' ? snapshot.currentQ.seedVal : 101;
  const playingQuestionKey = `${snapshot.runId}-${snapshot.qNum}`;

  useSwatchAnimation({
    enabled: isPlayingTypeA,
    canvasReady: playCanvasReady,
    canvasEpoch: playCanvasEpoch,
    ctxRef: playCtxRef,
    rectRef: playRectRef,
    shade: playingTypeAShade,
    seedVal: playingTypeASeed,
    triggerKey: playingQuestionKey,
  });

  useShareAppMessage(() => {
    const rep = snapshot.lastReport;
    if (rep) {
      const shareName = encodeURIComponent(profile.nickname || '好友');
      const shareTier = encodeURIComponent(rep.tierName);
      const shareFamily = encodeURIComponent(rep.family);
      return {
        title: `30秒口红色感挑战我拿了${rep.score}分（${rep.tierName}），敢来和我一决高下吗？`,
        path: `/pages/index/index?pkSeed=${rep.seed}&pkScore=${rep.score}&pkName=${shareName}&pkTier=${shareTier}&pkFamily=${shareFamily}`,
      };
    }
    return {
      title: '30秒口红色感挑战！测测你是人间潘通还是直男审美？',
      path: '/pages/index/index',
    };
  });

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

  return (
    <View className="h-screen w-full overflow-hidden bg-amber-50 text-stone-900 flex flex-col">
      <CustomNavSpace />

      {/* 1. HOME 首页视图 */}
      {snapshot.screen === 'HOME' ? (
        <ScrollView scrollY className="flex-1 min-h-0 w-full">
          <View className="px-4 pt-2 flex flex-col gap-3.5" style={safeBottomStyle}>
            <View className="flex flex-col gap-3">
              <View className="flex flex-row items-center justify-between">
                <View className="flex flex-col">
                  <Text className="text-xs font-semibold tracking-widest text-stone-500">
                    PANTONE LAB · {dateKey.slice(0, 4)}.{dateBadge}
                  </Text>
                  <Text className="text-xl font-bold text-stone-900 mt-0.5">30秒口红色感挑战</Text>
                </View>
                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className={
                    profile.soundEnabled
                      ? 'px-3 py-1.5 rounded-full bg-white border border-stone-200 shadow-sm shrink-0 cc-pressable'
                      : 'px-3 py-1.5 rounded-full bg-stone-200 border border-stone-300 shrink-0 cc-pressable'
                  }
                  onClick={game.toggleSound}
                >
                  <Text
                    className={
                      profile.soundEnabled
                        ? 'text-xs font-medium text-stone-800'
                        : 'text-xs font-medium text-stone-500'
                    }
                  >
                    {profile.soundEnabled ? '音效开' : '音效关'}
                  </Text>
                </View>
              </View>

              {game.warmupBanner ? (
                <View className="rounded-xl bg-rose-950 px-3.5 py-2.5 flex flex-row items-center justify-between">
                  <View className="flex flex-col flex-1 pr-2">
                    <Text className="text-xs text-amber-200 font-semibold">
                      热身战绩：{game.warmupBanner.correctCount}/{game.warmupBanner.totalSteps} ·{' '}
                      {game.warmupBanner.previewTitle}
                    </Text>
                    <Text className="text-xs text-rose-100 mt-0.5">热身完成，马上开始 30 秒挑战</Text>
                  </View>
                  <View
                    className="px-3 py-1.5 rounded-lg bg-amber-300 shrink-0"
                    onClick={() => game.startGame('endless')}
                  >
                    <Text className="text-xs font-bold text-stone-900">开始挑战</Text>
                  </View>
                </View>
              ) : null}

              {game.pendingPk ? (
                <View className="rounded-xl bg-amber-100 border border-amber-300 px-3.5 py-3 flex flex-row items-center justify-between">
                  <View className="flex flex-col flex-1 pr-2">
                    <Text className="text-xs font-bold text-amber-900">
                      收到好友挑战 · 目标 {game.pendingPk.score} 分
                    </Text>
                    <Text className="text-xs text-amber-800 mt-0.5">
                      {game.pendingPk.challengerNickname ? `来自「${game.pendingPk.challengerNickname}」 · ` : ''}
                      30 秒，和好友一决高下
                    </Text>
                  </View>
                  <View className="px-3 py-1.5 rounded-lg bg-rose-700 shrink-0" onClick={game.acceptSharePk}>
                    <Text className="text-xs font-bold text-white">迎战</Text>
                  </View>
                </View>
              ) : null}

              <View className="rounded-2xl bg-white border border-stone-200 p-4 shadow-sm flex flex-col gap-3">
                <View className="flex flex-row items-center justify-between gap-2">
                  <Text className="text-xs font-semibold text-stone-500 shrink-0">试色预览</Text>
                  <Text key={previewShade.id} className="text-xs font-medium text-rose-700 truncate cc-shade-title-enter">
                    {previewShade.name} · {FINISH_LABELS[previewShade.finish]}
                  </Text>
                </View>

                <View className="w-full h-36 rounded-xl overflow-hidden bg-orange-50 relative flex items-center justify-center">
                  <Canvas
                    id="home-swatch-canvas"
                    canvasId="home-swatch-canvas"
                    type="2d"
                    className="w-full h-full block"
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
                    <Text key={previewShade.id} className="text-xs text-amber-100 cc-shade-title-enter">
                      {FINISH_LABELS[previewShade.finish]}
                    </Text>
                  </View>
                </View>

                <View className="flex flex-row items-center justify-between gap-2">
                  <View className="flex flex-row items-center gap-2.5 py-0.5">
                    {familyShadesPreview.map((s) => {
                      const active = s.id === previewShade.id;
                      return (
                        <View
                          key={s.id}
                          hoverClass="cc-pressable--pressed"
                          hoverStartTime={15}
                          hoverStayTime={100}
                          className={
                            active
                              ? 'w-6 h-6 rounded-full border border-stone-900 cc-swatch-dot cc-swatch-dot--active'
                              : 'w-6 h-6 rounded-full border border-stone-300 cc-swatch-dot'
                          }
                          style={{ backgroundColor: s.hex }}
                          onClick={() => {
                            game.playTapFeedback();
                            setPreviewShade(s);
                          }}
                        />
                      );
                    })}
                  </View>
                  <Text key={`tag-${previewShade.id}`} className="text-xs text-stone-400 truncate cc-shade-title-enter">
                    {previewShade.tag}
                  </Text>
                </View>

                <View className="pt-1 border-t border-stone-100 flex flex-col gap-2">
                  <View className="flex flex-row items-center justify-between">
                    <Text className="text-xs font-medium text-stone-600">选择色系</Text>
                    <Text className="text-xs text-stone-400">
                      {selectedFamily === 'all' ? '全色系 · 计入榜单' : '单色系练习'}
                    </Text>
                  </View>
                  <View className="flex flex-row flex-wrap gap-1.5">
                    {SHADE_FAMILIES.map((fam) => {
                      const active = selectedFamily === fam.key;
                      return (
                        <View
                          key={fam.key}
                          hoverClass="cc-family-chip--pressed"
                          hoverStartTime={15}
                          hoverStayTime={100}
                          className={
                            active
                              ? 'px-2.5 py-1 rounded-full bg-stone-900 shadow-sm flex flex-row items-center gap-1 cc-family-chip'
                              : 'px-2.5 py-1 rounded-full bg-stone-100 flex flex-row items-center gap-1 cc-family-chip'
                          }
                          onClick={() => {
                            game.playTapFeedback();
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
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="w-full py-3.5 rounded-xl bg-rose-700 shadow-sm flex items-center justify-center cc-pressable"
                  onClick={() => game.startGame('endless')}
                >
                  <Text className="text-base font-bold text-white">开始 30 秒挑战</Text>
                </View>

                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="w-full py-3 rounded-xl bg-white border border-stone-200 flex items-center justify-center cc-pressable"
                  onClick={() => game.startGame('daily')}
                >
                  <Text className="text-sm font-semibold text-stone-800">每日挑战 · {dateBadge}</Text>
                </View>
              </View>

              <View className="rounded-2xl bg-white border border-stone-200 p-3.5 flex flex-col gap-3">
                <View className="flex flex-row items-center justify-between gap-2">
                  <Text className="text-xs font-semibold text-stone-800 truncate">
                    {profile.bestScore > 0
                      ? `历史最佳：${profile.bestScore} 分（${profile.bestTierName || bestTier.name}）`
                      : '暂无成绩 · 快来测测你的色感'}
                  </Text>
                  <Text className="text-xs text-stone-400 shrink-0">已玩 {profile.totalGames} 局</Text>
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
                    ? `距离「${nextTierForHome.name}」还差 ${Math.max(0, nextTierForHome.minScore - profile.bestScore)} 分`
                    : '已登顶最高段位 · 传说级四色视者'}
                </Text>

                <View className="flex flex-row gap-2 pt-1 border-t border-stone-100">
                  <View
                    hoverClass="cc-pressable--pressed"
                    hoverStartTime={15}
                    hoverStayTime={100}
                    className="flex-1 py-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center cc-pressable"
                    onClick={() => {
                      setCollectionSelectedId(profile.unlockedShades[0] || null);
                      setCollectionOpen(true);
                    }}
                  >
                    <Text className="text-xs font-semibold text-amber-900">
                      唇色图鉴 ({profile.unlockedShades.length}/{game.totalShadesCount})
                    </Text>
                  </View>
                  <View
                    hoverClass="cc-pressable--pressed"
                    hoverStartTime={15}
                    hoverStayTime={100}
                    className="flex-1 py-2.5 rounded-xl bg-stone-100 flex items-center justify-center cc-pressable"
                    onClick={() => openLeaderboardModal('daily')}
                  >
                    <Text className="text-xs font-semibold text-stone-800">全服榜单</Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* 2. PLAYING / FEEDBACK_BRIEF 30s 实时对局视图（兼容小屏滚动与超长屏均衡布局） */}
      {isPlayingView && snapshot.currentQ ? (
        <ScrollView scrollY className="flex-1 min-h-0 w-full">
          <View className="px-4 pt-2 flex flex-col gap-3.5" style={safeBottomStyle}>
            <View className="flex flex-col gap-3">
              <View className="flex flex-row items-center justify-between">
                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="px-3 py-1 rounded-full bg-white border border-stone-200 cc-pressable"
                  onClick={game.quitToHome}
                >
                  <Text className="text-xs text-stone-600">退出</Text>
                </View>
                <View className="flex flex-row items-center gap-2">
                  {snapshot.combo >= 10 ? (
                    <View className="px-2.5 py-0.5 rounded-full bg-amber-300 border border-amber-400 cc-fever-badge">
                      <Text className="text-xs font-bold text-stone-900">第 {snapshot.qNum} 题 · FEVER</Text>
                    </View>
                  ) : (
                    <Text className="text-xs font-semibold text-stone-600">第 {snapshot.qNum} 题</Text>
                  )}
                  <View
                    hoverClass="cc-pressable--pressed"
                    hoverStartTime={15}
                    hoverStayTime={100}
                    className={
                      profile.soundEnabled
                        ? 'px-2.5 py-1 rounded-full bg-white border border-stone-200 cc-pressable'
                        : 'px-2.5 py-1 rounded-full bg-stone-200 border border-stone-300 cc-pressable'
                    }
                    onClick={game.toggleSound}
                  >
                    <Text
                      className={
                        profile.soundEnabled
                          ? 'text-xs font-medium text-stone-700'
                          : 'text-xs font-medium text-stone-500'
                      }
                    >
                      {profile.soundEnabled ? '音效开' : '音效关'}
                    </Text>
                  </View>
                </View>
              </View>

              <View className="rounded-2xl bg-white border border-stone-200 p-3 flex flex-col gap-2">
                <View className="flex flex-row items-end justify-between">
                  <View className="flex flex-row items-baseline gap-2">
                    <Text
                      key={snapshot.score}
                      className={
                        snapshot.score > 0
                          ? 'text-2xl font-bold text-rose-700 cc-score-pop'
                          : 'text-2xl font-bold text-rose-700'
                      }
                    >
                      {snapshot.score}
                    </Text>
                    <Text className="text-xs text-stone-400">分</Text>
                    {snapshot.combo >= 2 ? (
                      <View
                        key={snapshot.combo}
                        className={
                          snapshot.combo >= 10
                            ? 'px-2 py-0.5 rounded-full bg-amber-400 cc-combo-pop cc-fever-badge'
                            : 'px-2 py-0.5 rounded-full bg-rose-100 cc-combo-pop'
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

                  <View className="relative flex flex-row items-center justify-end">
                    {game.timeDelta ? (
                      <View
                        key={game.timeDelta.seq}
                        className="absolute right-full mr-1.5 top-0.5 whitespace-nowrap cc-time-delta"
                      >
                        <Text
                          className={
                            game.timeDelta.isGain
                              ? snapshot.combo >= 10
                                ? 'text-xs font-bold text-amber-600'
                                : 'text-xs font-bold text-emerald-600'
                              : 'text-xs font-bold text-rose-600'
                          }
                        >
                          {game.timeDelta.text}
                        </Text>
                      </View>
                    ) : null}
                    <Text
                      className={
                        game.countdownBig > 0
                          ? 'text-lg font-bold text-rose-600 cc-countdown-pulse'
                          : snapshot.timeLeft <= 5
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
                      game.countdownBig > 0
                        ? 'h-full rounded-full bg-rose-600 cc-timer-fill cc-timer-urgent'
                        : snapshot.timeLeft <= 5
                          ? 'h-full rounded-full bg-rose-600 cc-timer-fill'
                          : snapshot.timeLeft <= 10
                            ? 'h-full rounded-full bg-amber-500 cc-timer-fill'
                            : 'h-full rounded-full bg-stone-900 cc-timer-fill'
                    }
                    style={{ width: `${Math.max(0, Math.min(100, (snapshot.timeLeft / TIME_INIT) * 100)).toFixed(1)}%` }}
                  />
                </View>

                {snapshot.pkTarget ? (
                  <View className="flex flex-row items-center justify-between pt-0.5">
                    <Text className="text-xs text-stone-500">好友目标分：{snapshot.pkTarget.score} 分</Text>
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
                    ? snapshot.combo >= 10
                      ? 'rounded-2xl bg-white border-2 border-amber-400 p-4 shadow-sm flex flex-col gap-4 relative cc-play-card cc-fever-glow cc-fever-hit'
                      : 'rounded-2xl bg-white border-2 border-emerald-400 p-4 shadow-sm flex flex-col gap-4 relative cc-play-card'
                    : game.flashKind === 'err'
                      ? 'rounded-2xl bg-white border-2 border-rose-500 p-4 shadow-sm flex flex-col gap-4 relative cc-play-card'
                      : snapshot.combo >= 10
                        ? 'rounded-2xl bg-white border-2 border-amber-400 p-4 shadow-sm flex flex-col gap-4 relative cc-play-card cc-fever-glow'
                        : 'rounded-2xl bg-white border-2 border-stone-200 p-4 shadow-sm flex flex-col gap-4 relative cc-play-card'
                }
              >
                <View key={`qhead-${playingQuestionKey}`} className="flex flex-col gap-1 cc-question-enter">
                  <View className="flex flex-row items-center justify-between">
                    <View className="px-2.5 py-0.5 rounded-full bg-stone-100">
                      <Text className="text-xs font-semibold text-stone-700">
                        {snapshot.currentQ.type === 'A' ? '口红试色鉴色' : '姐妹色微差找不同'}
                      </Text>
                    </View>
                    {game.newlyUnlocked ? (
                      <View className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 cc-unlock-badge">
                        <Text className="text-xs font-bold text-amber-900">NEW · 已收录 {game.newlyUnlocked.name}</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text className="text-base font-bold text-stone-900 mt-1">
                    {snapshot.currentQ.type === 'A'
                      ? snapshot.currentQ.hideNames
                        ? '盲测模式，凭眼力选出对应色号'
                        : '选出对应的口红色号'
                      : `找出「${snapshot.currentQ.shadeName}」中唯一不同的一支`}
                  </Text>
                </View>

                {snapshot.currentQ.type === 'A' ? (
                  <View className="flex flex-col gap-3.5">
                    <View className="w-full h-36 rounded-xl overflow-hidden bg-orange-50 relative flex items-center justify-center">
                      <Canvas
                        id="play-swatch-canvas"
                        canvasId="play-swatch-canvas"
                        type="2d"
                        className="w-full h-full block"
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

                    <View key={`opts-a-${playingQuestionKey}`} className="grid grid-cols-2 gap-2.5 cc-options-enter">
                      {snapshot.currentQ.options.map((opt, idx) => {
                        const hl = game.answerHighlight;
                        const isReveal = Boolean(hl && idx === hl.correctIdx);
                        const isWrong = Boolean(hl && idx === hl.pickedIdx && !hl.isCorrect);
                        const isFeverCorrect = isReveal && snapshot.combo >= 10 && hl?.isCorrect;
                        const cls = isReveal
                          ? isFeverCorrect
                            ? 'rounded-xl p-2.5 bg-amber-50 border-2 border-amber-400 flex flex-row items-center gap-2.5 cc-option cc-option--correct-gold'
                            : 'rounded-xl p-2.5 bg-emerald-50 border-2 border-emerald-500 flex flex-row items-center gap-2.5 cc-option cc-option--correct'
                          : isWrong
                            ? 'rounded-xl p-2.5 bg-rose-50 border-2 border-rose-500 flex flex-row items-center gap-2.5 cc-option cc-option--wrong'
                            : 'rounded-xl p-2.5 bg-stone-50 border-2 border-stone-200 flex flex-row items-center gap-2.5 cc-option';
                        return (
                          <View
                            key={opt.id}
                            hoverClass={hl ? 'none' : 'cc-option--pressed'}
                            hoverStartTime={15}
                            hoverStayTime={110}
                            className={cls}
                            onClick={() => game.handleSelectAnswer(idx)}
                          >
                            <View
                              className="w-9 h-9 rounded-lg border border-black/10 shrink-0"
                              style={{ backgroundColor: opt.hex }}
                            />
                            <View className="flex flex-col flex-1 overflow-hidden">
                              <Text className="text-sm font-bold text-stone-900 truncate">
                                {snapshot.currentQ?.type === 'A' && snapshot.currentQ.hideNames ? '盲测色号' : opt.name}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : (
                  <View key={`opts-b-${playingQuestionKey}`} className="flex flex-col items-center gap-3 cc-options-enter">
                    <View className="flex flex-row items-center gap-2">
                      <Text className="text-xs font-semibold text-stone-600">
                        {snapshot.currentQ.shadeName} · {snapshot.currentQ.gridSize}×
                        {snapshot.currentQ.gridSize}
                      </Text>
                      <View className="px-2 py-0.5 rounded-full bg-amber-100">
                        <Text className="text-xs font-semibold text-amber-900">
                          {getMatrixDifficultyLabel(snapshot.currentQ.realDe)}
                        </Text>
                      </View>
                    </View>

                    <View
                      className={`w-full max-w-xs p-2 rounded-2xl bg-stone-100 grid gap-1.5 ${
                        MATRIX_GRID_COLS[snapshot.currentQ.gridSize] || 'grid-cols-3'
                      }`}
                    >
                      {Array.from({ length: snapshot.currentQ.gridSize * snapshot.currentQ.gridSize }).map((_, m) => {
                        const qB = snapshot.currentQ?.type === 'B' ? snapshot.currentQ : null;
                        if (!qB) return null;
                        const hl = game.answerHighlight;
                        const isReveal = Boolean(hl && m === qB.oddIndex);
                        const isWrong = Boolean(hl && m === hl.pickedIdx && !hl.isCorrect);
                        return (
                          <View
                            key={m}
                            hoverClass={hl ? 'none' : 'cc-matrix-cell--pressed'}
                            hoverStartTime={15}
                            hoverStayTime={110}
                            className={
                              isReveal
                                ? 'w-full aspect-square rounded-lg border-2 border-amber-400 shadow-md cc-matrix-cell cc-matrix-cell--correct'
                                : isWrong
                                  ? 'w-full aspect-square rounded-lg border-2 border-stone-900 opacity-70 cc-matrix-cell cc-matrix-cell--wrong'
                                  : 'w-full aspect-square rounded-lg border border-black/10 cc-matrix-cell'
                            }
                            style={{ backgroundColor: m === qB.oddIndex ? qB.oddHex : qB.baseHex }}
                            onClick={() => game.handleSelectAnswer(m)}
                          />
                        );
                      })}
                    </View>
                  </View>
                )}

                <View className="pt-2 border-t border-stone-100 h-9 flex items-center justify-center overflow-hidden">
                  {game.feedbackBanner ? (
                    <Text
                      key={`fb-${playingQuestionKey}-${game.feedbackBanner.text}`}
                      className={
                        game.feedbackBanner.isOk
                          ? snapshot.combo >= 10
                            ? 'text-xs font-bold cc-feedback-banner cc-feedback--gold'
                            : 'text-xs font-bold cc-feedback-banner cc-feedback--success'
                          : 'text-xs font-bold cc-feedback-banner cc-feedback--error'
                      }
                    >
                      {game.feedbackBanner.text}
                    </Text>
                  ) : game.countdownBig > 0 ? (
                    <Text key={`cd-${game.countdownBig}`} className="text-base font-bold text-rose-600 cc-countdown-pulse">
                      最后 {game.countdownBig} 秒！
                    </Text>
                  ) : (
                    <Text className="text-xs text-stone-400">
                      已答对 {snapshot.stats.totalCorrect} 题 · 最高连击 {snapshot.maxCombo}x
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* 3. RESULT 紧凑一屏结算页（顶部关注引导 + 成绩主卡 + 复盘直出 + 双层操作） */}
      {snapshot.screen === 'RESULT' && report ? (
        <ScrollView scrollY className="flex-1 min-h-0 w-full">
          <View
            key={`res-${snapshot.runId}`}
            className="px-4 pt-1 flex flex-col gap-2 cc-result-enter"
            style={safeBottomStyle}
          >
            {/* 顶部关注引导（仅指引用户点击上方抖音原生「关注」按钮，每局有限播放） */}
            <View
              key={`follow-${snapshot.runId}`}
              className="rounded-2xl bg-rose-50/95 border border-rose-200/80 px-3.5 py-1.5 flex flex-col items-center justify-center gap-0.5 cc-follow-guide"
            >
              <Text className="text-sm font-bold text-rose-700 cc-follow-arrow">↑</Text>
              <Text className="text-xs font-semibold text-stone-800">
                喜欢口红挑战？点上方「<Text className="text-rose-700 font-bold">关注</Text>」
              </Text>
            </View>

            {/* 核心成绩卡片（细色带保留段位色，全部关键信息一屏直出不折叠） */}
            <View className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-sm">
              <View className="w-full h-1.5" style={{ backgroundColor: report.tierHex }} />

              <View className="p-3 flex flex-col gap-2">
                {/* 段位与分数 */}
                <View className="flex flex-row items-center justify-between gap-2">
                  <View className="flex flex-row items-center gap-1.5 flex-1 min-w-0">
                    <View
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: report.tierHex }}
                    />
                    <Text className="text-xl font-bold text-stone-900 truncate cc-result-tier-enter">
                      {report.tierName}
                    </Text>
                    {report.isNewBest ? (
                      <View className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 shrink-0 cc-new-best-shine">
                        <Text className="text-xs font-bold text-amber-800">NEW BEST</Text>
                      </View>
                    ) : null}
                  </View>
                  <View className="flex flex-row items-baseline gap-0.5 shrink-0 cc-result-score-enter">
                    <Text className="text-3xl font-bold text-rose-700 leading-none">{report.score}</Text>
                    <Text className="text-xs text-stone-500">分</Text>
                  </View>
                </View>

                {/* 全服排名与下一段位 */}
                <View className="flex flex-col gap-0.5">
                  <Text className="text-xs text-stone-500">
                    {game.serverRankInfo?.myRank
                      ? `全服排名：第 ${game.serverRankInfo.myRank} 名 · 共 ${game.serverRankInfo.totalPlayers} 人`
                      : report.subline}
                  </Text>
                  <Text className="text-xs font-medium text-amber-700">{report.nextTierText}</Text>
                </View>

                {/* 好友 PK 战果（仅 PK 局展示） */}
                {report.pkTarget ? (
                  <View
                    className={
                      report.score >= report.pkTarget.score
                        ? 'rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5'
                        : 'rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5'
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
                        ? `挑战胜出！反超好友 +${report.score - report.pkTarget.score} 分`
                        : report.score === report.pkTarget.score
                          ? `双方平分秋色（${report.score} 分）`
                          : `惜败 ${report.pkTarget.score - report.score} 分（好友 ${report.pkTarget.score} 分），再来一局翻盘`}
                    </Text>
                  </View>
                ) : null}

                {/* 本局点评（首屏最多 2 行，超长可点展开） */}
                {(() => {
                  const reviewContent = game.aiReviewText || report.quote;
                  const canToggleReview = reviewContent.length > 38;
                  return (
                    <View className="rounded-xl bg-amber-50/90 border-l-4 border-amber-500 px-3 py-2 flex flex-col gap-0.5 cc-ai-review-enter">
                      <View className="flex flex-row items-center justify-between">
                        <Text className="text-xs font-bold text-amber-900">本局点评</Text>
                        {game.aiReviewLoading ? (
                          <Text className="text-xs text-amber-700">生成中…</Text>
                        ) : canToggleReview ? (
                          <Text
                            className="text-xs font-medium text-amber-700"
                            onClick={() => setAiReviewExpanded((v) => !v)}
                          >
                            {aiReviewExpanded ? '收起' : '展开'}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        className={
                          aiReviewExpanded
                            ? 'text-xs leading-5 text-stone-800'
                            : 'text-xs leading-5 text-stone-800 cc-line-clamp-2'
                        }
                        onClick={() => {
                          if (canToggleReview) setAiReviewExpanded((v) => !v);
                        }}
                      >
                        {reviewContent}
                      </Text>
                    </View>
                  );
                })()}

                {/* 3 项核心能力紧凑横排指标卡 + 一行汇总 */}
                <View className="flex flex-col gap-1.5">
                  <View className="grid grid-cols-3 gap-2">
                    {report.meters.map((m, idx) => {
                      const shortLabel = COMPACT_METER_LABELS[idx] || m.label;
                      const displayVal = m.valText === '未出题' ? '—' : `${m.pct}%`;
                      return (
                        <View
                          key={m.label}
                          className="rounded-xl bg-stone-50 border border-stone-100 px-2 py-1.5 flex flex-col items-center gap-0.5"
                        >
                          <Text className="text-xs text-stone-500">{shortLabel}</Text>
                          <Text className="text-base font-bold text-stone-900 leading-tight">{displayVal}</Text>
                          <View className="w-full h-1 rounded-full bg-stone-200/80 overflow-hidden mt-0.5">
                            <View
                              className="h-full rounded-full bg-rose-700 cc-meter-fill"
                              style={{ width: m.pct <= 0 ? '0%' : `${Math.max(6, Math.min(100, m.pct))}%` }}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                  <Text className="text-xs text-stone-500 text-center">{report.summary}</Text>
                </View>

                {/* 失误复盘与全网易错色号直出（无折叠按钮，紧凑一屏排布） */}
                {report.mistakes.length > 0 ? (
                  <View className="flex flex-col gap-1 pt-1.5 border-t border-stone-100">
                    <Text className="text-xs font-bold text-stone-800">本局失误复盘</Text>
                    {report.mistakes.map((mk, i) => (
                      <View
                        key={`${mk.label}-${i}`}
                        className={`rounded-lg bg-stone-50 px-2.5 py-1.5 flex flex-row items-center justify-between gap-2 cc-mistake-item cc-mistake-delay-${Math.min(i, 2)}`}
                      >
                        <View className="flex flex-row items-center gap-1.5 flex-1 overflow-hidden">
                          <View className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: mk.hexA }} />
                          <View className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: mk.hexB }} />
                          <Text className="text-xs text-stone-800 truncate">{mk.label}</Text>
                        </View>
                        <Text className="text-xs text-stone-500 shrink-0">{mk.tagText}</Text>
                      </View>
                    ))}
                  </View>
                ) : report.correctCount > 0 ? (
                  <View className="pt-1.5 border-t border-stone-100 flex items-center justify-center">
                    <Text className="text-xs font-medium text-emerald-700">本局零失误，眼力很稳！</Text>
                  </View>
                ) : null}

                {game.topFailShades.length > 0 ? (
                  <View className="rounded-xl bg-rose-50 px-3 py-2 flex flex-col gap-0.5">
                    <Text className="text-xs font-bold text-rose-900">全网易错色号 TOP</Text>
                    {game.topFailShades.slice(0, 2).map((item) => {
                      const shade = LIPSTICK_SHADES.find((s) => s.id === item.shadeId);
                      return (
                        <Text key={item.shadeId} className="text-xs text-rose-800 truncate">
                          · {shade ? shade.name : item.shadeId}：全网 {item.failRatePct}% 易错（易混「
                          {item.confusedName}」）
                        </Text>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </View>

            {/* 紧凑双层操作区：主按钮分享挑战 + 次级三键同行 */}
            <View className="flex flex-col gap-2">
              <UiButton
                openType="share"
                className="w-full py-3 rounded-xl bg-rose-700 text-base font-bold text-white leading-none flex items-center justify-center m-0 shadow-sm cc-pressable"
              >
                邀请好友挑战
              </UiButton>

              <View className="flex flex-row gap-2">
                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="flex-1 py-2.5 rounded-xl bg-stone-900 flex items-center justify-center cc-pressable"
                  onClick={() => {
                    if (report.mode === 'pk') {
                      game.startGame('pk', {
                        seed: report.seed,
                        pkTarget: report.pkTarget,
                        family: report.family,
                      });
                    } else {
                      game.startGame(report.mode === 'daily' ? 'daily' : 'endless', {
                        family: report.family,
                      });
                    }
                  }}
                >
                  <Text className="text-sm font-bold text-white">再来一局</Text>
                </View>
                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="flex-1 py-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-center cc-pressable"
                  onClick={() => openLeaderboardModal(report.mode === 'daily' ? 'daily' : 'all')}
                >
                  <Text className="text-sm font-semibold text-stone-800">全服榜单</Text>
                </View>
                <View
                  hoverClass="cc-pressable--pressed"
                  hoverStartTime={15}
                  hoverStayTime={100}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 border border-stone-200/80 flex items-center justify-center shrink-0 cc-pressable"
                  onClick={game.quitToHome}
                >
                  <Text className="text-sm font-medium text-stone-600">回首页</Text>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      ) : null}

      {/* 4. 弹层 A：100 款唇色图鉴（动态避让顶部胶囊 + 点击遮罩关闭 + 底部安全区） */}
      {collectionOpen ? (
        <View
          className="fixed inset-0 z-50 bg-black/50 flex flex-col justify-end"
          style={modalPaddingTopStyle}
          onClick={() => setCollectionOpen(false)}
        >
          <View
            className="w-full h-full bg-amber-50 rounded-t-2xl p-4 flex flex-col gap-3 overflow-hidden"
            style={safeBottomStyle}
            onClick={(e) => e.stopPropagation()}
          >
            <View className="flex flex-row items-center justify-between shrink-0">
              <View className="flex flex-col">
                <Text className="text-base font-bold text-stone-900">100 款唇色图鉴</Text>
                <Text className="text-xs text-stone-500">
                  已点亮 {profile.unlockedShades.length} / {game.totalShadesCount} 款（答对试色题自动解锁）
                </Text>
              </View>
              <View
                className="px-3 py-1 rounded-full bg-white border border-stone-200 shrink-0"
                onClick={() => setCollectionOpen(false)}
              >
                <Text className="text-xs text-stone-700">关闭</Text>
              </View>
            </View>

            {collectionSelectedShade ? (
              <View className="rounded-xl bg-white border border-stone-200 p-3 flex flex-row items-center gap-3 shrink-0">
                <View
                  className="w-12 h-12 rounded-xl border border-black/10 shrink-0"
                  style={{ backgroundColor: collectionSelectedShade.hex }}
                />
                <View className="flex flex-col">
                  <Text className="text-sm font-bold text-stone-900">{collectionSelectedShade.name}</Text>
                  <Text className="text-xs text-stone-500">
                    {FINISH_LABELS[collectionSelectedShade.finish]} · {collectionSelectedShade.tag}
                  </Text>
                </View>
              </View>
            ) : null}

            <ScrollView scrollY className="flex-1 min-h-0 w-full">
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
                                if (unlocked) {
                                  game.playTapFeedback();
                                  setCollectionSelectedId(s.id);
                                }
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

      {/* 5. 弹层 B：全服日榜 / 总榜 */}
      {rankModalOpen ? (
        <View
          className="fixed inset-0 z-50 bg-black/50 flex flex-col justify-end"
          style={modalPaddingTopStyle}
          onClick={() => setRankModalOpen(false)}
        >
          <View
            className="w-full h-full bg-amber-50 rounded-t-2xl p-4 flex flex-col gap-3 overflow-hidden"
            style={safeBottomStyle}
            onClick={(e) => e.stopPropagation()}
          >
            <View className="flex flex-row items-center justify-between shrink-0">
              <Text className="text-base font-bold text-stone-900">全服榜单</Text>
              <View
                className="px-3 py-1 rounded-full bg-white border border-stone-200 shrink-0"
                onClick={() => setRankModalOpen(false)}
              >
                <Text className="text-xs text-stone-700">关闭</Text>
              </View>
            </View>

            <View className="flex flex-row gap-2 shrink-0">
              <View
                className={
                  rankBoard === 'daily'
                    ? 'flex-1 py-2 rounded-xl bg-stone-900 flex items-center justify-center'
                    : 'flex-1 py-2 rounded-xl bg-white border border-stone-200 flex items-center justify-center'
                }
                onClick={() => openLeaderboardModal('daily')}
              >
                <Text className={rankBoard === 'daily' ? 'text-xs font-bold text-white' : 'text-xs text-stone-700'}>
                  今日榜 ({dateBadge})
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
                  总榜
                </Text>
              </View>
            </View>

            <ScrollView scrollY className="flex-1 min-h-0 w-full">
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
