export type PointerPoint = {
  clientX: number;
  clientY: number;
  /** true 表示已是相对于 Canvas 左上角的局部坐标（小程序 Canvas touch.x / touch.y），不可再减 rect */
  isLocal?: boolean;
};

export type CanvasRectLike = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function getPointerPoint(e: any): PointerPoint | null {
  const touch = e?.touches?.[0] || e?.changedTouches?.[0];

  // 1. 优先读取标准视口坐标（clientX/Y、pageX/Y、Taro onClick detail.x/y），跨端语义统一
  const vpX =
    typeof touch?.clientX === 'number'
      ? touch.clientX
      : typeof touch?.pageX === 'number'
        ? touch.pageX
        : typeof e?.clientX === 'number'
          ? e.clientX
          : typeof e?.pageX === 'number'
            ? e.pageX
            : typeof e?.detail?.x === 'number'
              ? e.detail.x
              : typeof e?.mpEvent?.detail?.x === 'number'
                ? e.mpEvent.detail.x
                : null;

  const vpY =
    typeof touch?.clientY === 'number'
      ? touch.clientY
      : typeof touch?.pageY === 'number'
        ? touch.pageY
        : typeof e?.clientY === 'number'
          ? e.clientY
          : typeof e?.pageY === 'number'
            ? e.pageY
            : typeof e?.detail?.y === 'number'
              ? e.detail.y
              : typeof e?.mpEvent?.detail?.y === 'number'
                ? e.mpEvent.detail.y
                : null;

  if (typeof vpX === 'number' && typeof vpY === 'number') {
    return { clientX: vpX, clientY: vpY, isLocal: false };
  }

  // 2. 小程序 Canvas 2D 原生 touch 事件仅提供相对画布左上角的 touch.x / touch.y
  if (typeof touch?.x === 'number' && typeof touch?.y === 'number') {
    return { clientX: touch.x, clientY: touch.y, isLocal: true };
  }

  return null;
}

/**
 * 统一换算为相对于 Canvas 左上角的逻辑坐标 (x, y)。
 */
export function getCanvasLocalPoint(e: any, fallbackRect: CanvasRectLike): { x: number; y: number } | null {
  const pt = getPointerPoint(e);
  if (!pt) return null;
  if (pt.isLocal) {
    return { x: pt.clientX, y: pt.clientY };
  }
  let left = fallbackRect.left;
  let top = fallbackRect.top;
  if (typeof e?.currentTarget?.getBoundingClientRect === 'function') {
    try {
      const live = e.currentTarget.getBoundingClientRect();
      if (live && typeof live.left === 'number' && typeof live.top === 'number' && live.width > 0) {
        left = live.left;
        top = live.top;
      }
    } catch {
      // 忽略异常，回落缓存 rect
    }
  }
  return { x: pt.clientX - left, y: pt.clientY - top };
}

/**
 * 鼠标拖拽兼容层已移除；保留空实现避免历史引用报错。
 */
export function getMouseDragBindProps(_params: {
  enabled?: boolean;
  onStart?: (e: any) => void;
  onMove: (e: any) => void;
  onEnd?: () => void;
}) {
  return {};
}
