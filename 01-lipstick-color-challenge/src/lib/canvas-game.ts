import Taro, { useDidHide, useDidShow, useReady } from "@tarojs/taro"
import { useCallback, useEffect, useRef, useState } from "react"

export type CanvasRect = {
  left: number
  top: number
  width: number
  height: number
}

export type Canvas2DOptions = {
  canvasId: string
  logicalWidth: number
  logicalHeight: number
  autoInit?: boolean
  pixelRatio?: number
  retryLimit?: number
  retryDelayMs?: number
}

const MAX_CANVAS_DPR = 2
const MAX_ZERO_RECT_RETRIES = 10

let cachedSystemPixelRatio: number | null = null

export function getCachedPixelRatio(): number {
  if (cachedSystemPixelRatio !== null) {
    return cachedSystemPixelRatio
  }
  let detectedDpr = MAX_CANVAS_DPR
  try {
    const sysInfo = typeof Taro.getSystemInfoSync === "function" ? Taro.getSystemInfoSync() : null
    detectedDpr = Number(sysInfo?.pixelRatio) || MAX_CANVAS_DPR
  } catch {
    detectedDpr = MAX_CANVAS_DPR
  }
  cachedSystemPixelRatio = Math.min(MAX_CANVAS_DPR, Math.max(1, detectedDpr))
  return cachedSystemPixelRatio
}

/**
 * Canvas 2D 初始化通用 Hook。
 * - 支持 autoInit 控制（条件渲染画布传 false，避免首屏无效重试闪烁）
 * - 支持 resetCanvas 清理陈旧节点引用，mountedRef 守卫异步回调
 * - 按容器实测宽高 × DPR（上限 2，模块级缓存）设置物理像素缓冲区，并使用等比 setTransform(dpr, 0, 0, dpr, 0, 0) 避免拉伸与累乘
 * - 0×0 未就绪布局不消耗失败重试次数，useDidShow 自动幂等复查
 */
export function useCanvas2D(options: Canvas2DOptions) {
  const {
    canvasId,
    logicalWidth,
    logicalHeight,
    autoInit = true,
    pixelRatio,
    retryLimit = 8,
    retryDelayMs = 150,
  } = options
  const canvasRef = useRef<any>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const canvasRectRef = useRef<CanvasRect>({
    left: 0,
    top: 0,
    width: logicalWidth,
    height: logicalHeight,
  })
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  const hiddenRef = useRef(false)
  const wantInitRef = useRef(autoInit)
  const queryGenRef = useRef(0)
  const [canvasReady, setCanvasReady] = useState(false)
  const [canvasInitFailed, setCanvasInitFailed] = useState(false)
  const [canvasEpoch, setCanvasEpoch] = useState(0)

  const resetCanvas = useCallback(() => {
    wantInitRef.current = false
    queryGenRef.current += 1
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    canvasRef.current = null
    ctxRef.current = null
    setCanvasReady(false)
    setCanvasInitFailed(false)
  }, [])

  const initCanvas = useCallback((attempt = 0, existingGen?: number, zeroRectAttempt = 0) => {
    if (!mountedRef.current) return
    wantInitRef.current = true
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
    const gen = existingGen ?? ++queryGenRef.current
    const query = Taro.createSelectorQuery()
    query.select(`#${canvasId}`).fields({ node: true, size: true })
    query.select(`#${canvasId}`).boundingClientRect()
    query.exec((res: any[]) => {
      if (!mountedRef.current || gen !== queryGenRef.current) return
      const canvasInfo = res?.[0]
      const rect = res?.[1]
      const canvas = canvasInfo?.node

      const retry = () => {
        if (!mountedRef.current || gen !== queryGenRef.current || hiddenRef.current) return
        if (attempt >= retryLimit) {
          setCanvasInitFailed(true)
          return
        }
        retryTimerRef.current = setTimeout(() => initCanvas(attempt + 1, gen, zeroRectAttempt), retryDelayMs)
      }

      if (!canvas) {
        retry()
        return
      }

      const ctx = canvas.getContext("2d")
      if (!ctx) {
        retry()
        return
      }

      const measuredWidth = Math.round(rect?.width || canvasInfo?.width || 0)
      const measuredHeight = Math.round(rect?.height || canvasInfo?.height || 0)
      if (measuredWidth <= 0 || measuredHeight <= 0) {
        if (hiddenRef.current) return
        if (zeroRectAttempt < MAX_ZERO_RECT_RETRIES) {
          // rect 为 0×0 时说明节点尚未完成排版，不消耗失败重试次数
          retryTimerRef.current = setTimeout(
            () => initCanvas(attempt, gen, zeroRectAttempt + 1),
            retryDelayMs,
          )
          return
        }
      }

      canvasRef.current = canvas
      ctxRef.current = ctx
      const displayWidth = Math.max(1, measuredWidth || logicalWidth)
      const displayHeight = Math.max(1, measuredHeight || logicalHeight)
      const dpr = Math.min(MAX_CANVAS_DPR, Math.max(1, pixelRatio ?? getCachedPixelRatio()))
      const targetWidth = Math.round(displayWidth * dpr)
      const targetHeight = Math.round(displayHeight * dpr)

      let resized = false
      if (canvas.width !== targetWidth) {
        canvas.width = targetWidth
        resized = true
      }
      if (canvas.height !== targetHeight) {
        canvas.height = targetHeight
        resized = true
      }
      if (typeof ctx.setTransform === "function") {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      } else if (resized && typeof ctx.scale === "function") {
        ctx.scale(dpr, dpr)
      }
      canvasRectRef.current = {
        left: rect?.left || 0,
        top: rect?.top || 0,
        width: displayWidth,
        height: displayHeight,
      }
      setCanvasInitFailed(false)
      setCanvasReady(true)
      setCanvasEpoch((prev) => prev + 1)
    })
  }, [canvasId, logicalHeight, logicalWidth, pixelRatio, retryDelayMs, retryLimit])

  useReady(() => {
    if (autoInit) {
      initCanvas()
    }
  })

  useDidHide(() => {
    hiddenRef.current = true
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  })

  useDidShow(() => {
    hiddenRef.current = false
    if (!mountedRef.current || !wantInitRef.current) return
    const hasHealthyCanvas =
      Boolean(canvasRef.current) &&
      Boolean(ctxRef.current) &&
      canvasRectRef.current.width > 0 &&
      canvasRectRef.current.height > 0
    if (!hasHealthyCanvas) {
      initCanvas()
    }
  })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      queryGenRef.current += 1
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
      }
    }
  }, [])

  return {
    canvasRef,
    ctxRef,
    canvasRectRef,
    canvasReady,
    canvasEpoch,
    canvasInitFailed,
    initCanvas,
    resetCanvas,
  }
}

export function useFrameScheduler() {
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelScheduledFrame = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafRef.current)
    }
    rafRef.current = null
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const scheduleNextFrame = useCallback((callback: FrameRequestCallback) => {
    cancelScheduledFrame()
    if (typeof requestAnimationFrame === "function" && typeof cancelAnimationFrame === "function") {
      rafRef.current = requestAnimationFrame((ts) => {
        rafRef.current = null
        callback(ts)
      })
      return
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      callback(Date.now())
    }, 16)
  }, [cancelScheduledFrame])

  useEffect(() => cancelScheduledFrame, [cancelScheduledFrame])

  return {
    scheduleNextFrame,
    cancelScheduledFrame,
  }
}
