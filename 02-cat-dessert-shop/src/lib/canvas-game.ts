import Taro, { useReady } from '@tarojs/taro';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerPoint } from '@/lib/pointer';

export const GAME_ONE_SCREEN_CLASS = 'game-one-screen';
export const GAME_STAGE_CLASS = 'game-stage';
export const GAME_CANVAS_FILL_CLASS = 'game-canvas-fill';
export const GAME_OVERLAY_PASSTHROUGH_CLASS = 'game-overlay-pass-through';
export const GAME_OVERLAY_INTERACTIVE_CLASS = 'game-overlay-interactive';

export type CanvasRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type Canvas2DOptions = {
  canvasId: string;
  logicalWidth: number;
  logicalHeight: number;
  autoInit?: boolean;
  pixelRatio?: number;
  /** 固定逻辑尺寸（例如 540×720 拍立得画布）而不按容器像素重设 */
  fixedResolution?: boolean;
  retryLimit?: number;
  retryDelayMs?: number;
};

export function toCanvasPoint(
  point: PointerPoint,
  rect: CanvasRect,
  logicalWidth: number,
  logicalHeight: number,
) {
  const safeW = Math.max(1, rect.width);
  const safeH = Math.max(1, rect.height);
  return {
    x: ((point.clientX - rect.left) / safeW) * logicalWidth,
    y: ((point.clientY - rect.top) / safeH) * logicalHeight,
  };
}

/**
 * Canvas 2D 初始化通用 Hook（遵循 canvas-2d.md 与 GUIDELINES 渲染规范）：
 * - 按容器实测尺寸 × 设备 DPR（上限 2）设置物理缓冲区并 setTransform 映射逻辑坐标
 * - 独立世代号 queryGenRef + mountedRef + hiddenRef 防旧 query 写回或卸载后写入
 * - 支持 autoInit=false 供条件渲染画布（如拍照模式）入树后显式初始化
 */
