/**
 * 《猫猫甜品屋》P2 3:4 拍立得探店打卡模式全屏组件
 * - 完整保留自由摆拍（4 滤镜、8 贴纸、已解锁甜品陈列、点击切换猫咪 4 姿态、一键自动排位、改店名）
 * - 严格按官方 microapp-canvas-save-image Flow 导出高清图至相册（含隐私授权处理）
 * - 接入抖音原生分享好友串门与拍抖音（Button openType="share"）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, ScrollView, Text, View } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button';
import { ArrowLeft, Download, Pencil, Share2, Sparkles, Video } from '@open-dy/lucide-taro';
import {
  CAT_POSES,
  ITEMS,
  PHOTO_FILTERS,
  PHOTO_STICKERS,
  formatDateBadge,
  getCurrentShopTitle,
  type GameState,
} from '@/core';
import {
  createEmptyArtBundle,
  loadArtBundleForCanvas,
  renderPolaroidCard,
  type ArtBundle,
  type PolaroidSceneData,
} from '@/lib/bakery-painter';
import { useCanvas2D } from '@/lib/canvas-game';
import { getPointerPoint } from '@/lib/pointer';
import { savePolaroidCanvasToAlbum, showToastSafe } from '@/lib/cat-platform-adapter';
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

export function PhotoModeOverlay({
  visible,
  state,
  renderVersion,
  onUpdatePhoto,
  onOpenRename,
  onClose,
}: PhotoModeOverlayProps) {
  const artRef = useRef<ArtBundle>(createEmptyArtBundle());
  const dragRef = useRef<{ type: 'cat' | 'dessert' | 'sticker'; index: number; moved: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const pendingPrivacyResolves = useRef<PrivacyResolve[]>([]);

  const {
    canvasRef,
    ctxRef,
    canvasRectRef,
    canvasReady,
    canvasEpoch,
    initCanvas,
    resetCanvas,
  } = useCanvas2D({
    canvasId: 'photo-canvas',
    logicalWidth: PHOTO_W,
    logicalHeight: PHOTO_H,
    autoInit: false,
    fixedResolution: true,
  });

  useEffect(() => {
    if (typeof (Taro as any).onNeedPrivacyAuthorization !== 'function') return;
    (Taro as any).onNeedPrivacyAuthorization((resolve: PrivacyResolve) => {
      pendingPrivacyResolves.current.push(resolve);
      setPrivacyVisible(true);
    });
  }, []);

  const finishPrivacy = useCallback((result: PrivacyResult) => {
    const callbacks = pendingPrivacyResolves.current.splice(0);
    setPrivacyVisible(false);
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
    if (!ctx) return;
    renderPolaroidCard(ctx, artRef.current, PHOTO_W, PHOTO_H, buildSceneData(), 0.4);
  }, [buildSceneData, ctxRef]);

  useEffect(() => {
    if (!visible) {
      resetCanvas();
      return;
    }
    const timer = setTimeout(() => {
      initCanvas();
    }, 60);
    return () => clearTimeout(timer);
  }, [visible, initCanvas, resetCanvas]);

  useEffect(() => {
    if (!visible || !canvasReady) return;
    loadArtBundleForCanvas(canvasRef.current, artRef.current, () => {
      drawNow();
    });
    drawNow();
  }, [visible, canvasReady, canvasEpoch, renderVersion, drawNow, canvasRef]);

  const toFrameNorm = useCallback(
    (e: any): { nx: number; ny: number } | null => {
      const pt = getPointerPoint(e);
      if (!pt) return null;
      const rect = canvasRectRef.current;
      const rx = (pt.clientX - rect.left) / Math.max(1, rect.width);
      const ry = (pt.clientY - rect.top) / Math.max(1, rect.height);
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
        if (Math.hypot(c.x - pos.nx, c.y - pos.ny) < 0.13) {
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
    setSaving(true);
    try {
      drawNow();
      const res = await savePolaroidCanvasToAlbum(canvasRef.current);
      showToastSafe(res.message, res.ok ? 'success' : 'none');
    } finally {
      setSaving(false);
    }
  }, [canvasRef, drawNow, saving]);

  if (!visible) return null;

  const unlockedDesserts = state.dex.filter((id) => id !== 'A1' && id !== 'B1' && id !== 'C1');

  return (
    <View className="fixed inset-0 z-50 flex flex-col bg-[#FDF6EC]">
      <CustomNavSpace />
      <View className="flex flex-row items-center justify-between px-3 py-2">
        <Button
          size="sm"
          variant="outline"
          className="flex flex-row items-center gap-1 rounded-xl border-[#D5BC9D] bg-[#FFFBF4] px-3 text-xs font-bold text-[#5B3E31]"
          onClick={onClose}
        >
          <ArrowLeft size={14} color="#5B3E31" />
          <Text className="text-xs font-bold text-[#5B3E31]">返回小店</Text>
        </Button>
        <View className="flex flex-row items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="flex flex-row items-center gap-1 rounded-xl border-[#E89B4C] bg-[#FFF5E2] px-2.5 text-xs font-bold text-[#C76E24]"
            onClick={handleAutoArrange}
          >
            <Sparkles size={13} color="#C76E24" />
            <Text className="text-xs font-bold text-[#C76E24]">自动排位</Text>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="flex flex-row items-center gap-1 rounded-xl border-[#D5BC9D] bg-[#FFFBF4] px-2.5 text-xs font-bold text-[#5B3E31]"
            onClick={onOpenRename}
          >
            <Pencil size={13} color="#5B3E31" />
            <Text className="text-xs font-bold text-[#5B3E31]">改店名</Text>
          </Button>
        </View>
      </View>

      <View className="flex flex-1 items-center justify-center px-4 py-1">
        <View className="h-96 w-72 overflow-hidden rounded-2xl border-2 border-[#E5D3BC] bg-[#FFFBF4] shadow-lg">
          <Canvas
            id="photo-canvas"
            type="2d"
            className="h-full w-full"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          />
        </View>
      </View>

      <View className="flex flex-col gap-2 border-t border-[#E5D3BC] bg-[#FFFBF4] px-3 pt-2.5 pb-5">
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

        {/* 甜品陈列 */}
        {unlockedDesserts.length > 0 ? (
          <ScrollView scrollX className="whitespace-nowrap">
            <View className="flex flex-row gap-2">
              {unlockedDesserts.slice(-8).map((did) => {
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
                            y: 0.58 + Math.floor(s.photo.desserts.length / 4) * 0.12,
                          });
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
          <Button
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#558f70] bg-[#7CB798] text-xs font-bold text-white shadow-sm"
            disabled={saving}
            onClick={() => void handleSaveAlbum()}
          >
            <Download size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">{saving ? '保存中...' : '保存相册'}</Text>
          </Button>
          <Button
            openType="share"
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#b96b20] bg-[#E89B4C] text-xs font-bold text-white shadow-sm"
          >
            <Share2 size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">邀友串门</Text>
          </Button>
          <Button
            openType="share"
            dataChannel="video"
            className="flex flex-1 flex-row items-center justify-center gap-1 rounded-xl border-b-2 border-[#c85566] bg-[#F07C8C] text-xs font-bold text-white shadow-sm"
          >
            <Video size={14} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">拍抖音</Text>
          </Button>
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
              <Button
                variant="outline"
                className="flex-1 rounded-xl border-[#D5BC9D]"
                onClick={() => finishPrivacy({ event: 'disagree' })}
              >
                暂不授权
              </Button>
              <Button
                id="cat-privacy-agree"
                openType="agreePrivacyAuthorization"
                className="flex-1 rounded-xl bg-[#E89B4C] text-white"
                onAgreePrivacyAuthorization={() =>
                  finishPrivacy({ event: 'agree', buttonId: 'cat-privacy-agree' })
                }
              >
                同意保存
              </Button>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
