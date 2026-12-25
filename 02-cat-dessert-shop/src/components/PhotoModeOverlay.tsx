/**
 * 《猫猫甜品屋》P2 3:4 拍立得探店打卡模式全屏组件
 * - 完整保留自由摆拍（4 滤镜、8 贴纸、已解锁甜品陈列、点击切换猫咪 4 姿态、一键自动排位、改店名）
 * - 严格按官方 microapp-canvas-save-image Flow 导出高清图至相册（含隐私授权处理）
 * - 接入抖音原生分享好友串门与拍抖音（Button openType="share"）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, ScrollView, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import {
  CAT_POSES,
  ITEMS,
  PHOTO_FILTERS,
  PHOTO_STICKERS,
  formatDateBadge,
  getCurrentShopTitle,
  getTotalAreaProgress,
  type GameState,
} from '@/core';
import type { ArtAssetKey } from '@/lib/art-urls';
import {
  createEmptyArtBundle,
  loadArtBundleForCanvas,
  renderPolaroidCard,
  type ArtBundle,
  type PolaroidSceneData,
} from '@/lib/bakery-painter';
import { useCanvas2D } from '@/lib/canvas-game';
import { getCanvasLocalPoint } from '@/lib/pointer';
import { savePolaroidCanvasToAlbum, showToastSafe } from '@/lib/cat-platform-adapter';
import { BakeryButton, BakeryIcon } from '@/components/BakeryUi';
import { CustomNavSpace } from '@/components/custom-nav-space';

interface PhotoModeOverlayProps {
  visible: boolean;
  state: GameState;
  renderVersion: number;
  onUpdatePhoto: (updater: (s: GameState) => void) => void;
  onOpenRename: () => void;
  onClose: () => void;
}

const PHOTO_W = 576;
const PHOTO_H = 768;

type PrivacyResult = { event: 'agree'; buttonId: string } | { event: 'disagree' };
type PrivacyResolve = (result: PrivacyResult) => void;

function computeInitialFrameBox(): { w: number; h: number } {
  try {
    const info = typeof Taro.getSystemInfoSync === 'function' ? Taro.getSystemInfoSync() : null;
    const winW = info?.windowWidth || 375;
    const winH = info?.windowHeight || 812;
    // 预留导航栏 + 顶栏 + 底栏控制区约 300px（小屏约 275px），保持精确 3:4
    const chromeH = winH <= 660 ? 275 : 310;
    const availW = Math.max(120, Math.floor(winW - 36));
    const availH = Math.max(150, Math.floor(winH - chromeH));
    const maxWByH = Math.floor((availH * 3) / 4);
    const w = Math.max(120, Math.min(availW, maxWByH, 294));
    return { w, h: Math.round((w * 4) / 3) };
  } catch {
    return { w: 225, h: 300 };
  }
}

export function PhotoModeOverlay({
  visible,
  state,
  renderVersion,
  onUpdatePhoto,
  onOpenRename,
  onClose,
}: PhotoModeOverlayProps) {
  const artRef = useRef<ArtBundle | null>(null);
  if (artRef.current === null) {
    artRef.current = createEmptyArtBundle();
  }
  const mountedRef = useRef(true);
  const artSettledRef = useRef(false);
  const artFailedRef = useRef(false);
  const artWaitersRef = useRef<Array<() => void>>([]);
  const lastTouchEndAtRef = useRef(0);
  const dragRef = useRef<{ type: 'cat' | 'dessert' | 'sticker'; index: number; moved: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [artLoading, setArtLoading] = useState(true);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [frameBox, setFrameBox] = useState<{ w: number; h: number }>(() => computeInitialFrameBox());
  const pendingPrivacyResolves = useRef<PrivacyResolve[]>([]);

  const {
    canvasRef,
    ctxRef,
    canvasRectRef,
    canvasReady,
    canvasEpoch,
    canvasInitFailed,
    initCanvas,
    refreshLayout,
    resetCanvas,
  } = useCanvas2D({
    canvasId: 'photo-canvas',
    logicalWidth: PHOTO_W,
    logicalHeight: PHOTO_H,
    autoInit: false,
    fixedResolution: true,
  });

  useEffect(() => {
    mountedRef.current = true;
    if (typeof (Taro as any).onNeedPrivacyAuthorization === 'function') {
      (Taro as any).onNeedPrivacyAuthorization((resolve: PrivacyResolve) => {
        if (!mountedRef.current) {
          resolve({ event: 'disagree' });
          return;
        }
        pendingPrivacyResolves.current.push(resolve);
        setPrivacyVisible(true);
      });
    }
    return () => {
      mountedRef.current = false;
      const pending = pendingPrivacyResolves.current.splice(0);
      for (let i = 0; i < pending.length; i += 1) {
        pending[i]({ event: 'disagree' });
      }
    };
  }, []);

  const finishPrivacy = useCallback((result: PrivacyResult) => {
    const callbacks = pendingPrivacyResolves.current.splice(0);
    setPrivacyVisible(false);
    if (result.event === 'disagree') {
      showToastSafe('已取消相册授权，可随时重新点击保存');
    }
    for (let i = 0; i < callbacks.length; i += 1) {
      callbacks[i](result);
    }
  }, []);

  const buildSceneData = useCallback((): PolaroidSceneData => {
    return {
      shopName: state.shopName,
      shopTitle: getCurrentShopTitle(state),
      dayCount: state.dayCount || 1,
      starSum: state.starSum,
      catCount: state.cats.unlocked.length,
      dexCount: state.dex.length,
      dailyStamp: state.daily.done ? formatDateBadge(state.daily.dateKey) : '',
      filter: state.photo.filter || 0,
      areas: state.areas,
      dex: state.dex,
      cats: state.photo.cats,
      desserts: state.photo.desserts,
      stickers: state.photo.stickers,
    };
  }, [state]);

  const drawNow = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || !artRef.current) return;
    renderPolaroidCard(ctx, artRef.current, PHOTO_W, PHOTO_H, buildSceneData(), 0.4);
  }, [buildSceneData, ctxRef]);

  useEffect(() => {
    if (!visible) {
      resetCanvas();
      dragRef.current = null;
      return;
    }
    // 立即按屏幕尺寸同步计算 3:4 框并初始化画布，确保首帧秒出图；随后再用真实容器尺寸微调
    setFrameBox(computeInitialFrameBox());
    initCanvas();
    const measureTimer = setTimeout(() => {
      try {
        const q = Taro.createSelectorQuery();
        q.select('#photo-stage').boundingClientRect();
        q.exec((res: any[]) => {
          const rect = res?.[0];
          if (rect && rect.width > 80 && rect.height > 80) {
            const availW = Math.max(120, Math.floor(rect.width - 24));
            const availH = Math.max(150, Math.floor(rect.height - 8));
            const maxWByH = Math.floor((availH * 3) / 4);
            const w = Math.max(120, Math.min(availW, maxWByH, 294));
            const h = Math.round((w * 4) / 3);
            setFrameBox((prev) => (Math.abs(prev.w - w) > 2 || Math.abs(prev.h - h) > 2 ? { w, h } : prev));
          }
        });
      } catch {
        // 忽略异常，保留同步计算尺寸
      }
    }, 80);
    return () => clearTimeout(measureTimer);
  }, [visible, initCanvas, resetCanvas]);

  useEffect(() => {
    if (!visible || !canvasReady) return;
    const t = setTimeout(() => {
      refreshLayout(() => drawNow());
    }, 40);
    return () => clearTimeout(t);
  }, [visible, canvasReady, frameBox.w, frameBox.h, refreshLayout, drawNow]);

  const hasRenovation = getTotalAreaProgress(state) > 0;

  useEffect(() => {
    if (!visible || !canvasReady || !artRef.current) return;
    const keys: ArtAssetKey[] = hasRenovation
      ? ['bgOld', 'bgNew', 'cats', 'sprites']
      : ['bgOld', 'cats', 'sprites'];
    artSettledRef.current = false;
    setArtLoading(true);
    loadArtBundleForCanvas(
      canvasRef.current,
      artRef.current,
      () => {
        drawNow();
      },
      (summary) => {
        artSettledRef.current = true;
        artFailedRef.current = !summary.allLoaded;
        if (mountedRef.current) setArtLoading(false);
        drawNow();
        const waiters = artWaitersRef.current.splice(0);
        for (let i = 0; i < waiters.length; i += 1) waiters[i]();
      },
      keys,
    );
    drawNow();
  }, [visible, canvasReady, canvasEpoch, hasRenovation, renderVersion, drawNow, canvasRef]);

  const toFrameNorm = useCallback(
    (e: any): { nx: number; ny: number } | null => {
      const rect = canvasRectRef.current;
      const local = getCanvasLocalPoint(e, rect);
      if (!local) return null;
      const rx = local.x / Math.max(1, rect.width);
      const ry = local.y / Math.max(1, rect.height);
      const padNormX = 44 / 1080;
      const padNormY = 44 / 1440;
      const fwNorm = (1080 - 88) / 1080;
      const fhNorm = 980 / 1440;
      const nx = Math.max(0.08, Math.min(0.92, (rx - padNormX) / fwNorm));
      const ny = Math.max(0.10, Math.min(0.90, (ry - padNormY) / fhNorm));
      return { nx, ny };
    },
    [canvasRectRef],
  );

  const handleTouchStart = useCallback(
    (e: any) => {
      const pos = toFrameNorm(e);
      if (!pos) return;
      // 优先命中贴纸 -> 甜品 -> 猫咪
      for (let i = state.photo.stickers.length - 1; i >= 0; i -= 1) {
        const s = state.photo.stickers[i];
        if (Math.hypot(s.x - pos.nx, s.y - pos.ny) < 0.12) {
          dragRef.current = { type: 'sticker', index: i, moved: false };
          return;
        }
      }
      for (let i = state.photo.desserts.length - 1; i >= 0; i -= 1) {
        const d = state.photo.desserts[i];
        if (Math.hypot(d.x - pos.nx, d.y - pos.ny) < 0.10) {
          dragRef.current = { type: 'dessert', index: i, moved: false };
          return;
        }
      }
      for (let i = state.photo.cats.length - 1; i >= 0; i -= 1) {
        const c = state.photo.cats[i];
        // drawCat 图像绘制区间为 y-0.62*sz ~ y+0.38*sz，视觉中心略高于锚点 y
        if (Math.hypot(c.x - pos.nx, c.y - 0.04 - pos.ny) < 0.14) {
          dragRef.current = { type: 'cat', index: i, moved: false };
          return;
        }
      }
      dragRef.current = null;
    },
    [state.photo, toFrameNorm],
  );

  const handleTouchMove = useCallback(
    (e: any) => {
      const drag = dragRef.current;
      if (!drag) return;
      const pos = toFrameNorm(e);
      if (!pos) return;
      drag.moved = true;
      onUpdatePhoto((s) => {
        if (drag.type === 'cat' && s.photo.cats[drag.index]) {
          s.photo.cats[drag.index].x = pos.nx;
          s.photo.cats[drag.index].y = pos.ny;
        } else if (drag.type === 'dessert' && s.photo.desserts[drag.index]) {
          s.photo.desserts[drag.index].x = pos.nx;
          s.photo.desserts[drag.index].y = pos.ny;
        } else if (drag.type === 'sticker' && s.photo.stickers[drag.index]) {
          s.photo.stickers[drag.index].x = pos.nx;
          s.photo.stickers[drag.index].y = pos.ny;
        }
      });
    },
    [onUpdatePhoto, toFrameNorm],
  );

  const handleTouchEnd = useCallback(() => {
    lastTouchEndAtRef.current = Date.now();
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved) return;
    if (drag.type === 'cat') {
      onUpdatePhoto((s) => {
        const c = s.photo.cats[drag.index];
        if (c) {
          c.pose = (c.pose + 1) % CAT_POSES.length;
          showToastSafe(`切换姿态：${CAT_POSES[c.pose]}`);
        }
      });
    }
  }, [onUpdatePhoto]);

  const handleTouchCancel = useCallback(() => {
    dragRef.current = null;
  }, []);

  // 兼容网页端预览点击猫咪切换姿态（350ms 防抖避免与触摸重复）
  const handleCanvasClick = useCallback(
    (e: any) => {
      if (Date.now() - lastTouchEndAtRef.current < 350) return;
      const pos = toFrameNorm(e);
      if (!pos) return;
      for (let i = state.photo.cats.length - 1; i >= 0; i -= 1) {
        const c = state.photo.cats[i];
        if (Math.hypot(c.x - pos.nx, c.y - 0.04 - pos.ny) < 0.14) {
          onUpdatePhoto((s) => {
            const target = s.photo.cats[i];
            if (target) {
              target.pose = (target.pose + 1) % CAT_POSES.length;
              showToastSafe(`切换姿态：${CAT_POSES[target.pose]}`);
            }
          });
          return;
        }
      }
    },
    [onUpdatePhoto, state.photo.cats, toFrameNorm],
  );

  const handleAutoArrange = useCallback(() => {
    onUpdatePhoto((s) => {
      const catSlots = [
        { x: 0.28, y: 0.50, pose: 1 },
        { x: 0.68, y: 0.50, pose: 3 },
        { x: 0.26, y: 0.88, pose: 0 },
        { x: 0.72, y: 0.88, pose: 2 },
        { x: 0.48, y: 0.89, pose: 3 },
        { x: 0.50, y: 0.49, pose: 1 },
      ];
      s.photo.cats = s.cats.unlocked.map((id, i) => ({
        id,
        x: catSlots[i % catSlots.length].x,
        y: catSlots[i % catSlots.length].y,
        pose: catSlots[i % catSlots.length].pose,
        scale: 1,
        flip: i % 2,
      }));
      const dexPool = s.dex.filter((id) => id !== 'A1' && id !== 'B1' && id !== 'C1').slice(-4);
      s.photo.desserts = dexPool.map((id, i) => ({
        id,
        x: 0.30 + i * 0.14,
        y: 0.56 + (i % 2) * 0.04,
      }));
      s.photo.stickers = [
        { id: 0, x: 0.24, y: 0.14, rot: -5 },
        { id: 3, x: 0.74, y: 0.20, rot: 6 },
      ];
    });
    showToastSafe('店长已一键排好黄金构图！');
  }, [onUpdatePhoto]);

  const handleSaveAlbum = useCallback(async () => {
    if (saving) return;
    if (!canvasReady || !canvasRef.current) {
      showToastSafe('画布尚未就绪，请稍后重试');
      return;
    }
    setSaving(true);
    try {
      // 若 CDN 水彩原画仍在加载，最多等待 2.5s 待图集就绪后再导出，避免缺图
      if (!artSettledRef.current) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2500);
          artWaitersRef.current.push(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      drawNow();
      const res = await savePolaroidCanvasToAlbum(canvasRef.current);
      if (res.ok && artFailedRef.current) {
        showToastSafe('已保存拍立得（部分网络图已用绘本插画补全）', 'success');
      } else {
        showToastSafe(res.message, res.ok ? 'success' : 'none');
      }
    } finally {
      setSaving(false);
    }
  }, [canvasReady, canvasRef, drawNow, saving]);

  if (!visible) return null;

  const unlockedDesserts = state.dex.filter((id) => id !== 'A1' && id !== 'B1' && id !== 'C1');

  return (
    <View className="fixed inset-0 z-50 flex flex-col bg-[#FDF6EC]">
      <CustomNavSpace />
      <View className="flex flex-row items-center justify-between px-3 py-2">
        <BakeryButton
          size="sm"
          variant="outline"
          className="flex flex-row items-center gap-1 rounded-xl border-[#D5BC9D] bg-[#FFFBF4] px-3 text-xs font-bold text-[#5B3E31]"
          onClick={onClose}
        >
          <BakeryIcon name="arrowLeft" size={14} color="#5B3E31" />
          <Text className="text-xs font-bold text-[#5B3E31]">返回小店</Text>
        </BakeryButton>
        <View className="flex flex-row items-center gap-2">
          <BakeryButton
            size="sm"
            variant="outline"
            className="flex flex-row items-center gap-1 rounded-xl border-[#E89B4C] bg-[#FFF5E2] px-2.5 text-xs font-bold text-[#C76E24]"
            onClick={handleAutoArrange}
          >
            <BakeryIcon name="sparkles" size={13} color="#C76E24" />
            <Text className="text-xs font-bold text-[#C76E24]">自动排位</Text>
          </BakeryButton>
          <BakeryButton
            size="sm"
            variant="outline"
            className="flex flex-row items-center gap-1 rounded-xl border-[#D5BC9D] bg-[#FFFBF4] px-2.5 text-xs font-bold text-[#5B3E31]"
            onClick={onOpenRename}
          >
            <BakeryIcon name="pencil" size={13} color="#5B3E31" />
            <Text className="text-xs font-bold text-[#5B3E31]">改店名</Text>
          </BakeryButton>
        </View>
      </View>

      <View id="photo-stage" className="flex flex-1 min-h-0 items-center justify-center px-3 py-1">
        <View
          className="relative overflow-hidden rounded-2xl border-2 border-[#E5D3BC] bg-[#FFFBF4] shadow-lg"
          style={{ width: `${frameBox.w}px`, height: `${frameBox.h}px` }}
        >
          <Canvas
            id="photo-canvas"
            type="2d"
            className="h-full w-full"
            onClick={handleCanvasClick}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          />
          {canvasInitFailed ? (
            <View className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#FFFBF4]/95 px-4">
              <Text className="text-xs font-bold text-[#5B3E31]">拍立得画布加载失败</Text>
              <BakeryButton
                size="sm"
                className="rounded-xl bg-[#E89B4C] px-3 text-xs font-bold text-white"
                onClick={() => initCanvas(0)}
              >
                点击重试
              </BakeryButton>
            </View>
          ) : !canvasReady || artLoading ? (
            <View className="pointer-events-none absolute right-2 bottom-2 rounded-full bg-[#5B3E31]/70 px-2 py-0.5">
              <Text className="text-xs text-[#FFFBF4]">画布准备中...</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View className="flex shrink-0 flex-col gap-1.5 border-t border-[#E5D3BC] bg-[#FFFBF4] px-3 pt-2 pb-4">
        <Text className="text-center text-xs text-[#9C7A65]">
          拖动猫猫/甜品/贴纸摆位，轻点猫咪切换姿态
        </Text>

        {/* 滤镜选择 */}
        <ScrollView scrollX className="whitespace-nowrap">
          <View className="flex flex-row gap-2">
            {PHOTO_FILTERS.map((f) => {
              const active = state.photo.filter === f.id;
              return (
                <View
                  key={f.id}
                  className={
                    active
                      ? 'shrink-0 rounded-full bg-[#5B3E31] px-3 py-1'
                      : 'shrink-0 rounded-full border border-[#E5D3BC] bg-[#FDF6EC] px-3 py-1'
                  }
                  onClick={() => onUpdatePhoto((s) => { s.photo.filter = f.id; })}
                >
                  <Text className={active ? 'text-xs font-bold text-[#FFFBF4]' : 'text-xs font-semibold text-[#5B3E31]'}>
                    {f.name}
                  </Text>
                </View>
              );
            })}
          </View>
        </ScrollView>

        {/* 贴纸开关 */}
        <ScrollView scrollX className="whitespace-nowrap">
          <View className="flex flex-row gap-2">
            {PHOTO_STICKERS.map((stk) => {
              const exists = state.photo.stickers.some((k) => k.id === stk.id);
              return (
                <View
                  key={stk.id}
                  className={
                    exists
                      ? 'shrink-0 rounded-full border border-[#F07C8C] bg-[#FFEDF1] px-2.5 py-1'
                      : 'shrink-0 rounded-full border border-[#E5D3BC] bg-[#FDF6EC] px-2.5 py-1'
                  }
                  onClick={() =>
                    onUpdatePhoto((s) => {
                      const idx = s.photo.stickers.findIndex((k) => k.id === stk.id);
                      if (idx >= 0) {
                        s.photo.stickers.splice(idx, 1);
                      } else if (s.photo.stickers.length < 6) {
                        s.photo.stickers.push({
                          id: stk.id,
                          x: 0.25 + (s.photo.stickers.length % 3) * 0.25,
                          y: 0.16 + Math.floor(s.photo.stickers.length / 3) * 0.14,
                          rot: s.photo.stickers.length % 2 === 0 ? -5 : 5,
                        });
                      } else {
                        showToastSafe('最多贴 6 枚贴纸哦~');
                      }
                    })
                  }
                >
                  <Text className="text-xs font-semibold text-[#5B3E31]">{stk.text}</Text>
                </View>
              );
            })}
          </View>
        </ScrollView>

        {/* 甜品陈列（展示全部已解锁甜品，同时最多摆放 8 款） */}
        {unlockedDesserts.length > 0 ? (
          <ScrollView scrollX className="whitespace-nowrap">
            <View className="flex flex-row gap-2">
              {unlockedDesserts.map((did) => {
                const def = ITEMS[did];
                const placed = state.photo.desserts.some((d) => d.id === did);
                return (
                  <View
                    key={did}
                    className={
                      placed
                        ? 'shrink-0 rounded-full border border-[#E89B4C] bg-[#FFF1D6] px-2.5 py-1'
                        : 'shrink-0 rounded-full border border-[#E5D3BC] bg-[#FDF6EC] px-2.5 py-1'
                    }
                    onClick={() =>
                      onUpdatePhoto((s) => {
                        const idx = s.photo.desserts.findIndex((d) => d.id === did);
                        if (idx >= 0) {
                          s.photo.desserts.splice(idx, 1);
                        } else if (s.photo.desserts.length < 8) {
                          s.photo.desserts.push({
                            id: did,
                            x: 0.25 + (s.photo.desserts.length % 4) * 0.16,
                            y: 0.56 + Math.floor(s.photo.desserts.length / 4) * 0.12,
                          });
                        } else {
                          showToastSafe('最多同时摆 8 款甜品，先点取消一款再换哦~');
                        }
                      })
                    }
                  >
                    <Text className="text-xs font-semibold text-[#5B3E31]">{def?.name || did}</Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        ) : null}

        {/* 底部三动作：保存相册 / 分享好友串门 / 拍抖音 */}
        <View className="mt-1 flex flex-row gap-2">
          <BakeryButton
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#558f70] bg-[#7CB798] text-xs font-bold text-white shadow-sm"
            disabled={saving}
            onClick={() => void handleSaveAlbum()}
          >
            <BakeryIcon name="download" size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">{saving ? '保存中...' : '保存相册'}</Text>
          </BakeryButton>
          <BakeryButton
            openType="share"
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#b96b20] bg-[#E89B4C] text-xs font-bold text-white shadow-sm"
          >
            <BakeryIcon name="share2" size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">邀友串门</Text>
          </BakeryButton>
          <BakeryButton
            openType="share"
            dataChannel="video"
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#c85566] bg-[#F07C8C] text-xs font-bold text-white shadow-sm"
          >
            <BakeryIcon name="video" size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">拍抖音</Text>
          </BakeryButton>
        </View>
      </View>

      {privacyVisible ? (
        <View className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-xs rounded-2xl border border-[#E5D3BC] bg-[#FFFBF4] p-5">
            <Text className="mb-2 block text-base font-bold text-[#5B3E31]">相册保存隐私提示</Text>
            <Text className="mb-4 block text-xs leading-relaxed text-[#7E5E4B]">
              保存拍立得打卡图到系统相册需要您同意隐私授权，我们不会读取您的其他相册照片。
            </Text>
            <View className="flex flex-row gap-2">
              <BakeryButton
                variant="outline"
                className="flex-1 rounded-xl border-[#D5BC9D]"
                onClick={() => finishPrivacy({ event: 'disagree' })}
              >
                暂不授权
              </BakeryButton>
              <BakeryButton
                id="cat-privacy-agree"
                openType="agreePrivacyAuthorization"
                className="flex-1 rounded-xl bg-[#E89B4C] text-white"
                onAgreePrivacyAuthorization={() =>
                  finishPrivacy({ event: 'agree', buttonId: 'cat-privacy-agree' })
                }
              >
                同意保存
              </BakeryButton>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
