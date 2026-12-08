/**
 * 《猫猫甜品屋》抖音兴趣卡落地页主页面（一镜双屏完整游戏）
 * 完整承载：6×7 二合棋盘、双母体保底、15s 猫猫踩奶 Fever、幸运泡泡、5 区域翻新、
 * 6 只猫咪互动、备餐冰箱、3 槽防死锁订单、5 单礼盒、6 单 VIP、每日品鉴、定时补给、
 * 15 项成就、20 款图鉴、开放域榜单、3:4 拍立得摆拍、相册保存与好友串门模式。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, Image, Text, View } from '@tarojs/components';
import Taro, { useDidHide, useDidShow, useLoad, useShareAppMessage } from '@tarojs/taro';
import { Button } from '@open-dy/vibecoding-sdk-taro/ui/button';
import {
  Award,
  BookOpen,
  Calendar,
  Camera,
  Cat,
  Clock,
  Coins,
  Gift,
  Package,
  RefreshCw,
  Star,
  Store,
  Trash2,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from '@open-dy/lucide-taro';
import {
  CATS,
  FEVER_DURATION_MS,
  ITEMS,
  MAX_ENERGY,
  WATERCOLOR_SPRITE_SLOT,
  applyCardHandoffBonus,
  buildVisitSnapshot,
  buyMilkWithCoin,
  canClaimCatTea,
  claimAchievement,
  claimCatTea,
  claimDexReward,
  claimMealSupply,
  claimSocialEnergyRefill,
  claimTimedSupply,
  consumeItem,
  deliverDailyDish,
  deliverOrder,
  deliverVipOrder,
  findBoardIndicesForReq,
  getChainList,
  getCurrentShopTitle,
  getFridgeCapacity,
  getRedDotSummary,
  getTotalAreaProgress,
  idxOf,
  isFeverActive,
  moveOrMerge,
  parseVisitSnapshot,
  petCat,
  popBubbleWithCoin,
  rcOf,
  refreshSlot3Order,
  renovateArea,
  sellItem,
  storeInFridge,
  takeFromFridge,
  tapGenerator,
  tickTime,
  undoSell,
  type CatDef,
  type GameState,
  type VisitSnapshotParsed,
} from '@/core';
import { LANDING_ART_URLS, ORDER_ITEM_ICON_URLS } from '@/lib/art-urls';
import {
  createEmptyArtBundle,
  loadArtBundleForCanvas,
  renderBoardCanvas,
  renderShopCanvas,
  type ArtBundle,
  type BoardLayoutMetrics,
  type BoardUiOverlayState,
  type CatHitTarget,
} from '@/lib/bakery-painter';
import { useCanvas2D, useFrameScheduler } from '@/lib/canvas-game';
import { getCanvasLocalPoint } from '@/lib/pointer';
import {
  DEFAULT_SHOP_NAME,
  DEFAULT_VISIT_SHOP_NAME,
  censorShopName,
  clearVerifiedShopName,
  createBakeryAudioPlayer,
  enableShareMenuSafe,
  fetchRankBoard,
  followAwemeUserSafe,
  isShopNameVerifiedLocally,
  loadGameState,
  markVerifiedShopName,
  parseCardHandoff,
  saveGameState,
  setKeepScreenOnSafe,
  showToastSafe,
  submitRankScore,
  triggerHaptic,
  type RankListResponse,
} from '@/lib/cat-platform-adapter';
import { CustomNavSpace } from '@/components/custom-nav-space';
import { FloatingToast } from '@/components/FloatingToast';
import { GameModals, type ModalType } from '@/components/GameModals';
import { PhotoModeOverlay } from '@/components/PhotoModeOverlay';

const SHORT_ORDER_NAMES: Record<string, string> = {
  A4: '苹果派',
  A5: '提拉米苏',
  A6: '焦糖千层',
  A7: '猫耳蛋糕',
  B1: '咖啡豆',
  B2: '浓缩咖啡',
  B4: '玛奇朵',
  B5: '抹茶拿铁',
  B6: '下午茶',
  C1: '红草莓',
  C2: '草莓果酱',
  C3: '雪媚娘',
  C4: '草莓塔',
  C5: '马卡龙',
  C6: '草莓巴菲',
};

export default function IndexPage() {
  const initialNow = Date.now();
  const stateRef = useRef<GameState>(loadGameState(initialNow));
  const [renderTick, setRenderTick] = useState(0);
  const [nowMs, setNowMs] = useState(initialNow);

  const [modal, setModal] = useState<ModalType>(null);
  const [storyCat, setStoryCat] = useState<CatDef | null>(null);
  const [confirmSellIdx, setConfirmSellIdx] = useState(-1);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tutStep, setTutStep] = useState(0);

  const [rankTab, setRankTab] = useState<1 | 2>(1);
  const [rankLoading, setRankLoading] = useState(false);
  const [rankError, setRankError] = useState('');
  const [rankData, setRankData] = useState<RankListResponse | null>(null);
  const [highlightControl, setHighlightControl] = useState<null | 'supply' | 'fridge'>(null);

  const [shopBark, setShopBark] = useState('轻点两枚相同面团或拖动合并，开启治愈甜品屋~');
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [guideChainText, setGuideChainText] = useState('');
  const [visitData, setVisitData] = useState<VisitSnapshotParsed | null>(null);

  const hiddenRef = useRef(false);
  const loopActiveRef = useRef(false);
  const lastBoardTouchEndAtRef = useRef(0);
  const mountedRef = useRef(true);
  const lastActionAtRef = useRef(initialNow);
  const lastShopDrawAtRef = useRef(0);
  const boardDirtyRef = useRef(true);
  const startTimeRef = useRef(initialNow);
  const barkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rankReqIdRef = useRef(0);
  const socialRefillBusyRef = useRef(false);

  const boardMetricsRef = useRef<BoardLayoutMetrics | null>(null);
  const paintFrameNowRef = useRef<(forceShop?: boolean, forceBoard?: boolean) => void>(() => {});
  const catHitTargetsRef = useRef<CatHitTarget[]>([]);
  const visitDataRef = useRef<VisitSnapshotParsed | null>(null);
  const shopArtRef = useRef<ArtBundle>(createEmptyArtBundle());
  const boardArtRef = useRef<ArtBundle>(createEmptyArtBundle());
  const audioRef = useRef(createBakeryAudioPlayer());

  const uiRef = useRef<BoardUiOverlayState>({
    selectedIdx: -1,
    highlightGenId: null,
    hintPair: null,
    cellAnims: {},
    shakeAnims: {},
    particles: [],
    drag: null,
  });

  const shopCanvas = useCanvas2D({
    canvasId: 'shop-canvas',
    logicalWidth: 360,
    logicalHeight: 128,
    autoInit: true,
  });

  const boardCanvas = useCanvas2D({
    canvasId: 'board-canvas',
    logicalWidth: 348,
    logicalHeight: 406,
    autoInit: true,
  });

  const frameScheduler = useFrameScheduler();

  useEffect(() => {
    visitDataRef.current = visitData;
  }, [visitData]);

  const forceUiRefresh = useCallback(() => {
    boardDirtyRef.current = true;
    setNowMs(Date.now());
    setRenderTick((v) => v + 1);
    paintFrameNowRef.current(false, true);
  }, []);

  const persistNow = useCallback(() => {
    saveGameState(stateRef.current);
  }, []);

  const flashShopBark = useCallback((msg: string) => {
    setShopBark(msg);
    if (barkTimerRef.current) clearTimeout(barkTimerRef.current);
    barkTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setShopBark('');
      }
    }, 3200);
  }, []);

  const triggerCellPop = useCallback((idx: number, dur = 260) => {
    uiRef.current.cellAnims[idx] = { until: Date.now() + dur, dur };
    boardDirtyRef.current = true;
  }, []);

  const triggerCellShake = useCallback((idx: number, dur = 320) => {
    if (idx < 0) return;
    if (!uiRef.current.shakeAnims) uiRef.current.shakeAnims = {};
    uiRef.current.shakeAnims[idx] = { until: Date.now() + dur, dur };
    boardDirtyRef.current = true;
    paintFrameNowRef.current(false, true);
  }, []);

  const pulseControl = useCallback((target: 'supply' | 'fridge') => {
    setHighlightControl(target);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setHighlightControl(null);
    }, 2600);
  }, []);

  const spawnParticles = useCallback((idx: number, color = '#FFD55C', count = 8) => {
    const metrics = boardMetricsRef.current;
    if (!metrics) return;
    const rc = rcOf(idx);
    const cx = metrics.offsetX + (rc.c + 0.5) * metrics.cellSize;
    const cy = metrics.offsetY + (rc.r + 0.5) * metrics.cellSize;
    const n = Math.min(count, 12);
    const now = Date.now();
    for (let i = 0; i < n; i += 1) {
      if (uiRef.current.particles.length >= 36) uiRef.current.particles.shift();
      const ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const spd = 28 + Math.random() * 32;
      uiRef.current.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        r: 4 + Math.random() * 2.8,
        color,
        born: now,
        life: 480,
      });
    }
    boardDirtyRef.current = true;
  }, []);

  const syncRank = useCallback((board: 1 | 2, score: number) => {
    const s = stateRef.current;
    void submitRankScore({
      board,
      score,
      shopName: s.shopName,
      shopTitle: getCurrentShopTitle(s),
      cats: s.cats.unlocked.length,
      dex: s.dex.length,
    });
  }, []);

  // 初始化接收卡面交接参数 & 好友串门快照
  useLoad((query) => {
    const now = Date.now();
    const s = stateRef.current;
    tickTime(s, now);
    audioRef.current.setEnabled(!s.muted);
    enableShareMenuSafe();
    setKeepScreenOnSafe(true);

    // 0. 存量本地存档店名未核验时先降级为默认安全名，异步核验通过后再恢复展示
    if (s.shopName && s.shopName !== DEFAULT_SHOP_NAME && !isShopNameVerifiedLocally(s.shopName)) {
      const candidateShopName = s.shopName;
      s.shopName = DEFAULT_SHOP_NAME;
      void censorShopName(candidateShopName).then((res) => {
        if (!mountedRef.current) return;
        if (res.ok && res.status === 'passed' && res.shopName) {
          if (stateRef.current.shopName === DEFAULT_SHOP_NAME) {
            stateRef.current.shopName = res.shopName;
            markVerifiedShopName(res.shopName);
            persistNow();
            forceUiRefresh();
          }
        } else if (res.status === 'rejected') {
          clearVerifiedShopName();
          if (stateRef.current.shopName === DEFAULT_SHOP_NAME) {
            persistNow();
          }
        }
      });
    }

    // 1. 检查好友串门快照（先以默认安全名展示，经内容安全审核通过后再展示真实店名）
    const visitRaw = query?.visit;
    if (typeof visitRaw === 'string' && visitRaw.length > 0 && visitRaw.length <= 2400) {
      try {
        const parsed = parseVisitSnapshot(JSON.parse(decodeURIComponent(visitRaw)));
        if (parsed) {
          const rawVisitShopName = parsed.shopName;
          setVisitData({ ...parsed, shopName: DEFAULT_VISIT_SHOP_NAME });
          flashShopBark(`正在串门参观「${DEFAULT_VISIT_SHOP_NAME}」，点猫咪可以隔空打招呼哦~`);
          if (
            rawVisitShopName &&
            rawVisitShopName !== DEFAULT_VISIT_SHOP_NAME &&
            rawVisitShopName !== DEFAULT_SHOP_NAME
          ) {
            void censorShopName(rawVisitShopName).then((res) => {
              if (!mountedRef.current) return;
              if (res.ok && res.status === 'passed' && res.shopName) {
                const verifiedName = res.shopName;
                setVisitData((prev) => (prev ? { ...prev, shopName: verifiedName } : prev));
                flashShopBark(`正在串门参观「${verifiedName}」，点猫咪可以隔空打招呼哦~`);
              }
            });
          }
        }
      } catch (err) {
        console.warn('[cat-bakery] invalid visit snapshot:', err);
      }
    }

    // 2. 检查卡面热身交接（path query + Storage 双通道）
    const handoff = parseCardHandoff(query as Record<string, unknown> | undefined);
    if (handoff) {
      const bonus = applyCardHandoffBonus(s, handoff, now);
      if (bonus.applied) {
        const itemDef = bonus.giftedItemId ? ITEMS[bonus.giftedItemId] : null;
        persistNow();
        flashShopBark(
          `卡面迎新礼到账！+${bonus.bonusStar}★ +${bonus.bonusEnergy}⚡${itemDef ? `，招牌「${itemDef.name}」已入盘` : ''}`,
        );
        showToastSafe(`迎新礼 +${bonus.bonusStar}★ +${bonus.bonusEnergy}⚡`, 'success');
        if (bonus.giftedIdx >= 0) triggerCellPop(bonus.giftedIdx, 420);
      }
    }

    forceUiRefresh();
  });

  // 抖音原生转发（好友串门快照 / 拍抖音）
  useShareAppMessage((res: any) => {
    const s = stateRef.current;
    const isVideo = res?.target?.dataset?.channel === 'video' || res?.channel === 'video';
    if (isVideo) {
      return {
        channel: 'video',
        title: `来我的「${s.shopName}」一起撸猫做甜品吧！`,
        success: () => showToastSafe('已调起拍抖音', 'success'),
        fail: (err: unknown) => console.warn('[cat-bakery] video share failed:', err),
      };
    }
    const snap = buildVisitSnapshot(s);
    const encoded = encodeURIComponent(JSON.stringify(snap));
    return {
      title: `欢迎来「${s.shopName}」串门撸猫！已收留 ${s.cats.unlocked.length}/6 只猫猫~`,
      path: `pages/index/index?visit=${encoded}`,
      success: () => showToastSafe('已发出串门邀请！', 'success'),
      fail: (err: unknown) => console.warn('[cat-bakery] share failed:', err),
    };
  });

  // 同步绘制单帧（首帧立现、图集加载完成与切回前台时调用，杜绝空白帧）
  const paintFrameNow = useCallback(
    (forceShop = false, forceBoard = false) => {
      if (hiddenRef.current || !mountedRef.current) return;
      const now = Date.now();
      const timeSec = (now - startTimeRef.current) / 1000;
      const s = stateRef.current;
      const ui = uiRef.current;

      // 橱窗 15 FPS 绘制
      if (shopCanvas.ctxRef.current && (forceShop || now - lastShopDrawAtRef.current >= 66)) {
        lastShopDrawAtRef.current = now;
        const rect = shopCanvas.canvasRectRef.current;
        try {
          renderShopCanvas(
            shopCanvas.ctxRef.current,
            shopArtRef.current,
            rect.width,
            rect.height,
            s,
            timeSec,
            now,
            catHitTargetsRef.current,
            visitDataRef.current
              ? {
                  areas: visitDataRef.current.areas,
                  cats: visitDataRef.current.cats,
                  filter: visitDataRef.current.filter,
                }
              : null,
          );
        } catch (err) {
          console.error('[cat-bakery] renderShopCanvas error:', err);
        }
      }

      // 检查棋盘是否有活跃动画/泡泡/粒子/拖拽
      let hasMotion = Boolean(ui.drag?.active || ui.particles.length > 0 || ui.hintPair);
      if (!hasMotion) {
        for (const k of Object.keys(ui.cellAnims)) {
          if (ui.cellAnims[Number(k)]?.until > now) {
            hasMotion = true;
            break;
          }
        }
      }
      if (!hasMotion && ui.shakeAnims) {
        for (const k of Object.keys(ui.shakeAnims)) {
          if (ui.shakeAnims[Number(k)]?.until > now) {
            hasMotion = true;
            break;
          }
        }
      }
      if (!hasMotion) {
        for (let i = 0; i < s.board.length; i += 1) {
          if (s.board[i]?.bubbleUntil) {
            hasMotion = true;
            break;
          }
        }
      }

      if (boardCanvas.ctxRef.current && (forceBoard || boardDirtyRef.current || hasMotion)) {
        boardDirtyRef.current = false;
        const rect = boardCanvas.canvasRectRef.current;
        try {
          boardMetricsRef.current = renderBoardCanvas(
            boardCanvas.ctxRef.current,
            boardArtRef.current,
            rect.width,
            rect.height,
            s,
            ui,
            timeSec,
            now,
          );
        } catch (err) {
          console.error('[cat-bakery] renderBoardCanvas error:', err);
        }
      }
    },
    [boardCanvas.canvasRectRef, boardCanvas.ctxRef, shopCanvas.canvasRectRef, shopCanvas.ctxRef],
  );

  paintFrameNowRef.current = paintFrameNow;

  // 加载水彩原画图集到两个 Canvas
  useEffect(() => {
    if (!shopCanvas.canvasReady || !shopCanvas.canvasRef.current) return;
    loadArtBundleForCanvas(shopCanvas.canvasRef.current, shopArtRef.current, () => {
      lastShopDrawAtRef.current = 0;
      paintFrameNow(true, false);
    });
    paintFrameNow(true, false);
  }, [shopCanvas.canvasReady, shopCanvas.canvasEpoch, shopCanvas.canvasRef, paintFrameNow]);

  useEffect(() => {
    if (!boardCanvas.canvasReady || !boardCanvas.canvasRef.current) return;
    loadArtBundleForCanvas(boardCanvas.canvasRef.current, boardArtRef.current, () => {
      boardDirtyRef.current = true;
      paintFrameNow(false, true);
    });
    boardDirtyRef.current = true;
    paintFrameNow(false, true);
  }, [boardCanvas.canvasReady, boardCanvas.canvasEpoch, boardCanvas.canvasRef, paintFrameNow]);

  // 帧循环（棋盘按需重绘，橱窗 ~15fps 轻呼吸陪伴）
  const runFrame = useCallback(() => {
    if (hiddenRef.current || !mountedRef.current) {
      loopActiveRef.current = false;
      return;
    }
    paintFrameNow(false, false);
    if (hiddenRef.current || !mountedRef.current) {
      loopActiveRef.current = false;
      return;
    }
    frameScheduler.scheduleNextFrame(runFrame);
  }, [frameScheduler, paintFrameNow]);

  const startLoop = useCallback(() => {
    if (hiddenRef.current || !mountedRef.current || loopActiveRef.current) return;
    loopActiveRef.current = true;
    frameScheduler.resume();
    paintFrameNow(true, true);
    frameScheduler.scheduleNextFrame(runFrame);
  }, [frameScheduler, paintFrameNow, runFrame]);

  useEffect(() => {
    if (shopCanvas.canvasReady || boardCanvas.canvasReady) {
      boardDirtyRef.current = true;
      lastShopDrawAtRef.current = 0;
      startLoop();
    }
  }, [shopCanvas.canvasReady, boardCanvas.canvasReady, startLoop]);

  // 1 秒轻定时同步离线体力/倒计时/VIP/泡泡过期
  const startBusinessTimer = useCallback(() => {
    if (tickIntervalRef.current) return;
    tickIntervalRef.current = setInterval(() => {
      if (hiddenRef.current || !mountedRef.current) return;
      const now = Date.now();
      tickTime(stateRef.current, now);
      setNowMs(now);
      boardDirtyRef.current = true;
    }, 1000);
  }, []);

  const stopBusinessTimer = useCallback(() => {
    if (tickIntervalRef.current) {
      clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    startBusinessTimer();
    const audioPlayer = audioRef.current;
    return () => {
      mountedRef.current = false;
      loopActiveRef.current = false;
      stopBusinessTimer();
      if (barkTimerRef.current) clearTimeout(barkTimerRef.current);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      frameScheduler.suspend();
      audioPlayer.destroy();
      setKeepScreenOnSafe(false);
    };
  }, [frameScheduler, startBusinessTimer, stopBusinessTimer]);

  // 严格遵守 canvas-2d.md 生命周期：切后台停止一切渲染循环与音效，回前台幂等恢复
  useDidHide(() => {
    if (hiddenRef.current) return;
    hiddenRef.current = true;
    loopActiveRef.current = false;
    console.log('[cat-bakery] page hide: suspend render loop & audio');
    frameScheduler.suspend();
    shopCanvas.setHidden(true);
    boardCanvas.setHidden(true);
    stopBusinessTimer();
    audioRef.current.stopAll();
    setKeepScreenOnSafe(false);
    persistNow();
  });

  useDidShow(() => {
    if (!hiddenRef.current) return;
    hiddenRef.current = false;
    console.log('[cat-bakery] page show: resume render loop');
    shopCanvas.setHidden(false);
    boardCanvas.setHidden(false);
    tickTime(stateRef.current, Date.now());
    setKeepScreenOnSafe(true);
    startBusinessTimer();
    if (!shopCanvas.canvasReady) shopCanvas.initCanvas();
    if (!boardCanvas.canvasReady) boardCanvas.initCanvas();
    boardDirtyRef.current = true;
    lastShopDrawAtRef.current = 0;
    startLoop();
    forceUiRefresh();
  });

  // 棋盘坐标命中换算（同时正确处理真机 Canvas 局部坐标 touch.x/y 与视口坐标 clientX/detail.x）
  const getCellFromTouch = useCallback(
    (e: any): { idx: number; x: number; y: number } | null => {
      const local = getCanvasLocalPoint(e, boardCanvas.canvasRectRef.current);
      const metrics = boardMetricsRef.current;
      if (!local || !metrics) return null;
      const { x, y } = local;
      const col = Math.floor((x - metrics.offsetX) / metrics.cellSize);
      const row = Math.floor((y - metrics.offsetY) / metrics.cellSize);
      if (col < 0 || col >= 6 || row < 0 || row >= 7) {
        return { idx: -1, x, y };
      }
      return { idx: idxOf(row, col), x, y };
    },
    [boardCanvas.canvasRectRef],
  );

  const selectCell = useCallback((idx: number) => {
    uiRef.current.selectedIdx = idx;
    uiRef.current.highlightGenId = null;
    setSelectedIdx(idx);
    setGuideChainText('');
    boardDirtyRef.current = true;
    paintFrameNowRef.current(false, true);
  }, []);

  const handleGeneratorTap = useCallback(
    (idx: number) => {
      const s = stateRef.current;
      const res = tapGenerator(s, idx, Date.now());
      if (!res.ok) {
        audioRef.current.play('error');
        triggerHaptic('light');
        triggerCellShake(idx, 300);
        if (res.reason === 'no_energy') {
          pulseControl('supply');
          setModal('noEnergy');
        } else if (res.reason === 'board_full') {
          pulseControl('fridge');
          showToastSafe('棋盘摆满啦，可存进「冰箱」或出售腾位~', 'warn');
        } else {
          showToastSafe(res.message || '暂时无法出料', 'warn');
        }
        return;
      }
      audioRef.current.play('spawn');
      triggerHaptic('light');
      triggerCellPop(idx, 180);
      triggerCellPop(res.toIdx, 280);
      spawnParticles(res.toIdx, '#FFF2C6', 6);
      if (res.newDex) {
        const def = ITEMS[res.itemId];
        flashShopBark(`新图鉴解锁「${def?.name || res.itemId}」！快去图鉴领星星~`);
      }
      persistNow();
      forceUiRefresh();
    },
    [flashShopBark, forceUiRefresh, persistNow, pulseControl, spawnParticles, triggerCellPop, triggerCellShake],
  );

  const executeMoveOrMerge = useCallback(
    (fromIdx: number, toIdx: number) => {
      const s = stateRef.current;
      const res = moveOrMerge(s, fromIdx, toIdx, Date.now());
      if (!res.ok) {
        audioRef.current.play('error');
        triggerHaptic('light');
        triggerCellShake(toIdx, 320);
        if (fromIdx !== toIdx) triggerCellShake(fromIdx, 240);
        const dst = s.board[toIdx];
        if (dst && dst.lock > 0) {
          showToastSafe(dst.lock === 2 ? '爱心锁链格：需在旁边合成 2 次或翻新解锁' : '蛛网未破：在它旁边合成 1 次即可扫开');
        } else if (dst && dst.bubbleUntil) {
          showToastSafe('幸运泡泡格不可放入，点击泡泡可用金币戳破');
        } else if (dst && s.board[fromIdx] && dst.id === s.board[fromIdx]!.id && !ITEMS[dst.id]?.next) {
          showToastSafe('该甜品已达最高阶，可交付订单或存入冰箱');
        } else {
          showToastSafe('不同甜品无法合成哦，找两枚相同的合并吧');
        }
        return;
      }
      if (res.action === 'merge') {
        audioRef.current.play(res.feverTriggered || res.newDex ? 'unlock' : 'merge');
        triggerHaptic(res.resultLevel >= 5 || res.combo >= 3 ? 'medium' : 'light');
        triggerCellPop(toIdx, 300);
        spawnParticles(toIdx, res.combo >= 2 ? '#F07C8C' : '#FFD55C', res.combo >= 2 ? 12 : 8);

        if (res.broken.length > 0) {
          for (let b = 0; b < res.broken.length; b += 1) {
            triggerCellPop(res.broken[b].idx, 320);
            spawnParticles(res.broken[b].idx, '#FFFBF4', 6);
          }
          flashShopBark('咔嚓！相邻蛛网扫开啦，白嫖新甜品！');
        }
        if (res.feverTriggered) {
          flashShopBark('猫猫踩奶时间开启！10 秒点机器 0 体力 + 双倍暴击！');
          showToastSafe('猫猫踩奶 Fever 10s！', 'success');
        } else if (res.newDex) {
          const def = ITEMS[res.resultId];
          flashShopBark(`解锁新甜品「${def?.name || res.resultId}」！快去图鉴领奖~`);
        } else if (res.combo >= 2) {
          flashShopBark(`超棒 ${res.combo} 连合！呼噜治愈槽快速充能中~`);
        }
        if (res.bubbleIdx >= 0) {
          triggerCellPop(res.bubbleIdx, 320);
          showToastSafe('冒出幸运泡泡！点击可用金币收副本');
        }
        selectCell(toIdx);
      } else {
        triggerCellPop(toIdx, 180);
        selectCell(toIdx);
      }
      persistNow();
      forceUiRefresh();
    },
    [flashShopBark, forceUiRefresh, persistNow, selectCell, spawnParticles, triggerCellPop, triggerCellShake],
  );

  // 棋盘触摸事件（同时完美支持拖拽合并 & 双次点击合并）
  const handleBoardTouchStart = useCallback(
    (e: any) => {
      if (modal || photoOpen) return;
      const hit = getCellFromTouch(e);
      if (!hit || hit.idx < 0) return;
      lastActionAtRef.current = Date.now();
      uiRef.current.hintPair = null;

      const cell = stateRef.current.board[hit.idx];
      if (cell && cell.lock === 0 && !cell.bubbleUntil) {
        uiRef.current.drag = {
          fromIdx: hit.idx,
          startX: hit.x,
          startY: hit.y,
          x: hit.x,
          y: hit.y,
          active: false,
        };
      } else {
        uiRef.current.drag = null;
      }
    },
    [getCellFromTouch, modal, photoOpen],
  );

  const handleBoardTouchMove = useCallback(
    (e: any) => {
      const drag = uiRef.current.drag;
      if (!drag) return;
      const hit = getCellFromTouch(e);
      if (!hit) return;
      drag.x = hit.x;
      drag.y = hit.y;
      if (!drag.active && Math.hypot(hit.x - drag.startX, hit.y - drag.startY) > 10) {
        drag.active = true;
      }
      if (drag.active) {
        boardDirtyRef.current = true;
      }
    },
    [getCellFromTouch],
  );

  const handleBoardDiscreteTap = useCallback(
    (cellIdx: number) => {
      lastActionAtRef.current = Date.now();
      uiRef.current.hintPair = null;

      // 离散轻点（兼容点击二合、点母体出料、点消耗品、点幸运泡泡）
      const s = stateRef.current;
      const cell = s.board[cellIdx];
      const prevIdx = uiRef.current.selectedIdx;

      if (!cell) {
        // 若之前选中了自由棋子，点空格直接移过去
        if (prevIdx >= 0 && s.board[prevIdx] && s.board[prevIdx]!.lock === 0 && !s.board[prevIdx]!.bubbleUntil) {
          executeMoveOrMerge(prevIdx, cellIdx);
          return;
        }
        selectCell(-1);
        return;
      }

      if (cell.lock > 0) {
        audioRef.current.play('error');
        triggerHaptic('light');
        triggerCellShake(cellIdx, 320);
        showToastSafe(cell.lock === 2 ? '锁链礼盒：相邻合成 2 次或翻新解锁' : '薄尘蛛网：在它旁边合成 1 次即可扫开');
        return;
      }

      if (cell.bubbleUntil) {
        selectCell(cellIdx);
        return;
      }

      // 母体生成器：直接点即弹出食材，同时选中查看状态
      if (cell.id === 'G1' || cell.id === 'G2') {
        selectCell(cellIdx);
        handleGeneratorTap(cellIdx);
        return;
      }

      // 若已有选中的另一枚同款可合成甜品 -> 一键点击二合！
      if (prevIdx >= 0 && prevIdx !== cellIdx) {
        const prevCell = s.board[prevIdx];
        const prevDef = prevCell ? ITEMS[prevCell.id] : null;
        if (prevCell && prevCell.lock === 0 && !prevCell.bubbleUntil && prevCell.id === cell.id && prevDef?.next) {
          executeMoveOrMerge(prevIdx, cellIdx);
          return;
        }
      }

      // 消耗品二次点击直接使用
      const def = ITEMS[cell.id];
      if (def?.isConsumable && prevIdx === cellIdx) {
        const cRes = consumeItem(s, cellIdx, Date.now());
        if (cRes.ok) {
          audioRef.current.play('order');
          triggerHaptic('light');
          showToastSafe(cRes.type === 'energy' ? `回复 +${cRes.gained}⚡ 体力！` : `收获 +${cRes.gained}★ 装潢星！`, 'success');
          selectCell(-1);
          persistNow();
          forceUiRefresh();
        }
        return;
      }

      selectCell(cellIdx);
    },
    [executeMoveOrMerge, forceUiRefresh, handleGeneratorTap, persistNow, selectCell, triggerCellShake],
  );

  const handleBoardTouchEnd = useCallback(
    (e: any) => {
      lastBoardTouchEndAtRef.current = Date.now();
      const drag = uiRef.current.drag;
      uiRef.current.drag = null;
      boardDirtyRef.current = true;

      const hit = getCellFromTouch(e);
      if (!hit || hit.idx < 0) return;

      // 1. 真实拖拽松手
      if (drag && drag.active) {
        if (hit.idx !== drag.fromIdx) {
          executeMoveOrMerge(drag.fromIdx, hit.idx);
        }
        return;
      }

      // 2. 离散轻点
      handleBoardDiscreteTap(hit.idx);
    },
    [executeMoveOrMerge, getCellFromTouch, handleBoardDiscreteTap],
  );

  // 兼容网页预览 / 非触摸端点击棋盘（带 350ms 防抖避免真机与 onTouchEnd 双重触发）
  const handleBoardClick = useCallback(
    (e: any) => {
      if (modal || photoOpen) return;
      if (Date.now() - lastBoardTouchEndAtRef.current < 350) return;
      const hit = getCellFromTouch(e);
      if (!hit || hit.idx < 0) return;
      handleBoardDiscreteTap(hit.idx);
    },
    [getCellFromTouch, handleBoardDiscreteTap, modal, photoOpen],
  );

  // 点击顶部橱窗摸猫互动
  const handleShopTap = useCallback(
    (e: any) => {
      const local = getCanvasLocalPoint(e, shopCanvas.canvasRectRef.current);
      if (!local) return;
      const { x, y } = local;

      let hitCatId = -1;
      for (let i = 0; i < catHitTargetsRef.current.length; i += 1) {
        const t = catHitTargetsRef.current[i];
        if (Math.hypot(x - t.x, y - t.y) <= t.r + 12) {
          hitCatId = t.id;
          break;
        }
      }
      if (hitCatId === -1 && catHitTargetsRef.current.length > 0) {
        hitCatId = catHitTargetsRef.current[0].id;
      }
      if (hitCatId <= 0) return;

      if (visitDataRef.current) {
        const cDef = CATS[hitCatId - 1];
        audioRef.current.play('pet');
        triggerHaptic('light');
        flashShopBark(`你隔空摸了好友的「${cDef?.name || '小猫'}」：呼噜呼噜，欢迎常来串门♥`);
        return;
      }

      const res = petCat(stateRef.current, hitCatId, Date.now());
      if (res.ok) {
        audioRef.current.play(res.feverTriggered ? 'unlock' : 'pet');
        triggerHaptic('light');
        const cDef = CATS[hitCatId - 1];
        if (res.feverTriggered) {
          flashShopBark(`${cDef?.name}开心踩奶！10 秒猫猫踩奶 Fever 开启！`);
        } else if (res.energyGain > 0) {
          flashShopBark(`${cDef?.name}：「${res.bark}」(+${res.energyGain}⚡)`);
        } else {
          flashShopBark(`${cDef?.name}：「${res.bark}」`);
        }
        persistNow();
        forceUiRefresh();
      }
    },
    [flashShopBark, forceUiRefresh, persistNow, shopCanvas.canvasRectRef],
  );

  const showChainGuide = useCallback((itemId: string) => {
    const def = ITEMS[itemId];
    if (!def) return;
    const list = getChainList(itemId);
    const names = list.slice(0, Math.min(list.length, def.level)).map((id) => ITEMS[id]?.name || id);
    uiRef.current.selectedIdx = -1;
    uiRef.current.highlightGenId = def.gen || 'G1';
    setSelectedIdx(-1);
    setGuideChainText(`${def.name} 路线：${names.join(' → ')}`);
    boardDirtyRef.current = true;
    paintFrameNowRef.current(false, true);
  }, []);

  const openLeaderboard = useCallback(async (tab: 1 | 2) => {
    const reqId = ++rankReqIdRef.current;
    setRankTab(tab);
    setModal('rank');
    setRankError('');
    setRankLoading(true);
    try {
      const data = await fetchRankBoard(tab);
      if (!mountedRef.current || reqId !== rankReqIdRef.current) return;
      if (!data) {
        setRankError('网络开小差，暂时无法拉取榜单');
      } else {
        setRankData(data);
      }
    } catch {
      if (!mountedRef.current || reqId !== rankReqIdRef.current) return;
      setRankError('网络异常，请点击重新加载');
    } finally {
      if (mountedRef.current && reqId === rankReqIdRef.current) {
        setRankLoading(false);
      }
    }
  }, []);

  const closeModal = useCallback(() => {
    rankReqIdRef.current += 1;
    setRankLoading(false);
    setModal(null);
  }, []);

  const performSell = useCallback(
    (idx: number) => {
      const res = sellItem(stateRef.current, idx, Date.now());
      if (!res.ok) {
        audioRef.current.play('error');
        showToastSafe('该物品不可出售');
        return;
      }
      audioRef.current.play('spawn');
      triggerHaptic('light');
      showToastSafe(
        res.bonusEnergy > 0
          ? `出售 +${res.coin}币，整洁返体 +1⚡（3秒内可撤销）`
          : `出售 +${res.coin}币（3秒内可撤销）`,
      );
      selectCell(-1);
      persistNow();
      forceUiRefresh();
    },
    [forceUiRefresh, persistNow, selectCell],
  );

  const s = stateRef.current;
  const feverOn = isFeverActive(s, nowMs);
  const feverPct = feverOn
    ? Math.max(0, Math.min(100, ((s.feverUntil - nowMs) / FEVER_DURATION_MS) * 100))
    : s.feverMeter || 0;
  const teaReady = canClaimCatTea(s, nowMs);
  const dots = getRedDotSummary(s, nowMs);
  const selectedCell = selectedIdx >= 0 ? s.board[selectedIdx] : null;
  const selectedDef = selectedCell ? ITEMS[selectedCell.id] : null;
  const hasUndo = Boolean(s.lastUndo && nowMs <= s.lastUndo.expiresAt);
  const showItemStrip = Boolean(selectedCell || guideChainText || hasUndo);
  const hasVisitBanner = Boolean(visitData);
  const hasVipBanner = Boolean(s.vipOrder && s.vipOrder.expiresAt > nowMs);

  const isCompactScreen = (() => {
    try {
      const info = typeof Taro.getSystemInfoSync === 'function' ? Taro.getSystemInfoSync() : null;
      return Boolean(info && info.windowHeight > 0 && info.windowHeight <= 660);
    } catch {
      return false;
    }
  })();

  // 布局高度受横幅影响时，同步重测两个 Canvas 的 rect 与缓冲尺寸，杜绝触摸错位
  useEffect(() => {
    if (!boardCanvas.canvasReady) return;
    const timer = setTimeout(() => {
      shopCanvas.refreshLayout(() => paintFrameNowRef.current(true, false));
      boardCanvas.refreshLayout(() => paintFrameNowRef.current(false, true));
    }, 60);
    return () => clearTimeout(timer);
  }, [hasVisitBanner, hasVipBanner, photoOpen, boardCanvas, shopCanvas]);

  return (
    <View className="flex h-screen w-full flex-col overflow-hidden bg-[#FDF6EC] text-[#5B3E31]">
      <CustomNavSpace />

      {/* 串门参观横幅 */}
      {visitData ? (
        <View className="mx-3 mb-1 flex flex-row items-center justify-between rounded-xl bg-[#FFE9EE] px-3 py-1.5">
          <Text className="text-xs font-bold text-[#8B3345]">
            正在串门「{visitData.shopName}」· ★{visitData.starSum}
          </Text>
          <Button
            size="sm"
            className="h-6 rounded-lg bg-[#E89B4C] px-2.5 text-xs font-bold text-white"
            onClick={() => {
              setVisitData(null);
              flashShopBark('欢迎回到自己的猫猫甜品屋！');
            }}
          >
            我也要开店
          </Button>
        </View>
      ) : null}

      {/* 顶部 HUD + 双态音效开关 */}
      <View className="flex shrink-0 flex-row items-center justify-between px-3 py-1">
        <View className="flex flex-row items-center gap-1.5">
          <View
            className={
              feverOn
                ? 'flex flex-row items-center gap-1 rounded-full border border-[#F07C8C] bg-[#FFEDF1] px-2 py-0.5'
                : s.en <= 10
                  ? 'flex flex-row items-center gap-1 rounded-full border border-[#F07C8C] bg-[#FFF4F6] px-2 py-0.5'
                  : 'flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2 py-0.5'
            }
            onClick={() => {
              if (!feverOn) setModal('noEnergy');
            }}
          >
            <Zap size={13} color={feverOn || s.en <= 10 ? '#EB5E74' : '#E89B4C'} strokeWidth={2.4} />
            <Text className="text-xs font-bold text-[#5B3E31]">
              {feverOn
                ? `踩奶 ${Math.max(1, Math.ceil((s.feverUntil - nowMs) / 1000))}s`
                : `${s.en}/${MAX_ENERGY}`}
            </Text>
            {!feverOn && s.en < MAX_ENERGY ? (
              <Text className="text-xs font-bold text-[#E89B4C]">+</Text>
            ) : null}
          </View>
          <View className="flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2 py-0.5">
            <Star size={13} color="#E89B4C" strokeWidth={2.4} />
            <Text className="text-xs font-bold text-[#5B3E31]">{s.star}</Text>
          </View>
          <View className="flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2 py-0.5">
            <Coins size={13} color="#D9863B" strokeWidth={2.2} />
            <Text className="text-xs font-bold text-[#5B3E31]">{s.coin}</Text>
          </View>
          <View className="flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2 py-0.5">
            <Cat size={13} color="#F07C8C" strokeWidth={2.2} />
            <Text className="text-xs font-bold text-[#5B3E31]">{s.cats.unlocked.length}/6</Text>
          </View>
        </View>

        <View
          className="flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2 py-0.5"
          onClick={() => {
            s.muted = !s.muted;
            audioRef.current.setEnabled(!s.muted);
            persistNow();
            forceUiRefresh();
          }}
        >
          {s.muted ? (
            <VolumeX size={13} color="#9C7A65" strokeWidth={2.2} />
          ) : (
            <Volume2 size={13} color="#5B3E31" strokeWidth={2.2} />
          )}
          <Text className="text-xs font-semibold text-[#5B3E31]">{s.muted ? '音效关' : '音效开'}</Text>
        </View>
      </View>

      {/* 呼噜 Fever 进度条 */}
      <View className="mx-3 mb-1.5 h-1.5 shrink-0 overflow-hidden rounded-full bg-[#EFE1CD]">
        <View
          className={feverOn ? 'h-full rounded-full bg-[#F07C8C]' : 'h-full rounded-full bg-[#E89B4C]'}
          style={{ width: `${Math.round(feverPct)}%` }}
        />
      </View>

      {/* 上半屏：法式甜品店实景橱窗 Canvas */}
      <View
        className={
          isCompactScreen
            ? 'relative mx-3 mb-1 h-20 shrink-0 overflow-hidden rounded-2xl border-2 border-[#E5D3BC] bg-[#F5E6D3]'
            : 'relative mx-3 mb-1.5 h-32 shrink-0 overflow-hidden rounded-2xl border-2 border-[#E5D3BC] bg-[#F5E6D3]'
        }
      >
        <Canvas
          id="shop-canvas"
          type="2d"
          className="h-full w-full"
          style={{ pointerEvents: modal || photoOpen ? 'none' : 'auto' }}
          onClick={handleShopTap}
        />

        {shopCanvas.canvasInitFailed ? (
          <View className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#F5E6D3]/95">
            <Text className="text-xs font-semibold text-[#7E5E4B]">橱窗画布加载异常</Text>
            <View
              className="rounded-full bg-[#E89B4C] px-3 py-0.5"
              onClick={() => shopCanvas.initCanvas(0)}
            >
              <Text className="text-xs font-bold text-white">点击重试</Text>
            </View>
          </View>
        ) : !shopCanvas.canvasReady ? (
          <View className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#F5E6D3]/75">
            <Text className="text-xs text-[#9C7A65]">甜品橱窗布景中...</Text>
          </View>
        ) : null}

        {/* 缺体力时浮现猫猫下午茶 */}
        {teaReady ? (
          <View
            className="absolute top-2 left-2 flex flex-row items-center gap-1 rounded-full bg-[#7CB798] px-2.5 py-1 shadow"
            onClick={() => {
              const r = claimCatTea(s, Date.now());
              if (r.ok) {
                audioRef.current.play('order');
                flashShopBark('蹭到一杯热乎猫猫下午茶，体力 +10⚡！');
                persistNow();
                forceUiRefresh();
              }
            }}
          >
            <Zap size={12} color="#FFFFFF" />
            <Text className="text-xs font-bold text-white">蹭猫猫茶 +10</Text>
          </View>
        ) : null}

        {/* 右上晒小店入口 */}
        <View
          className="absolute top-2 right-2 flex flex-row items-center gap-1 rounded-full border border-[#E89B4C] bg-[#FFFBF4]/95 px-2.5 py-1 shadow-sm"
          onClick={() => setPhotoOpen(true)}
        >
          <Camera size={12} color="#C76E24" strokeWidth={2.2} />
          <Text className="text-xs font-bold text-[#5B3E31]">晒小店</Text>
        </View>

        {/* 猫咪气泡字幕 */}
        {shopBark ? (
          <View className="absolute right-2 bottom-1.5 left-2 rounded-xl bg-[#5B3E31]/80 px-2.5 py-1">
            <Text className="block truncate text-center text-xs font-medium text-[#FFFBF4]">{shopBark}</Text>
          </View>
        ) : null}
      </View>

      {/* 连单礼盒 + 补给 / 成就快捷条（今日品鉴并入右侧订单卡，还原原版清爽排布） */}
      <View className="mx-3 mb-1.5 flex shrink-0 flex-row items-center justify-between gap-1.5">
        <View className="flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFF3DE] px-2.5 py-0.5">
          <Gift size={12} color="#C76E24" />
          <Text className="text-xs font-bold text-[#8F4F1C]">连单礼盒 {s.orderStreak}/5</Text>
        </View>

        <View className="flex flex-row items-center gap-1.5">
          <View
            className={
              highlightControl === 'supply'
                ? 'relative flex flex-row items-center gap-1 rounded-full border-2 border-[#F07C8C] bg-[#FFEDF1] px-2.5 py-0.5 shadow-sm'
                : 'relative flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2.5 py-0.5'
            }
            onClick={() => {
              setHighlightControl(null);
              setModal('supply');
            }}
          >
            <Clock size={12} color="#5B3E31" />
            <Text className="text-xs font-bold text-[#5B3E31]">补给</Text>
            {dots.supply > 0 ? <View className="h-2 w-2 rounded-full bg-[#F07C8C]" /> : null}
          </View>
          <View
            className="relative flex flex-row items-center gap-1 rounded-full border border-[#E5D3BC] bg-[#FFFBF4] px-2.5 py-0.5"
            onClick={() => setModal('ach')}
          >
            <Award size={12} color="#C76E24" />
            <Text className="text-xs font-bold text-[#5B3E31]">成就</Text>
            {dots.ach > 0 ? <View className="h-2 w-2 rounded-full bg-[#F07C8C]" /> : null}
          </View>
        </View>
      </View>

      {/* VIP 限时双倍加急横幅 */}
      {s.vipOrder && nowMs < s.vipOrder.expiresAt ? (
        <View className="mx-3 mb-1.5 flex shrink-0 flex-row items-center justify-between gap-2 rounded-xl border border-[#F07C8C] bg-[#FFEDF1] px-2.5 py-1.5">
          <Text className="min-w-0 flex-1 truncate whitespace-nowrap text-xs font-bold text-[#8B3345]">
            VIP {s.vipOrder.customer} 要「
            {SHORT_ORDER_NAMES[s.vipOrder.req] || ITEMS[s.vipOrder.req]?.name || s.vipOrder.req}」★
            {s.vipOrder.star} ({Math.max(1, Math.ceil((s.vipOrder.expiresAt - nowMs) / 1000))}s)
          </Text>
          <Button
            size="sm"
            className="h-6 shrink-0 whitespace-nowrap rounded-lg bg-[#F07C8C] px-2.5 text-xs font-bold text-white"
            onClick={() => {
              const ready = Boolean(findBoardIndicesForReq(s.board, [s.vipOrder!.req]));
              if (!ready) {
                showChainGuide(s.vipOrder!.req);
                return;
              }
              const r = deliverVipOrder(s, Date.now());
              if (r.ok) {
                audioRef.current.play('unlock');
                triggerHaptic('heavy');
                flashShopBark(`VIP 盛赞！双倍获得 ★${r.star} 和 +${r.coin} 币！`);
                syncRank(1, s.starSum);
                persistNow();
                forceUiRefresh();
              }
            }}
          >
            {findBoardIndicesForReq(s.board, [s.vipOrder.req]) ? '双倍交付' : '看路线'}
          </Button>
        </View>
      ) : null}

      {/* 3 槽订单 + 右侧今日品鉴卡（还原原版紧凑单行排版，双品横排不换行、不占高度） */}
      <View className="mx-3 mb-1.5 flex shrink-0 flex-row items-stretch gap-1.5">
        {s.orders.map((order) => {
          const matched = Boolean(findBoardIndicesForReq(s.board, order.req));
          const isDual = order.req.length > 1;
          return (
            <View
              key={order.id}
              className={
                matched
                  ? 'flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-xl border border-[#7CB798] bg-[#EEF9F2] px-1.5 py-1'
                  : 'flex min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-xl border border-[#E5D3BC] bg-[#FFFBF4] px-1.5 py-1'
              }
              onClick={() => {
                if (matched) {
                  const res = deliverOrder(s, order.id, Date.now());
                  if (res.ok) {
                    audioRef.current.play(res.streakChest ? 'unlock' : 'order');
                    triggerHaptic('medium');
                    flashShopBark(`交付成功！获得 ★${res.star} 和 +${res.energy}⚡`);
                    if (res.streakChest) {
                      showToastSafe('连单礼盒！送鲜奶壶+银星罐+25币', 'success');
                    } else if (res.droppedMilkIdx >= 0) {
                      triggerCellPop(res.droppedMilkIdx, 320);
                      showToastSafe('完成 3 单！空投 1 瓶小猫奶瓶');
                    }
                    if (res.spawnedVip) {
                      showToastSafe('神秘 VIP 到店！2 分钟双倍星');
                    }
                    syncRank(1, s.starSum);
                    persistNow();
                    forceUiRefresh();
                  }
                } else {
                  const missingReq =
                    order.req.find((id) => !findBoardIndicesForReq(s.board, [id])) || order.req[0];
                  showChainGuide(missingReq);
                }
              }}
            >
              <View className="flex h-4 shrink-0 flex-row items-center justify-between gap-0.5 overflow-hidden">
                <Text className="min-w-0 flex-1 truncate whitespace-nowrap text-xs font-bold leading-none text-[#7E5E4B]">
                  {order.customer}
                </Text>
                {order.slot === 2 ? (
                  <View
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#F3E6D3]"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rf = refreshSlot3Order(s, Date.now());
                      if (rf.ok) {
                        audioRef.current.play('spawn');
                        showToastSafe('已免费换了一张新招牌单~');
                        persistNow();
                        forceUiRefresh();
                      } else {
                        audioRef.current.play('error');
                        showToastSafe(`换单冷却中（${rf.waitSec || 10}秒后可换）`);
                      }
                    }}
                  >
                    <RefreshCw size={10} color="#5B3E31" />
                  </View>
                ) : null}
              </View>

              <View className="my-1 flex h-6 shrink-0 flex-row flex-nowrap items-center gap-1 overflow-hidden">
                {order.req.map((reqId, j) => {
                  const def = ITEMS[reqId];
                  const hasOne = Boolean(findBoardIndicesForReq(s.board, [reqId]));
                  const label = SHORT_ORDER_NAMES[reqId] || def?.name || reqId;
                  const iconUrl = ORDER_ITEM_ICON_URLS[reqId];
                  const slot = WATERCOLOR_SPRITE_SLOT[reqId];
                  return (
                    <View
                      key={`${reqId}-${j}`}
                      className={`flex h-6 min-w-0 flex-1 flex-row items-center overflow-hidden rounded-md ${
                        isDual ? 'gap-0.5 px-0.5' : 'gap-1 px-1'
                      } ${hasOne ? 'bg-[#D7EFE1]' : 'bg-[#F6EBDC]'}`}
                    >
                      {iconUrl ? (
                        <Image src={iconUrl} mode="aspectFit" className="h-3.5 w-3.5 shrink-0" />
                      ) : slot ? (
                        <View className="relative h-3.5 w-3.5 shrink-0 overflow-hidden rounded-sm">
                          <Image
                            src={LANDING_ART_URLS.sprites}
                            mode="scaleToFill"
                            style={{
                              position: 'absolute',
                              width: '98px',
                              height: '56px',
                              left: `${-slot.col * 14}px`,
                              top: `${-slot.row * 14}px`,
                              maxWidth: 'none',
                            }}
                          />
                        </View>
                      ) : null}
                      <Text
                        className={
                          hasOne
                            ? 'min-w-0 flex-1 truncate whitespace-nowrap text-xs font-bold leading-none text-[#2B6B4F]'
                            : 'min-w-0 flex-1 truncate whitespace-nowrap text-xs font-semibold leading-none text-[#5B3E31]'
                        }
                      >
                        {label}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <View className="flex h-4 shrink-0 flex-row items-center justify-between gap-1 overflow-hidden">
                <Text className="min-w-0 truncate whitespace-nowrap text-xs font-bold leading-none text-[#C76E24]">
                  {matched ? `★${order.star}` : `★${order.star} ⚡+${order.en}`}
                </Text>
                {matched ? (
                  <View className="flex h-4 shrink-0 items-center justify-center rounded-full bg-[#68AF8D] px-1.5">
                    <Text className="whitespace-nowrap text-xs font-bold leading-none text-white">
                      交付
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}

        {/* 右侧第 4 格：今日品鉴入口卡 */}
        <View
          className={`flex shrink-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-[#E89B4C] bg-[#FFF8EB] px-1 py-1 ${
            isCompactScreen ? 'w-[56px]' : 'w-[66px]'
          }`}
          onClick={() => setModal('daily')}
        >
          <Text className="whitespace-nowrap text-xs font-bold leading-none text-[#8F4F1C]">
            今日品鉴
          </Text>
          <View className="flex flex-row items-center gap-0.5">
            <Calendar size={11} color="#C76E24" />
            <Text className="whitespace-nowrap text-xs font-semibold leading-none text-[#9C7A65]">
              {s.daily.done ? '已完' : `${s.daily.delivered.filter(Boolean).length}/3`}
            </Text>
          </View>
        </View>
      </View>

      {/* 下半屏：完整 6×7 Merge-2 棋盘 Canvas */}
      <View className="relative flex flex-1 items-center justify-center px-3 min-h-0">
        <Canvas
          id="board-canvas"
          type="2d"
          className="h-full w-full"
          style={{ pointerEvents: modal || photoOpen ? 'none' : 'auto' }}
          onClick={handleBoardClick}
          onTouchStart={handleBoardTouchStart}
          onTouchMove={handleBoardTouchMove}
          onTouchEnd={handleBoardTouchEnd}
          onTouchCancel={() => {
            uiRef.current.drag = null;
            boardDirtyRef.current = true;
            paintFrameNowRef.current(false, true);
          }}
        />
        {boardCanvas.canvasInitFailed ? (
          <View className="absolute inset-3 flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#E5D3BC] bg-[#FDF6EC]/95">
            <Text className="text-sm font-bold text-[#5B3E31]">棋盘画布加载失败</Text>
            <Text className="text-xs text-[#9C7A65]">点击下方按钮即可重新初始化棋盘</Text>
            <Button
              size="sm"
              className="rounded-xl bg-[#E89B4C] px-4 text-xs font-bold text-white"
              onClick={() => boardCanvas.initCanvas(0)}
            >
              重新加载棋盘
            </Button>
          </View>
        ) : !boardCanvas.canvasReady ? (
          <View className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl bg-[#FDF6EC]/80">
            <Text className="text-xs font-semibold text-[#9C7A65]">正在摆放奶油烘焙棋盘...</Text>
          </View>
        ) : null}
      </View>

      {/* 底部栏：固定高度防棋盘跳动（5 大经营入口 / 选中物品与合成路线操作条） */}
      <View
        className={
          isCompactScreen
            ? 'flex h-16 shrink-0 flex-col justify-center border-t border-[#E5D3BC] bg-[#FFFBF4] px-3 py-1'
            : 'flex h-20 shrink-0 flex-col justify-center border-t border-[#E5D3BC] bg-[#FFFBF4] px-3 pt-1.5 pb-4'
        }
      >
        {showItemStrip ? (
          <View className="flex flex-row items-center justify-between gap-2 py-1">
            <View className="flex flex-1 flex-col min-w-0">
              {selectedCell && selectedDef ? (
                <>
                  <Text className="truncate text-xs font-bold text-[#5B3E31]">
                    {selectedDef.name} · Lv.{selectedDef.level}
                    {selectedCell.bubbleUntil ? '（幸运泡泡）' : ''}
                  </Text>
                  <Text className="truncate text-xs text-[#9C7A65]">
                    {selectedDef.isGenerator
                      ? `剩余充能 ${s.gen[selectedDef.id as 'G1' | 'G2'].chg} 格 · 轻点出料`
                      : selectedDef.isConsumable
                        ? `点击使用立即获得 +${selectedDef.value}${selectedDef.consumeType === 'energy' ? '⚡' : '★'}`
                        : `路线：${getChainList(selectedDef.id)
                            .slice(0, Math.min(4, selectedDef.level + 1))
                            .map((id) => ITEMS[id]?.name || id)
                            .join('→')}`}
                  </Text>
                </>
              ) : guideChainText ? (
                <Text className="truncate text-xs font-bold text-[#C76E24]">{guideChainText}</Text>
              ) : (
                <Text className="text-xs font-semibold text-[#7E5E4B]">刚刚出售了甜品，3 秒内可撤销</Text>
              )}
            </View>

            <View className="flex shrink-0 flex-row items-center gap-1.5">
              {hasUndo ? (
                <Button
                  size="sm"
                  className="flex flex-row items-center gap-1 rounded-lg bg-[#E89B4C] px-2.5 text-xs font-bold text-white"
                  onClick={() => {
                    const u = undoSell(s, Date.now());
                    if (u.ok) {
                      audioRef.current.play('spawn');
                      triggerCellPop(u.idx, 280);
                      showToastSafe('已撤销出售！');
                      persistNow();
                      forceUiRefresh();
                    }
                  }}
                >
                  <Undo2 size={12} color="#FFFFFF" />
                  <Text className="text-xs font-bold text-white">撤销</Text>
                </Button>
              ) : null}

              {selectedCell && selectedCell.bubbleUntil ? (
                <Button
                  size="sm"
                  className="rounded-lg bg-[#F07C8C] px-2.5 text-xs font-bold text-white"
                  onClick={() => {
                    const p = popBubbleWithCoin(s, selectedIdx, Date.now());
                    if (p.ok) {
                      audioRef.current.play('unlock');
                      triggerCellPop(selectedIdx, 300);
                      showToastSafe(`花 ${p.cost} 币收入副本！`, 'success');
                      selectCell(-1);
                      persistNow();
                      forceUiRefresh();
                    } else {
                      audioRef.current.play('error');
                      showToastSafe(`金币不足（需要 ${p.cost || 10} 币）`);
                    }
                  }}
                >
                  {selectedCell.bubbleCoin || 10}币戳破
                </Button>
              ) : selectedCell && selectedDef ? (
                <>
                  {selectedDef.isGenerator ? (
                    <Button
                      size="sm"
                      className="rounded-lg bg-[#E89B4C] px-2.5 text-xs font-bold text-white"
                      onClick={() => handleGeneratorTap(selectedIdx)}
                    >
                      点我出料
                    </Button>
                  ) : selectedDef.isConsumable ? (
                    <Button
                      size="sm"
                      className="rounded-lg bg-[#7CB798] px-2.5 text-xs font-bold text-white"
                      onClick={() => {
                        const cRes = consumeItem(s, selectedIdx, Date.now());
                        if (cRes.ok) {
                          audioRef.current.play('order');
                          showToastSafe(
                            cRes.type === 'energy' ? `+${cRes.gained}⚡` : `+${cRes.gained}★`,
                            'success',
                          );
                          selectCell(-1);
                          persistNow();
                          forceUiRefresh();
                        }
                      }}
                    >
                      立即使用
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-lg border-[#7CB798] bg-[#EEF9F2] px-2 text-xs font-bold text-[#2F5C45]"
                        onClick={() => {
                          const fr = storeInFridge(s, selectedIdx);
                          if (fr.ok) {
                            audioRef.current.play('spawn');
                            showToastSafe('已存入备餐冰箱');
                            selectCell(-1);
                            persistNow();
                            forceUiRefresh();
                          } else {
                            audioRef.current.play('error');
                            showToastSafe(fr.message || '冰箱满啦');
                          }
                        }}
                      >
                        存冰箱
                      </Button>
                      {!selectedDef.commemorative ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex flex-row items-center gap-0.5 rounded-lg border-[#F07C8C] bg-[#FFEDF1] px-2 text-xs font-bold text-[#8B3345]"
                          onClick={() => {
                            if (selectedDef.level >= 4) {
                              setConfirmSellIdx(selectedIdx);
                              setModal('confirmSell');
                            } else {
                              performSell(selectedIdx);
                            }
                          }}
                        >
                          <Trash2 size={11} color="#8B3345" />
                          <Text className="text-xs font-bold text-[#8B3345]">卖{selectedDef.sellCoin}</Text>
                        </Button>
                      ) : null}
                    </>
                  )}
                </>
              ) : null}

              <View
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3E6D3]"
                onClick={() => selectCell(-1)}
              >
                <X size={14} color="#5B3E31" />
              </View>
            </View>
          </View>
        ) : (
          <View className="grid grid-cols-5 gap-1">
            <View
              className={
                highlightControl === 'fridge'
                  ? 'flex flex-col items-center rounded-xl border border-[#E89B4C] bg-[#FFF3DE] py-0.5'
                  : 'flex flex-col items-center py-0.5'
              }
              onClick={() => {
                setHighlightControl(null);
                setModal('fridge');
              }}
            >
              <View className="flex h-6 w-6 items-center justify-center">
                <Package size={18} color="#5B3E31" strokeWidth={2} />
              </View>
              <Text className="text-xs font-bold text-[#5B3E31]">冰箱</Text>
              <Text className="text-xs text-[#9C7A65]">
                {s.fridge.length}/{getFridgeCapacity(s)}
              </Text>
            </View>

            <View className="relative flex flex-col items-center py-0.5" onClick={() => setModal('renovate')}>
              <View className="flex h-6 w-6 items-center justify-center">
                <Store size={18} color="#C76E24" strokeWidth={2} />
              </View>
              <Text className="text-xs font-bold text-[#5B3E31]">装修</Text>
              <Text className="text-xs text-[#9C7A65]">{getTotalAreaProgress(s)}/10</Text>
              {dots.renovate > 0 ? (
                <View className="absolute top-0 right-3 h-2 w-2 rounded-full bg-[#F07C8C]" />
              ) : null}
            </View>

            <View className="flex flex-col items-center py-0.5" onClick={() => setModal('cats')}>
              <View className="flex h-6 w-6 items-center justify-center">
                <Cat size={18} color="#F07C8C" strokeWidth={2} />
              </View>
              <Text className="text-xs font-bold text-[#5B3E31]">猫咪</Text>
              <Text className="text-xs text-[#9C7A65]">{s.cats.unlocked.length}/6</Text>
            </View>

            <View className="relative flex flex-col items-center py-0.5" onClick={() => setModal('dex')}>
              <View className="flex h-6 w-6 items-center justify-center">
                <BookOpen size={18} color="#5F9E7E" strokeWidth={2} />
              </View>
              <Text className="text-xs font-bold text-[#5B3E31]">图鉴</Text>
              <Text className="text-xs text-[#9C7A65]">{s.dex.length}/20</Text>
              {dots.dex > 0 ? (
                <View className="absolute top-0 right-3 h-2 w-2 rounded-full bg-[#F07C8C]" />
              ) : null}
            </View>

            <View className="flex flex-col items-center py-0.5" onClick={() => void openLeaderboard(1)}>
              <View className="flex h-6 w-6 items-center justify-center">
                <Trophy size={18} color="#E89B4C" strokeWidth={2} />
              </View>
              <Text className="text-xs font-bold text-[#5B3E31]">榜单</Text>
              <Text className="text-xs text-[#9C7A65]">排名</Text>
            </View>
          </View>
        )}
      </View>

      {/* 业务弹窗集合 */}
      <GameModals
        modal={modal}
        state={s}
        nowMs={nowMs}
        storyCat={storyCat}
        confirmSellIdx={confirmSellIdx}
        rankTab={rankTab}
        rankLoading={rankLoading}
        rankError={rankError}
        rankData={rankData}
        tutStep={tutStep}
        onClose={closeModal}
        onRetryRank={() => void openLeaderboard(rankTab)}
        onRenovate={(areaIdx) => {
          const r = renovateArea(s, areaIdx, Date.now());
          if (!r.ok) {
            audioRef.current.play('error');
            showToastSafe(r.reason === 'no_star' ? `还需要 ★${(r.need || 0) - s.star}` : '该区域已满级');
            return;
          }
          audioRef.current.play('unlock');
          triggerHaptic('heavy');
          syncRank(1, s.starSum);
          persistNow();
          if (r.unlockedCat) {
            setStoryCat(r.unlockedCat);
            setModal('catStory');
          } else {
            showToastSafe(`翻新完成：${r.tier.title}！`, 'success');
          }
          if (r.unlockedChestIdx >= 0) triggerCellPop(r.unlockedChestIdx, 360);
          if (r.grantedCommemorative) {
            flashShopBark('全店 10/10 满级盛典！获赠纪念甜品「猫猫庆典三层蛋糕」！');
          }
          forceUiRefresh();
        }}
        onPetCat={(catId) => {
          const res = petCat(s, catId, Date.now());
          if (res.ok) {
            audioRef.current.play(res.feverTriggered ? 'unlock' : 'pet');
            triggerHaptic('light');
            showToastSafe(res.energyGain > 0 ? `摸摸回体 +${res.energyGain}⚡！` : res.bark);
            persistNow();
            forceUiRefresh();
          }
        }}
        onClaimDex={(itemId) => {
          const r = claimDexReward(s, itemId);
          if (r.ok) {
            audioRef.current.play('order');
            showToastSafe(`首发现奖励：★${r.reward.star} +${r.reward.coin}币！`, 'success');
            syncRank(1, s.starSum);
            persistNow();
            forceUiRefresh();
          }
        }}
        onTakeFridge={(fridgeIdx) => {
          const r = takeFromFridge(s, fridgeIdx);
          if (r.ok) {
            audioRef.current.play('spawn');
            triggerCellPop(r.toIdx, 280);
            showToastSafe('已取出到棋盘！');
            persistNow();
            forceUiRefresh();
          } else {
            audioRef.current.play('error');
            showToastSafe(r.message || '棋盘满啦');
          }
        }}
        onBuyMilk={() => {
          const r = buyMilkWithCoin(s, Date.now());
          if (r.ok) {
            audioRef.current.play('order');
            triggerCellPop(r.idx, 300);
            showToastSafe('兑换小猫奶瓶成功！已放到棋盘上', 'success');
            persistNow();
            forceUiRefresh();
          } else {
            audioRef.current.play('error');
            showToastSafe(
              r.reason === 'no_coin'
                ? `金币不足（需要 ${r.price} 币）`
                : r.reason === 'daily_limit'
                  ? '今日 5 次奶瓶已兑完，明天再来~'
                  : '棋盘没有空位啦',
            );
          }
        }}
        onClaimTimedSupply={() => {
          const r = claimTimedSupply(s, Date.now());
          if (r.ok) {
            audioRef.current.play('order');
            showToastSafe(`领取成功！体力 +${r.energy}⚡`, 'success');
            persistNow();
            forceUiRefresh();
          } else {
            audioRef.current.play('error');
            showToastSafe('补给盒还在冷却中哦~');
          }
        }}
        onClaimMeal={(slotId) => {
          const r = claimMealSupply(s, slotId, Date.now());
          if (r.ok) {
            audioRef.current.play('unlock');
            if (r.dropIdx >= 0) triggerCellPop(r.dropIdx, 300);
            showToastSafe(`领到 +${r.energy}⚡ 和 1 瓶小猫奶瓶！`, 'success');
            persistNow();
            forceUiRefresh();
          } else {
            audioRef.current.play('error');
            showToastSafe('当前时段未开放或已领取');
          }
        }}
        onClaimAch={(achId) => {
          const r = claimAchievement(s, achId);
          if (r.ok) {
            audioRef.current.play('unlock');
            showToastSafe(
              r.energy > 0
                ? `成就领奖 ★${r.star} +${r.energy}⚡！头衔：${r.shopTitle}`
                : `成就领奖 ★${r.star} +${r.coin}币！头衔：${r.shopTitle}`,
              'success',
            );
            syncRank(1, s.starSum);
            persistNow();
            forceUiRefresh();
          }
        }}
        onDeliverDaily={(dishIdx) => {
          const r = deliverDailyDish(s, dishIdx, Date.now());
          if (r.ok) {
            audioRef.current.play(r.allDone ? 'unlock' : 'order');
            if (r.allDone) {
              showToastSafe(`今日品鉴达成！得分 ${r.dailyScore}，解锁金牌印章！`, 'success');
              syncRank(2, r.dailyScore);
              syncRank(1, s.starSum);
            } else {
              showToastSafe('今日品鉴交付一道，继续加油！');
            }
            persistNow();
            forceUiRefresh();
          }
        }}
        onGuideItem={showChainGuide}
        onSwitchRankTab={(tab) => void openLeaderboard(tab)}
        onConfirmSell={(idx) => {
          setModal(null);
          performSell(idx);
        }}
        onSaveShopName={async (raw) => {
          const res = await censorShopName(raw);
          if (!mountedRef.current) return res;
          if (res.ok && res.status === 'passed' && res.shopName) {
            const safeName = res.shopName;
            const cur = stateRef.current;
            cur.shopName = safeName;
            markVerifiedShopName(safeName);
            persistNow();
            if (cur.starSum > 0) {
              syncRank(1, cur.starSum);
            }
            if (cur.daily.done && cur.daily.score > 0) {
              syncRank(2, cur.daily.score);
            }
            showToastSafe(`店名已更新为「${safeName}」`, 'success');
            forceUiRefresh();
            closeModal();
            return res;
          }
          audioRef.current.play('error');
          showToastSafe(res.message || '内容安全审核未通过，请修改后重试');
          return res;
        }}
        onSocialRefill={async (kind) => {
          if (s.en >= MAX_ENERGY) {
            showToastSafe('当前体力已满，用完后再来加满更划算哦~');
            return;
          }
          if (socialRefillBusyRef.current) return;
          socialRefillBusyRef.current = true;
          try {
            let degradedFollow = false;
            if (kind === 'follow') {
              const attempt = await followAwemeUserSafe();
              degradedFollow = attempt.status === 'unavailable';
            }
            const r = claimSocialEnergyRefill(s, kind, Date.now());
            if (r.ok) {
              audioRef.current.play('unlock');
              triggerHaptic('medium');
              persistNow();
              forceUiRefresh();
              setModal(null);
              if (kind === 'follow') {
                showToastSafe(
                  degradedFollow
                    ? `点左上角「关注」支持小店，已先加满至 ${r.energy}/${MAX_ENERGY}⚡`
                    : `感谢关注！体力已加满至 ${r.energy}/${MAX_ENERGY}⚡`,
                  'success',
                );
              } else {
                showToastSafe(`分享成功！体力已加满至 ${r.energy}/${MAX_ENERGY}⚡`, 'success');
              }
            } else {
              audioRef.current.play('error');
              showToastSafe(
                kind === 'follow' ? '关注满体福利已领取过啦~' : '今日分享加满次数已用完，明天再来~',
                'warn',
              );
            }
          } finally {
            socialRefillBusyRef.current = false;
          }
        }}
        onOpenSupply={() => setModal('supply')}
        onOpenPhoto={() => setPhotoOpen(true)}
        onReplayTutorial={() => {
          setTutStep(0);
          setModal('tutorial');
        }}
        onTutNext={() => {
          if (tutStep >= 4) {
            s.guideSeen = true;
            persistNow();
            setModal(null);
          } else {
            setTutStep((v) => v + 1);
          }
        }}
        onTutSkip={() => {
          s.guideSeen = true;
          persistNow();
          setModal(null);
        }}
      />

      {/* P2：3:4 拍立得自由摆拍全屏层 */}
      <PhotoModeOverlay
        visible={photoOpen}
        state={s}
        renderVersion={renderTick}
        onUpdatePhoto={(updater) => {
          updater(stateRef.current);
          persistNow();
          forceUiRefresh();
        }}
        onOpenRename={() => setModal('rename')}
        onClose={() => setPhotoOpen(false)}
      />

      {/* 轻量顶部悬浮提示胶囊（替代居中黑色系统 Toast） */}
      <FloatingToast />
    </View>
  );
}
