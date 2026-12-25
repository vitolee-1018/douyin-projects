/**
 * 《30秒口红色感挑战》试色 Canvas 动态扫光调度 Hook
 * - 复用 useFrameScheduler，不另起定时器体系
 * - 仅对 gloss / satin 质地在切换色号/题目时播放一次 1.15s~1.3s 柔和扫光（限频 ~30 FPS），完成后立即停止零空转
 * - matte / velvet 质地仅执行一次静态绘制
 * - 严格遵守小程序生命周期：useDidHide 立即取消 pending 帧并记录暂停态，useDidShow 幂等恢复；卸载彻底清理
 * - 统一使用 Date.now() 计算时间进度，避免 rAF 高精度时间戳与 setTimeout fallback 时钟源混用
 */
import type { MutableRefObject } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { useDidHide, useDidShow } from '@tarojs/taro';
import type { LipstickShade } from '@/core';
import { useFrameScheduler, type CanvasRect } from '@/lib/canvas-game';
import { drawLipstickSwatch } from '@/lib/swatch-canvas';

export interface UseSwatchAnimationOptions {
  enabled: boolean;
  canvasReady: boolean;
  canvasEpoch: number;
  ctxRef: MutableRefObject<CanvasRenderingContext2D | null>;
  rectRef: MutableRefObject<CanvasRect>;
  shade: LipstickShade | null;
  seedVal: number;
  /** 业务切换标识（如 `${runId}-${qNum}` 或 `previewShade.id`），变化时触发新一次扫光 */
  triggerKey?: string | number;
  /** 扫光动画时长（ms），不传时按质地自动选用 Gloss 1150ms / Satin 1300ms */
  durationMs?: number;
}

const FRAME_INTERVAL_MS = 32; // ~30 FPS，丝滑且避免无意义 60 FPS 重绘

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function needsSweepAnimation(finish: LipstickShade['finish']): boolean {
  return finish === 'gloss' || finish === 'satin';
}