export function useCanvas2D(options: Canvas2DOptions) {
  const {
    canvasId,
    logicalWidth,
    logicalHeight,
    autoInit = true,
    pixelRatio,
    fixedResolution = false,
    retryLimit = 8,
    retryDelayMs = 150,
  } = options;

  const canvasRef = useRef<any>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const canvasRectRef = useRef<CanvasRect>({
    left: 0,
    top: 0,
    width: logicalWidth,
    height: logicalHeight,
  });
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const hiddenRef = useRef(false);
  const queryGenRef = useRef(0);

  const [canvasReady, setCanvasReady] = useState(false);
  const [canvasInitFailed, setCanvasInitFailed] = useState(false);
  const [canvasEpoch, setCanvasEpoch] = useState(0);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const setHidden = useCallback(
    (hidden: boolean) => {
      hiddenRef.current = hidden;
      if (hidden) {
        queryGenRef.current += 1;
        clearRetryTimer();
      }
    },
    [clearRetryTimer],
  );

  const resetCanvas = useCallback(() => {
    queryGenRef.current += 1;
    clearRetryTimer();
    canvasRef.current = null;
    ctxRef.current = null;
    setCanvasReady(false);
    setCanvasInitFailed(false);
  }, [clearRetryTimer]);

  const initCanvas = useCallback(
    (attempt = 0, existingGen?: number) => {
      if (!mountedRef.current || hiddenRef.current) return;
      clearRetryTimer();
      const gen = existingGen ?? ++queryGenRef.current;

      const query = Taro.createSelectorQuery();
      query.select(`#${canvasId}`).fields({ node: true, size: true });
      query.select(`#${canvasId}`).boundingClientRect();
      query.exec((res: any[]) => {
        if (!mountedRef.current || hiddenRef.current || gen !== queryGenRef.current) return;
        const canvasInfo = res?.[0];
        const rect = res?.[1];
        const canvas = canvasInfo?.node;

        const retry = () => {
          if (!mountedRef.current || hiddenRef.current || gen !== queryGenRef.current) return;
          if (attempt >= retryLimit) {
            setCanvasInitFailed(true);
            return;
          }
          retryTimerRef.current = setTimeout(() => initCanvas(attempt + 1, gen), retryDelayMs);
        };

        if (!canvas) {
          retry();
          return;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          retry();
          return;
        }

        canvasRef.current = canvas;
        ctxRef.current = ctx;

        const displayWidth = Math.max(1, Math.round(rect?.width || canvasInfo?.width || logicalWidth));
        const displayHeight = Math.max(1, Math.round(rect?.height || canvasInfo?.height || logicalHeight));

        if (fixedResolution) {
          if (canvas.width !== logicalWidth) canvas.width = logicalWidth;
          if (canvas.height !== logicalHeight) canvas.height = logicalHeight;
          if (typeof ctx.setTransform === 'function') {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
          }
        } else {
          let detectedDpr = 2;
          try {
            const sysInfo = typeof Taro.getSystemInfoSync === 'function' ? Taro.getSystemInfoSync() : null;
            detectedDpr = Number(sysInfo?.pixelRatio) || 2;
          } catch {
            detectedDpr = 2;
          }
          const dpr = pixelRatio ?? Math.min(2, Math.max(1, detectedDpr));
          const targetWidth = Math.round(displayWidth * dpr);
          const targetHeight = Math.round(displayHeight * dpr);

          let resized = false;
          if (canvas.width !== targetWidth) {
            canvas.width = targetWidth;
            resized = true;
          }
          if (canvas.height !== targetHeight) {
            canvas.height = targetHeight;
            resized = true;
          }
          if (typeof ctx.setTransform === 'function') {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          } else if (resized && typeof ctx.scale === 'function') {
            ctx.scale(dpr, dpr);
          }
        }

        canvasRectRef.current = {
          left: rect?.left || 0,
          top: rect?.top || 0,
          width: displayWidth,
          height: displayHeight,
        };

        setCanvasInitFailed(false);
        setCanvasReady(true);
        setCanvasEpoch((prev) => prev + 1);
      });
    },
    [canvasId, clearRetryTimer, fixedResolution, logicalHeight, logicalWidth, pixelRatio, retryDelayMs, retryLimit],
  );

  // 布局变化（如 VIP 横幅/串门横幅显隐、窗口缩放）时无闪烁重测 rect 与画布缓冲尺寸
  const refreshLayout = useCallback(
    (onUpdated?: () => void) => {
      if (!mountedRef.current || hiddenRef.current) return;
      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      if (!canvas || !ctx) return;

      const query = Taro.createSelectorQuery();
      query.select(`#${canvasId}`).boundingClientRect();
      query.exec((res: any[]) => {
        if (!mountedRef.current || hiddenRef.current) return;
        const rect = res?.[0];
        if (!rect || !rect.width || !rect.height) return;

        const displayWidth = Math.max(1, Math.round(rect.width));
        const displayHeight = Math.max(1, Math.round(rect.height));

        if (!fixedResolution) {
          let detectedDpr = 2;
          try {
            const sysInfo = typeof Taro.getSystemInfoSync === 'function' ? Taro.getSystemInfoSync() : null;
            detectedDpr = Number(sysInfo?.pixelRatio) || 2;
          } catch {
            detectedDpr = 2;
          }
          const dpr = pixelRatio ?? Math.min(2, Math.max(1, detectedDpr));
          const targetWidth = Math.round(displayWidth * dpr);
          const targetHeight = Math.round(displayHeight * dpr);

          let resized = false;
          if (canvas.width !== targetWidth) {
            canvas.width = targetWidth;
            resized = true;
          }
          if (canvas.height !== targetHeight) {
            canvas.height = targetHeight;
            resized = true;
          }
          if (resized) {
            if (typeof ctx.setTransform === 'function') {
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            } else if (typeof ctx.scale === 'function') {
              ctx.scale(dpr, dpr);
            }
          }
        }

        canvasRectRef.current = {
          left: rect.left || 0,
          top: rect.top || 0,
          width: displayWidth,
          height: displayHeight,
        };
        if (onUpdated) onUpdated();
      });
    },
    [canvasId, fixedResolution, pixelRatio],
  );

  useReady(() => {
    if (autoInit) {
      initCanvas();
    }
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queryGenRef.current += 1;
      clearRetryTimer();
    };
  }, [clearRetryTimer]);

  return useMemo(
    () => ({
      canvasRef,
      ctxRef,
      canvasRectRef,
      canvasReady,
      canvasEpoch,
      canvasInitFailed,
      initCanvas,
      refreshLayout,
      resetCanvas,
      setHidden,
    }),
    [canvasEpoch, canvasInitFailed, canvasReady, initCanvas, refreshLayout, resetCanvas, setHidden],
  );
}

