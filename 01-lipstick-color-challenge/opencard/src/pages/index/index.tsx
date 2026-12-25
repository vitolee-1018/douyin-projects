/**
 * 《30秒口红色感挑战》兴趣卡卡面（OpenCard / OpenLynx）
 * 严格遵循门禁与渲染规范：
 * - 核心操作 <= 3 步（2 道试色鉴色 + 1 道姐妹色微差矩阵 -> 热身段位揭晓）
 * - useLoad 与 useCardTaro 协同就绪后再 bootstrap，不丢弃宿主预取数据
 * - 支持 343×300 ~ 343×436 全槽高弹性布局，零禁用 CSS 属性，零纵向截断
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text } from '@tarojs/components';
import { useCardTaro, useDidShow, useLoad, useReady } from '@tarojs/taro';
import { navigateToMiniProgram } from '@open-dy/vibecoding-sdk-opencard/interest-card/runtime/opencard';
import {
  extractOpenCardLoadData,
  fetchCardData,
  resolveCardDataFromLoadData,
  type CardData,
  type OpenCardLoadData,
  type WarmupCardStep,
} from '@/services/card-data';
import './index.css';

const miniAppPreloadAppList = [APP_ID].filter((id) => id.length > 0);
const WARMUP_HANDOFF_KEY = 'cc_warmup_handoff';

function isValidCardData(data: CardData | null): data is CardData {
  return Boolean(data && data.views?.initial?.steps?.length > 0);
}

export default function IndexPage() {
  const taroRef = useRef<openCardTaro>();
  const mountedRef = useRef(true);
  const loadedRef = useRef(false);
  const injectedHitRef = useRef(false);
  const networkRequestedRef = useRef(false);
  const reqSeqRef = useRef(0);
  const loadDataRef = useRef<OpenCardLoadData>();
  const miniAppReadyRef = useRef(false);
  const miniAppShownRef = useRef(false);
  const miniAppPreloadAttemptedRef = useRef(false);
  const stepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigatingAtRef = useRef(0);

  const [cardData, setCardData] = useState<CardData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [phase, setPhase] = useState<'quiz' | 'result'>('quiz');
  const [stepIdx, setStepIdx] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [locked, setLocked] = useState(false);
  const [pickedIdx, setPickedIdx] = useState<number | null>(null);
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [feedbackOk, setFeedbackOk] = useState<boolean>(true);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      reqSeqRef.current += 1;
      if (stepTimerRef.current) {
        clearTimeout(stepTimerRef.current);
        stepTimerRef.current = null;
      }
    };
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
      // best-effort preload
    }
  }, []);

  const fetchNetworkCardData = useCallback(async () => {
    const taro = taroRef.current;
    if (!taro || injectedHitRef.current) return;
    const seq = ++reqSeqRef.current;

    try {
      setLoadFailed(false);
      const data = await fetchCardData(taro);
      if (!mountedRef.current || injectedHitRef.current || reqSeqRef.current !== seq) return;
      if (isValidCardData(data)) {
        setCardData(data);
      } else {
        setLoadFailed(true);
      }
    } catch (err) {
      console.error('[color-card] bootstrap failed:', err);
      if (mountedRef.current && !injectedHitRef.current && reqSeqRef.current === seq) {
        setLoadFailed(true);
      }
    }
  }, []);

  const tryBootstrapCardData = useCallback(
    (allowBeforeLoad = false, isRetry = false) => {
      if (injectedHitRef.current || !taroRef.current) return;
      if (!allowBeforeLoad && !loadedRef.current) return;
      if (!isRetry && networkRequestedRef.current) return;
      networkRequestedRef.current = true;
      void fetchNetworkCardData();
    },
    [fetchNetworkCardData],
  );

  useLoad((...args: unknown[]) => {
    const query = args[0] as Record<string, unknown> | undefined;
    const data = args[1] as OpenCardLoadData | undefined;
    const extracted = extractOpenCardLoadData(query, data);
    loadDataRef.current = extracted;
    loadedRef.current = true;

    // 优先同步消费宿主预取注入数据：不等待 taroRef、不闪 loading，并使在途网络请求失效防覆盖
    const prefetched = resolveCardDataFromLoadData(extracted);
    if (isValidCardData(prefetched)) {
      injectedHitRef.current = true;
      reqSeqRef.current += 1;
      setLoadFailed(false);
      setCardData(prefetched);
      return;
    }

    tryBootstrapCardData(false, false);
  });

  useCardTaro((taro) => {
    taroRef.current = taro;
    if (!injectedHitRef.current) {
      tryBootstrapCardData(miniAppReadyRef.current, false);
    }
    tryPreloadMiniApps();
  });

  useReady(() => {
    miniAppReadyRef.current = true;
    if (!injectedHitRef.current && !loadedRef.current) {
      tryBootstrapCardData(true, false);
    }
    tryPreloadMiniApps();
  });

  useDidShow(() => {
    miniAppShownRef.current = true;
    tryPreloadMiniApps();
  });

  const saveWarmupHandoff = useCallback(
    (finalCorrect: number, previewTitle: string, completedSteps?: number) => {
      const taro = taroRef.current;
      if (!taro || !cardData) return;
      try {
        taro.setStorageSync(
          WARMUP_HANDOFF_KEY,
          JSON.stringify({
            dateKey: cardData.views.initial.dateKey,
            correctCount: finalCorrect,
            totalSteps: completedSteps ?? cardData.views.initial.steps.length,
            previewTitle,
            selectedFamily: 'all',
            timestamp: Date.now(),
          }),
        );
      } catch {
        // 存储失败不影响跳转
      }
    },
    [cardData],
  );

  const handlePickOption = useCallback(
    (step: WarmupCardStep, idx: number) => {
      if (locked || !cardData) return;
      setLocked(true);
      setPickedIdx(idx);

      let isCorrect = false;
      let okText = '';
      if (step.type === 'A') {
        const opt = step.options[idx];
        isCorrect = Boolean(opt?.isCorrect);
        okText = isCorrect
          ? `答对了！正是「${step.shadeName}」`
          : `翻车啦！正解是「${step.shadeName}」`;
      } else {
        isCorrect = idx === step.oddIndex;
        okText = isCorrect
          ? '眼力超毒！一眼揪出姐妹色微差'
          : '差点看花眼！金框那支才是不同色';
      }

      const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
      setCorrectCount(nextCorrect);
      setFeedbackOk(isCorrect);
      setFeedbackText(okText);

      const steps = cardData.views.initial.steps;
      const isLastStep = stepIdx >= steps.length - 1;
      const tiers = cardData.views.result.previewTiers;
      const matched = tiers[Math.min(tiers.length - 1, nextCorrect)] || tiers[0];
      // 每答一题即时同步进度至 storage，确保中途点宿主底部 CTA 也能连续带入热身战绩
      saveWarmupHandoff(nextCorrect, isLastStep ? matched.title : `热身进行中`, stepIdx + 1);

      if (stepTimerRef.current) clearTimeout(stepTimerRef.current);
      stepTimerRef.current = setTimeout(() => {
        if (!mountedRef.current) return;
        setPickedIdx(null);
        setLocked(false);
        setFeedbackText('');
        if (isLastStep) {
          setPhase('result');
        } else {
          setStepIdx((prev) => prev + 1);
        }
      }, 480);
    },
    [cardData, correctCount, locked, saveWarmupHandoff, stepIdx],
  );

  const handleEnterLanding = useCallback(() => {
    const now = Date.now();
    if (now - navigatingAtRef.current < 1000) return;
    navigatingAtRef.current = now;
    const taro = taroRef.current;
    if (!taro) return;
    if (cardData) {
      const tiers = cardData.views.result.previewTiers;
      const matched = tiers[Math.min(Math.max(0, tiers.length - 1), correctCount)] || tiers[0];
      const completed = phase === 'result' ? cardData.views.initial.steps.length : stepIdx;
      saveWarmupHandoff(correctCount, phase === 'result' ? matched.title : '热身进行中', completed);
    }
    void navigateToMiniProgram(taro, { path: 'pages/index/index' }).catch((err) => {
      console.warn('[color-card] navigateToMiniProgram failed:', err);
    });
  }, [cardData, correctCount, phase, saveWarmupHandoff, stepIdx]);

  const initialView = cardData?.views.initial;
  const resultView = cardData?.views.result;
  const steps = initialView?.steps || [];
  const activeStep = steps[Math.min(stepIdx, Math.max(0, steps.length - 1))];
  const matchedTier =
    resultView?.previewTiers[Math.min(Math.max(0, resultView.previewTiers.length - 1), correctCount)] ||
    resultView?.previewTiers[0];

  const isReadyQuiz = Boolean(cardData && initialView && resultView && activeStep && matchedTier);
  const showSwatchGloss =
    activeStep?.type === 'A' &&
    (activeStep.finishLabel === '镜面水光' || activeStep.finishLabel === '缎光绸缎');

  const matrixIndices =
    activeStep?.type === 'B'
      ? Array.from({ length: Math.max(2, Math.min(6, activeStep.gridSize || 3)) }, (_, i) => i)
      : [];

  return (
    <View className="widget-root">
      {isReadyQuiz && initialView && resultView && matchedTier && activeStep ? (
        <View className="cc-header">
          <View className="cc-header-left">
            <View className="cc-step-pill">
              <Text className="cc-step-pill-text">
                {phase === 'result' ? `热身完结 · ${initialView.dateBadge}` : `热身 ${stepIdx + 1}/${steps.length}`}
              </Text>
            </View>
            <View className="cc-fail-pill">
              <Text className="cc-fail-pill-text">
                {phase === 'result' ? matchedTier.badge : `${activeStep.failRatePct}% 翻车`}
              </Text>
            </View>
          </View>
          {phase === 'quiz' ? (
            <View className="cc-dots">
              {steps.map((s, idx) => (
                <View
                  key={s.stepIndex}
                  className={
                    idx === stepIdx
                      ? 'cc-dot cc-dot-active'
                      : idx < stepIdx
                        ? 'cc-dot cc-dot-done'
                        : 'cc-dot'
                  }
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <View
        className={
          !isReadyQuiz
            ? 'widget-body widget-adaptive'
            : phase === 'result'
              ? 'widget-body cc-result-body'
              : 'widget-body cc-quiz-body'
        }
        __lynx_timing_flag="__lynx_timing_actual_fmp"
      >
        {loadFailed ? (
          <View
            className="widget-adaptive"
            onClick={() => {
              tryBootstrapCardData(true, true);
            }}
          >
            <Text className="widget-state-message">色卡加载稍慢，轻点重新获取今日口红题</Text>
          </View>
        ) : !isReadyQuiz || !initialView || !resultView || !matchedTier || !activeStep ? (
          <View className="widget-adaptive">
            <Text className="widget-state-message">正在调配今日口红色卡…</Text>
          </View>
        ) : phase === 'result' ? (
          <View className="cc-result-inner">
            <View className="cc-result-swatch-bar" style={{ backgroundColor: matchedTier.accentHex }}>
              <Text className="cc-result-score-text">{`答对 ${correctCount} / ${steps.length} 题`}</Text>
            </View>
            <Text className="cc-result-title">{matchedTier.title}</Text>
            <Text className="cc-result-comment">{matchedTier.comment}</Text>
            <View className="cc-result-sub-pill">
              <Text className="cc-result-sub">{resultView.ctaHint}</Text>
            </View>
          </View>
        ) : (
          <View className="cc-quiz-inner">
            <Text className="cc-prompt-text">{activeStep.prompt}</Text>

            {activeStep.type === 'A' ? (
              <View className="cc-stage-a">
                <View className="cc-swatch-stage">
                  <View className="cc-stage-top">
                    <Text className="cc-stage-brand">PANTONE LAB · 高定试色</Text>
                    <View className="cc-finish-tag">
                      <Text className="cc-finish-tag-text">{activeStep.finishLabel}</Text>
                    </View>
                  </View>
                  <View className="cc-swatch-skin">
                    <View className="cc-swatch-stroke" style={{ backgroundColor: activeStep.shadeHex }}>
                      {showSwatchGloss ? <View className="cc-swatch-gloss" /> : null}
                    </View>
                  </View>
                </View>

                <View className="cc-opt-grid">
                  <View className="cc-opt-row">
                    {activeStep.options.slice(0, 2).map((opt, i) => {
                      const idx = i;
                      const isReveal = pickedIdx !== null && opt.isCorrect;
                      const isWrong = pickedIdx === idx && !opt.isCorrect;
                      const cls = isReveal
                        ? 'cc-opt-btn cc-opt-ok'
                        : isWrong
                          ? 'cc-opt-btn cc-opt-err'
                          : 'cc-opt-btn';
                      return (
                        <View
                          key={opt.id}
                          className={idx === 0 ? `${cls} cc-opt-left` : cls}
                          onClick={() => handlePickOption(activeStep, idx)}
                        >
                          <View className="cc-opt-chip" style={{ backgroundColor: opt.hex }}>
                            <View className="cc-opt-chip-sheen" />
                          </View>
                          <View className="cc-opt-meta">
                            <Text className="cc-opt-name">{opt.name}</Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                  <View className="cc-opt-row cc-opt-row-bottom">
                    {activeStep.options.slice(2, 4).map((opt, i) => {
                      const idx = i + 2;
                      const isReveal = pickedIdx !== null && opt.isCorrect;
                      const isWrong = pickedIdx === idx && !opt.isCorrect;
                      const cls = isReveal
                        ? 'cc-opt-btn cc-opt-ok'
                        : isWrong
                          ? 'cc-opt-btn cc-opt-err'
                          : 'cc-opt-btn';
                      return (
                        <View
                          key={opt.id}
                          className={i === 0 ? `${cls} cc-opt-left` : cls}
                          onClick={() => handlePickOption(activeStep, idx)}
                        >
                          <View className="cc-opt-chip" style={{ backgroundColor: opt.hex }}>
                            <View className="cc-opt-chip-sheen" />
                          </View>
                          <View className="cc-opt-meta">
                            <Text className="cc-opt-name">{opt.name}</Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : (
              <View className="cc-stage-b">
                <View className="cc-matrix-meta">
                  <Text className="cc-matrix-meta-text">{`${activeStep.shadeName} · ${activeStep.difficultyLabel}`}</Text>
                </View>
                <View className="cc-matrix-grid">
                  {matrixIndices.map((rowIdx) => (
                    <View key={rowIdx} className={rowIdx > 0 ? 'cc-matrix-row cc-matrix-row-gap' : 'cc-matrix-row'}>
                      {matrixIndices.map((colIdx) => {
                        const cellIdx = rowIdx * matrixIndices.length + colIdx;
                        const isOdd = cellIdx === activeStep.oddIndex;
                        const isReveal = pickedIdx !== null && isOdd;
                        const isWrong = pickedIdx === cellIdx && !isOdd;
                        const cellCls = isReveal
                          ? 'cc-matrix-cell cc-matrix-ok'
                          : isWrong
                            ? 'cc-matrix-cell cc-matrix-err'
                            : 'cc-matrix-cell';
                        return (
                          <View
                            key={cellIdx}
                            ariaLabel={`第${rowIdx + 1}行第${colIdx + 1}列色块`}
                            className={colIdx > 0 ? `${cellCls} cc-matrix-cell-gap` : cellCls}
                            style={{ backgroundColor: isOdd ? activeStep.oddHex : activeStep.baseHex }}
                            onClick={() => handlePickOption(activeStep, cellIdx)}
                          />
                        );
                      })}
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
      </View>

      {isReadyQuiz && activeStep && phase === 'quiz' ? (
        <View className="cc-footer-bar">
          <Text className={feedbackText ? (feedbackOk ? 'cc-footer-ok' : 'cc-footer-err') : 'cc-footer-hint'}>
            {feedbackText || activeStep.failHint}
          </Text>
        </View>
      ) : null}

      {isReadyQuiz ? (
        <View className="cc-cta-footer">
          <View className="cc-cta-btn" onClick={handleEnterLanding}>
            <Text className="cc-cta-btn-text">
              {phase === 'result' ? '进入30秒完整挑战' : '直接开测30秒完整版'}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
