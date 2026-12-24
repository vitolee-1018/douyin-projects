/**
 * 《猫猫甜品屋》抖音兴趣卡卡面（OpenCard / OpenLynx）
 * 核心体验：「帮小猫合出今日招牌甜品」2 步点击二合轻互动 -> 招牌出炉迎新礼 -> 双通道无缝衔接落地页。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Text, View } from '@tarojs/components';
import { useCardTaro, useDidShow, useLoad, useReady } from '@tarojs/taro';
import { navigateToMiniProgram } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard';
import {
  extractOpenCardLoadData,
  fetchCardData,
  resolveCardData,
  type CardData,
  type CardDemoTilePayload,
  type OpenCardLoadData,
} from '@/services/card-data';
import './index.css';

const HANDOFF_STORAGE_KEY = 'cbm_card_handoff_v1';
const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);

interface TraySlot {
  slotIndex: number;
  empty: boolean;
  itemId: string;
  name: string;
  level: number;
  chain: string;
  imageUrl: string;
}

function buildInitialSlots(tiles: CardDemoTilePayload[]): TraySlot[] {
  return tiles.slice(0, 4).map((t, idx) => ({
    slotIndex: idx,
    empty: false,
    itemId: t.itemId,
    name: t.name,
    level: t.level,
    chain: t.chain,
    imageUrl: t.imageUrl,
  }));
}

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);
  const bootstrappedRef = useRef(false);
  const loadDataRef = useRef<OpenCardLoadData>();
  const miniAppReadyRef = useRef(false);
  const miniAppShownRef = useRef(false);
  const miniAppPreloadAttemptedRef = useRef(false);
  const readyFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigatingAtRef = useRef(0);

  const [cardData, setCardData] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [phase, setPhase] = useState<'play' | 'result'>('play');
  const [stepIdx, setStepIdx] = useState<0 | 1>(0);
  const [slots, setSlots] = useState<TraySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [justMergedSlot, setJustMergedSlot] = useState<number | null>(null);
  const [barkText, setBarkText] = useState('');
  const [feedbackTip, setFeedbackTip] = useState('');
  const [feedbackTone, setFeedbackTone] = useState<'ok' | 'warn'>('ok');
  const [mergingLock, setMergingLock] = useState(false);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (readyFallbackTimerRef.current) {
        clearTimeout(readyFallbackTimerRef.current);
        readyFallbackTimerRef.current = null;
      }
      if (finishTimerRef.current) {
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
    };
  }, []);

  const applyCardPayload = useCallback((data: CardData) => {
    setCardData(data);
    setSlots(buildInitialSlots(data.views.initial.initialTiles));
    setPhase('play');
    setStepIdx(0);
    setSelectedSlot(null);
    setJustMergedSlot(null);
    setBarkText(data.views.initial.initialBark);
    setFeedbackTip('');
    setMergingLock(false);
  }, []);

  const tryPreloadMiniApps = useCallback(() => {
    if (
      miniAppPreloadAttemptedRef.current ||
      !miniAppReadyRef.current ||
      !miniAppShownRef.current
    ) {
      return;
    }
    const taro = taroRef.current;
    if (!taro) return;
    miniAppPreloadAttemptedRef.current = true;
    if (miniAppPreloadAppList.length === 0) return;
    if (typeof taro?.preloadMiniApp !== 'function') return;

    try {
      void Promise.resolve(
        taro.preloadMiniApp({ appList: miniAppPreloadAppList }),
      ).catch(() => undefined);
    } catch {
      // best-effort
    }
  }, []);

  const bootstrapCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await resolveCardData(taro, loadDataRef.current);
      if (!mountedRef.current) return;
      if (data && data.views?.initial?.initialTiles?.length >= 4) {
        applyCardPayload(data);
      } else {
        setLoadError('甜品屋数据准备中，请点击重试');
      }
    } catch (err) {
      console.error('[cat-bakery-card] bootstrap failed:', err);
      if (mountedRef.current) {
        setLoadError('甜品屋连接开小差了，请点击重试');
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [applyCardPayload]);

  const handleRetryLoad = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await fetchCardData(taro);
      if (!mountedRef.current) return;
      if (data && data.views?.initial?.initialTiles?.length >= 4) {
        applyCardPayload(data);
      } else {
        setLoadError('暂时没拉到今日菜单，请稍后重试');
      }
    } catch (err) {
      console.error('[cat-bakery-card] retry fetch failed:', err);
      if (mountedRef.current) setLoadError('网络开小差了，请重试');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [applyCardPayload]);

  const tryBootstrapCardData = useCallback(
    (force = false) => {
      if (bootstrappedRef.current || !taroRef.current) return;
      if (!force && !loadedRef.current) return;
      bootstrappedRef.current = true;
      void bootstrapCardData();
    },
    [bootstrapCardData],
  );

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    loadDataRef.current = extractOpenCardLoadData(query, data);
    loadedRef.current = true;
    if (readyFallbackTimerRef.current) {
      clearTimeout(readyFallbackTimerRef.current);
      readyFallbackTimerRef.current = null;
    }
    tryBootstrapCardData();
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    tryBootstrapCardData();
    tryPreloadMiniApps();
  });

  useReady(() => {
    miniAppReadyRef.current = true;
    if (!bootstrappedRef.current && !loadedRef.current && !readyFallbackTimerRef.current) {
      readyFallbackTimerRef.current = setTimeout(() => {
        readyFallbackTimerRef.current = null;
        if (!mountedRef.current || bootstrappedRef.current) return;
        tryBootstrapCardData(true);
      }, 120);
    }
    tryPreloadMiniApps();
  });

  useDidShow(() => {
    miniAppShownRef.current = true;
    tryPreloadMiniApps();
  });

  const persistHandoff = useCallback(
    (mergedItemId: string, mergedItemName: string, mergeSteps: number) => {
      const taro = taroRef.current;
      if (!taro || !cardData) return;
      const init = cardData.views.initial;
      try {
        taro.setStorageSync(
          HANDOFF_STORAGE_KEY,
          JSON.stringify({
            dateKey: init.dateKey,
            mergedItemId,
            mergedItemName,
            mergeSteps,
            bonusStar: mergeSteps >= 2 ? init.rewardStar : 8,
            bonusEnergy: mergeSteps >= 2 ? init.rewardEnergy : 8,
            catId: init.featuredCatId,
            timestamp: Date.now(),
          }),
        );
      } catch (err) {
        console.warn('[cat-bakery-card] save handoff failed', err);
      }
    },
    [cardData],
  );

  const handleTapSlot = useCallback(
    (idx: number) => {
      if (!cardData || phase !== 'play' || mergingLock) return;
      const target = slots[idx];
      if (!target || target.empty) return;

      // 首次点击选中
      if (selectedSlot === null) {
        setSelectedSlot(idx);
        setJustMergedSlot(null);
        setFeedbackTone('ok');
        setFeedbackTip(`已选「${target.name}」，再点一枚相同的合成升级`);
        return;
      }

      // 再次点同一格取消选中
      if (selectedSlot === idx) {
        setSelectedSlot(null);
        setFeedbackTip('');
        return;
      }

      const first = slots[selectedSlot];
      if (!first || first.empty) {
        setSelectedSlot(idx);
        return;
      }

      const activeStep = cardData.views.initial.steps[stepIdx];

      // 命中相同甜品 -> 立即二合升级！
      if (first.itemId === target.itemId && first.itemId === activeStep.targetPairId) {
        const nextSlots = slots.map((s) => ({ ...s }));
        nextSlots[selectedSlot] = {
          ...nextSlots[selectedSlot],
          empty: true,
          itemId: '',
          name: '',
          level: 0,
          imageUrl: '',
        };
        nextSlots[idx] = {
          slotIndex: idx,
          empty: false,
          itemId: activeStep.resultId,
          name: activeStep.resultName,
          level: activeStep.resultLevel,
          chain: first.chain,
          imageUrl: activeStep.resultImageUrl,
        };

        setSlots(nextSlots);
        setSelectedSlot(null);
        setJustMergedSlot(idx);
        setBarkText(activeStep.catBark);
        setFeedbackTone('ok');
        setFeedbackTip(`合成成功！升级为 Lv.${activeStep.resultLevel}「${activeStep.resultName}」`);

        persistHandoff(activeStep.resultId, activeStep.resultName, activeStep.stepNumber);

        if (stepIdx === 0) {
          setStepIdx(1);
        } else {
          setMergingLock(true);
          if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
          finishTimerRef.current = setTimeout(() => {
            if (!mountedRef.current) return;
            setMergingLock(false);
            setPhase('result');
          }, 420);
        }
        return;
      }

      // 点了不同甜品 -> 清晰温和反馈并切换选中
      setSelectedSlot(idx);
      setJustMergedSlot(null);
      setFeedbackTone('warn');
      setFeedbackTip(`不同甜品哦，点两枚「${activeStep.targetPairName}」合成`);
    },
    [cardData, mergingLock, persistHandoff, phase, selectedSlot, slots, stepIdx],
  );

  const handleReplay = useCallback(() => {
    if (!cardData) return;
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    applyCardPayload(cardData);
  }, [applyCardPayload, cardData]);

  const handleEnterShop = useCallback(() => {
    const now = Date.now();
    if (now - navigatingAtRef.current < 1000) return;
    navigatingAtRef.current = now;
    const taro = taroRef.current;
    if (!taro || !cardData) return;
    const init = cardData.views.initial;
    const res = cardData.views.result;
    const completedSteps = phase === 'result' ? 2 : stepIdx;

    let path = 'pages/index/index';
    if (completedSteps > 0) {
      const targetItemId = completedSteps >= 2 ? res.finalItemId : init.steps[0].resultId;
      const targetItemName = completedSteps >= 2 ? res.finalItemName : init.steps[0].resultName;
      const bonusStar = completedSteps >= 2 ? res.rewardStar : 8;
      const bonusEnergy = completedSteps >= 2 ? res.rewardEnergy : 8;
      persistHandoff(targetItemId, targetItemName, completedSteps);
      path =
        `pages/index/index?handoff=1` +
        `&date=${encodeURIComponent(init.dateKey)}` +
        `&item=${encodeURIComponent(targetItemId)}` +
        `&steps=${encodeURIComponent(String(completedSteps))}` +
        `&star=${encodeURIComponent(String(bonusStar))}` +
        `&en=${encodeURIComponent(String(bonusEnergy))}` +
        `&cat=${encodeURIComponent(String(init.featuredCatId))}`;
    }

    void navigateToMiniProgram(taro, { path }).catch((err) => {
      console.warn('[cat-bakery-card] navigateToMiniProgram failed:', err);
    });
  }, [cardData, persistHandoff, phase, stepIdx]);

  const initialView = cardData?.views.initial;
  const resultView = cardData?.views.result;
  const activeStep = initialView ? initialView.steps[stepIdx] : null;
  const ready = Boolean(!loading && !loadError && initialView && resultView && activeStep);

  const topRow = slots.slice(0, 2);
  const bottomRow = slots.slice(2, 4);

  const renderSlotCard = (slot: TraySlot) => {
    if (!activeStep) return null;
    const isSelected = selectedSlot === slot.slotIndex;
    const isHintPair = !slot.empty && slot.itemId === activeStep.targetPairId;
    const isPop = justMergedSlot === slot.slotIndex;
    const chainClass = slot.chain === 'B' ? 'chain-b' : slot.chain === 'C' ? 'chain-c' : 'chain-a';

    const cardClass = [
      'tray-cell',
      slot.empty ? 'is-empty' : chainClass,
      isHintPair ? 'is-pair-hint' : '',
      isSelected ? 'is-selected' : '',
      isPop ? 'is-pop' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <View
        key={slot.slotIndex}
        className={cardClass}
        onClick={() => handleTapSlot(slot.slotIndex)}
      >
        {slot.empty ? (
          <View className="empty-slot-inner">
            <Text className="empty-slot-star">★</Text>
            <Text className="empty-slot-mark">已烘焙</Text>
          </View>
        ) : (
          <View className="tile-inner">
            <View className="tile-top-row">
              <View className="tile-lv-badge">
                <Text className="tile-lv-text">Lv.{slot.level}</Text>
              </View>
              {isSelected ? (
                <View className="tile-pick-badge">
                  <Text className="tile-pick-text">已选</Text>
                </View>
              ) : isHintPair ? (
                <View className="tile-hint-dot" />
              ) : null}
            </View>
            <View className="tile-art-box">
              {slot.imageUrl ? (
                <Image className="tile-art-img" src={slot.imageUrl} mode="aspectFit" />
              ) : (
                <View className={`tile-fallback-medallion ${chainClass}`}>
                  <Text className="tile-fallback-lv">{slot.itemId}</Text>
                </View>
              )}
            </View>
            <Text className="tile-name">{slot.name}</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View className="widget-root cat-card-root">
      {ready && initialView && resultView && activeStep ? (
        <View className="widget-header cat-card-header">
          <View className="cat-header-row">
            <View className="cat-step-pill">
              <Text className="cat-step-pill-text">
                {phase === 'result' ? '招牌已出炉' : `二合试玩 ${stepIdx + 1}/2`}
              </Text>
            </View>
            {phase === 'result' ? (
              <View className="cat-replay-link" onClick={handleReplay}>
                <Text className="cat-replay-link-text">再试一次</Text>
              </View>
            ) : (
              <View className="cat-theme-pill">
                <Text className="cat-theme-pill-text">{initialView.theme}</Text>
              </View>
            )}
          </View>
        </View>
      ) : null}

      <View
        className={ready ? 'widget-body cat-card-body' : 'widget-body widget-adaptive'}
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {loading ? (
          <Text className="widget-state-message">正在预热奶油烤箱与猫猫店员...</Text>
        ) : loadError || !ready || !initialView || !resultView || !activeStep ? (
          <View className="cat-error-box">
            <Text className="widget-state-message">{loadError || '甜品屋暂未就绪'}</Text>
            <View className="cat-retry-btn" onClick={() => void handleRetryLoad()}>
              <Text className="cat-retry-btn-text">重新加载</Text>
            </View>
          </View>
        ) : phase === 'play' ? (
          <View className="cat-play-stage">
            <View className="cat-greeting-row">
              <View className={stepIdx > 0 ? 'cat-avatar-frame is-cheer' : 'cat-avatar-frame'}>
                {initialView.featuredCatImageUrl ? (
                  <Image
                    className="cat-avatar-img"
                    src={initialView.featuredCatImageUrl}
                    mode="aspectFit"
                  />
                ) : (
                  <View className="cat-avatar-fallback">
                    <Text className="cat-avatar-fallback-text">{initialView.featuredCatName}</Text>
                  </View>
                )}
              </View>
              <View className="cat-bark-bubble">
                <Text className="cat-bark-name">{initialView.featuredCatName}店长</Text>
                <Text className="cat-bark-copy">{barkText}</Text>
              </View>
            </View>

            <View className="tray-grid">
              <View className="tray-row">{topRow.map(renderSlotCard)}</View>
              <View className="tray-row">{bottomRow.map(renderSlotCard)}</View>
            </View>

            {feedbackTip ? (
              <View className={feedbackTone === 'warn' ? 'cat-tip-bar is-warn' : 'cat-tip-bar'}>
                <Text className="cat-tip-text">{feedbackTip}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View className="cat-result-stage">
            <View className="result-hero-row">
              <View className="result-dessert-halo">
                {resultView.finalItemImageUrl ? (
                  <Image
                    className="result-dessert-img"
                    src={resultView.finalItemImageUrl}
                    mode="aspectFit"
                  />
                ) : (
                  <View className="result-dessert-fallback">
                    <Text className="result-dessert-fallback-text">{resultView.finalItemId}</Text>
                  </View>
                )}
              </View>
              <View className="result-cat-mini">
                {initialView.featuredCatImageUrl ? (
                  <Image
                    className="result-cat-img"
                    src={initialView.featuredCatImageUrl}
                    mode="aspectFit"
                  />
                ) : (
                  <Text className="cat-avatar-fallback-text">{initialView.featuredCatName}</Text>
                )}
              </View>
            </View>

            <Text className="result-headline">{resultView.resultHeadline}</Text>
            <Text className="result-quote">迎新礼已就绪，领礼进店开烤~</Text>

            <View className="result-reward-row">
              <View className="reward-chip">
                <Text className="reward-chip-text">+{resultView.rewardStar} 装潢星</Text>
              </View>
              <View className="reward-chip reward-chip-mint">
                <Text className="reward-chip-text">+{resultView.rewardEnergy} 体力</Text>
              </View>
              <View className="reward-chip reward-chip-pink">
                <Text className="reward-chip-text">招牌入店</Text>
              </View>
            </View>
          </View>
        )}
      </View>

      {ready && resultView ? (
        <View
          className={
            phase === 'result'
              ? 'widget-footer cat-result-footer'
              : 'widget-footer cat-result-footer cat-play-footer'
          }
        >
          <View className="cat-footer-actions">
            <View
              className={
                phase === 'result' ? 'cat-primary-btn' : 'cat-primary-btn cat-primary-btn-compact'
              }
              onClick={handleEnterShop}
            >
              <Text
                className={
                  phase === 'result'
                    ? 'cat-primary-btn-text'
                    : 'cat-primary-btn-text cat-primary-btn-text-compact'
                }
              >
                {phase === 'result' ? '领迎新礼进店' : '直接进店开烤'}
              </Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