/**
 * 生命周期安全帧调度器（遵循 canvas-2d.md 第 4 节）：
 * - 成对检测 requestAnimationFrame / cancelAnimationFrame，缺失则降级 setTimeout(16)
 * - 使用 ticket 归属校验与 null 判空（0 为合法句柄）
 * - hide / dispose 后 pending 严格归零，旧回调绝不绘制也不覆盖新句柄
 */
export function useFrameScheduler() {
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafBrokenRef = useRef(false);
  const ticketRef = useRef(0);
  const suspendedRef = useRef(false);
  const disposedRef = useRef(false);

  const cancelScheduledFrame = useCallback(() => {
    ticketRef.current += 1;
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = null;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (watchdogRef.current !== null) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const scheduleNextFrame = useCallback(
    (callback: FrameRequestCallback) => {
      if (suspendedRef.current || disposedRef.current) return;
      cancelScheduledFrame();
      const myTicket = ticketRef.current;

      if (
        !rafBrokenRef.current &&
        typeof requestAnimationFrame === 'function' &&
        typeof cancelAnimationFrame === 'function'
      ) {
        rafRef.current = requestAnimationFrame((ts) => {
          if (myTicket !== ticketRef.current || suspendedRef.current || disposedRef.current) return;
          rafRef.current = null;
          if (watchdogRef.current !== null) {
            clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          callback(ts);
        });
        // 某些运行时（如隐藏 service iframe）存在 rAF 但永不回调：80ms 看门狗自动切至 Timer 兜底
        watchdogRef.current = setTimeout(() => {
          if (myTicket !== ticketRef.current || suspendedRef.current || disposedRef.current) return;
          watchdogRef.current = null;
          if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafRef.current);
          }
          rafRef.current = null;
          rafBrokenRef.current = true;
          ticketRef.current += 1;
          const fallbackTicket = ticketRef.current;
          timerRef.current = setTimeout(() => {
            if (fallbackTicket !== ticketRef.current || suspendedRef.current || disposedRef.current) return;
            timerRef.current = null;
            callback(Date.now());
          }, 0);
        }, 80);
        return;
      }

      timerRef.current = setTimeout(() => {
        if (myTicket !== ticketRef.current || suspendedRef.current || disposedRef.current) return;
        timerRef.current = null;
        callback(Date.now());
      }, 16);
    },
    [cancelScheduledFrame],
  );

  const suspend = useCallback(() => {
    suspendedRef.current = true;
    cancelScheduledFrame();
  }, [cancelScheduledFrame]);

  const resume = useCallback(() => {
    if (disposedRef.current) return;
    suspendedRef.current = false;
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      cancelScheduledFrame();
    };
  }, [cancelScheduledFrame]);

  return useMemo(
    () => ({
      scheduleNextFrame,
      cancelScheduledFrame,
      suspend,
      resume,
    }),
    [cancelScheduledFrame, resume, scheduleNextFrame, suspend],
  );
}