export function useSwatchAnimation(options: UseSwatchAnimationOptions): void {
  const {
    enabled,
    canvasReady,
    canvasEpoch,
    ctxRef,
    rectRef,
    shade,
    seedVal,
    triggerKey,
    durationMs,
  } = options;

  const { scheduleNextFrame, cancelScheduledFrame } = useFrameScheduler();

  const mountedRef = useRef<boolean>(true);
  const hiddenRef = useRef<boolean>(false);
  const ticketRef = useRef<number>(0);

  // 保存当前进行中的动画状态，供切后台暂停 & 回前台补偿恢复使用
  const animStateRef = useRef<{
    active: boolean;
    startAtMs: number;
    durationMs: number;
    lastDrawMs: number;
    pausedAtMs: number | null;
    shade: LipstickShade | null;
    seedVal: number;
  }>({
    active: false,
    startAtMs: 0,
    durationMs: 1200,
    lastDrawMs: 0,
    pausedAtMs: null,
    shade: null,
    seedVal: 101,
  });

  // 最新可见性/配置镜像到 ref，避免长生命周期回调读取陈旧闭包
  const latestRef = useRef({ enabled, canvasReady, shade, seedVal, durationMs });
  latestRef.current = { enabled, canvasReady, shade, seedVal, durationMs };

  const stopAnimation = useCallback(
    (preserveForResume = false) => {
      ticketRef.current += 1;
      cancelScheduledFrame();
      if (!preserveForResume) {
        animStateRef.current.active = false;
        animStateRef.current.pausedAtMs = null;
      }
    },
    [cancelScheduledFrame],
  );

  const runLoop = useCallback(
    (expectedTicket: number) => {
      if (!mountedRef.current || hiddenRef.current || ticketRef.current !== expectedTicket) {
        return;
      }
      const st = animStateRef.current;
      const ctx = ctxRef.current;
      const { enabled: isEnabled, canvasReady: isReady } = latestRef.current;
      if (!st.active || !st.shade || !isEnabled || !isReady || !ctx) {
        st.active = false;
        return;
      }

      const now = Date.now();
      const elapsed = Math.max(0, now - st.startAtMs);
      const rawProgress = Math.min(1, elapsed / st.durationMs);
      const rect = rectRef.current;
      if (rect.width <= 0 || rect.height <= 0) {
        st.active = false;
        return;
      }

      if (rawProgress >= 1) {
        st.active = false;
        st.pausedAtMs = null;
        drawLipstickSwatch(ctx, st.shade, st.seedVal, rect.width, rect.height);
        return;
      }

      if (now - st.lastDrawMs >= FRAME_INTERVAL_MS || st.lastDrawMs === 0) {
        st.lastDrawMs = now;
        const eased = easeInOutCubic(rawProgress);
        drawLipstickSwatch(ctx, st.shade, st.seedVal, rect.width, rect.height, {
          highlightProgress: eased,
        });
      }

      // 绘制期间若触发了 hide/cleanup，立即止步不续排下一帧
      if (!mountedRef.current || hiddenRef.current || ticketRef.current !== expectedTicket) {
        return;
      }
      scheduleNextFrame(() => runLoop(expectedTicket));
    },
    [ctxRef, rectRef, scheduleNextFrame],
  );

  const startOrDraw = useCallback(() => {
    stopAnimation(false);
    if (!mountedRef.current || hiddenRef.current) return;

    const { enabled: isEnabled, canvasReady: isReady, shade: curShade, seedVal: curSeed, durationMs: customDur } =
      latestRef.current;
    const ctx = ctxRef.current;
    if (!isEnabled || !isReady || !ctx || !curShade) {
      return;
    }

    const rect = rectRef.current;
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }

    // 无论何种质地，先同步绘制首帧静态画面（自动预热离屏静态底图缓存），确保切换瞬间零白屏
    drawLipstickSwatch(ctx, curShade, curSeed, rect.width, rect.height);

    if (!needsSweepAnimation(curShade.finish)) {
      return;
    }

    const dur = customDur ?? (curShade.finish === 'gloss' ? 1150 : 1300);
    const ticket = ++ticketRef.current;
    animStateRef.current = {
      active: true,
      startAtMs: Date.now(),
      durationMs: dur,
      lastDrawMs: 0,
      pausedAtMs: null,
      shade: curShade,
      seedVal: curSeed,
    };
    scheduleNextFrame(() => runLoop(ticket));
  }, [ctxRef, rectRef, runLoop, scheduleNextFrame, stopAnimation]);

  useEffect(() => {
    startOrDraw();
    return () => {
      stopAnimation(false);
    };
  }, [enabled, canvasReady, canvasEpoch, shade, seedVal, triggerKey, durationMs, startOrDraw, stopAnimation]);

  useDidHide(() => {
    if (hiddenRef.current) return;
    hiddenRef.current = true;
    const st = animStateRef.current;
    if (st.active) {
      st.pausedAtMs = Date.now();
      stopAnimation(true);
      console.log('[swatch-anim] paused on hide');
    } else {
      stopAnimation(false);
    }
  });

  useDidShow(() => {
    if (!hiddenRef.current) return;
    hiddenRef.current = false;
    const st = animStateRef.current;
    const { enabled: isEnabled, canvasReady: isReady, shade: curShade } = latestRef.current;
    if (!mountedRef.current || !isEnabled || !isReady || !ctxRef.current || !curShade) {
      return;
    }

    if (st.active && st.shade && st.shade.id === curShade.id) {
      // 补偿隐藏期间流逝时间，无缝续播剩余扫光
      if (st.pausedAtMs !== null) {
        const pausedDelta = Math.max(0, Date.now() - st.pausedAtMs);
        st.startAtMs += pausedDelta;
        st.pausedAtMs = null;
      }
      st.lastDrawMs = 0;
      const ticket = ++ticketRef.current;
      console.log('[swatch-anim] resumed on show');
      scheduleNextFrame(() => runLoop(ticket));
    } else if (needsSweepAnimation(curShade.finish)) {
      // 若隐藏期间切了色号或尚未绘制，回到前台重新触发一次柔和扫光
      startOrDraw();
    } else {
      const rect = rectRef.current;
      if (rect.width > 0 && rect.height > 0) {
        drawLipstickSwatch(ctxRef.current, curShade, latestRef.current.seedVal, rect.width, rect.height);
      }
    }
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopAnimation(false);
    };
  }, [stopAnimation]);
}
