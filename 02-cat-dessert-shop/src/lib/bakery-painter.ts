/**
 * 《猫猫甜品屋》Canvas 2D 奶油法式绘本绘制引擎（抖音小程序 Canvas V2 适配版）
 * - 支持平台 CDN 高精水彩原画图集（canvas.createImage()）+ 全量程序绘本矢量兜底
 * - 零 document / window DOM 依赖，严格遵循 fillText 前重置不透明 fillStyle 规范
 */
import {
  BOARD_COLS,
  BOARD_ROWS,
  BOARD_SIZE,
  CATS,
  ITEMS,
  PHOTO_FILTERS,
  PHOTO_STICKERS,
  WATERCOLOR_SPRITE_SLOT,
  isFeverActive,
  rcOf,
  type CatDef,
  type GameState,
  type PhotoCatPlacement,
  type PhotoDessertPlacement,
  type PhotoStickerPlacement,
} from '@/core';
import { LANDING_ART_URLS, type ArtAssetKey } from '@/lib/art-urls';

const OUTLINE = '#5B3E31';
const SPRITE_SIZE = 128;

export interface ArtBundle {
  bgOld: any | null;
  bgNew: any | null;
  sprites: any | null;
  cats: any | null;
  locks: any | null;
}

export interface BoardParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  born: number;
  life: number;
}

export interface BoardUiOverlayState {
  selectedIdx: number;
  highlightGenId: string | null;
  hintPair: [number, number] | null;
  cellAnims: Record<number, { until: number; dur: number }>;
  shakeAnims?: Record<number, { until: number; dur: number }>;
  particles: BoardParticle[];
  drag: {
    fromIdx: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
  } | null;
}

export interface BoardLayoutMetrics {
  offsetX: number;
  offsetY: number;
  cellSize: number;
  boardW: number;
  boardH: number;
}

export interface CatHitTarget {
  id: number;
  x: number;
  y: number;
  r: number;
}

export interface PolaroidSceneData {
  shopName: string;
  shopTitle: string;
  dayCount: number;
  starSum: number;
  catCount: number;
  dexCount: number;
  dailyStamp: string;
  filter: number;
  areas: number[];
  dex: string[];
  cats: PhotoCatPlacement[];
  desserts: PhotoDessertPlacement[];
  stickers: PhotoStickerPlacement[];
}

export function createEmptyArtBundle(): ArtBundle {
  return {
    bgOld: null,
    bgNew: null,
    sprites: null,
    cats: null,
    locks: null,
  };
}

export interface ArtLoadSummary {
  allLoaded: boolean;
  failedKeys: ArtAssetKey[];
}

const loadingKeysMap = new WeakMap<ArtBundle, Set<ArtAssetKey>>();

/**
 * 为指定 Canvas V2 节点按需异步加载平台 CDN 水彩原画图集。
 * 抖音小程序 Canvas V2 要求使用 canvas.createImage() 创建同上下文图像对象。
 */
export function loadArtBundleForCanvas(
  canvas: any,
  bundle: ArtBundle,
  onUpdate: (key: ArtAssetKey) => void,
  onSettled?: (summary: ArtLoadSummary) => void,
  keys?: ArtAssetKey[],
): void {
  const targetKeys =
    keys && keys.length > 0 ? keys : (Object.keys(LANDING_ART_URLS) as ArtAssetKey[]);
  if (!canvas) {
    onSettled?.({ allLoaded: false, failedKeys: targetKeys.slice() });
    return;
  }

  let inFlight = loadingKeysMap.get(bundle);
  if (!inFlight) {
    inFlight = new Set<ArtAssetKey>();
    loadingKeysMap.set(bundle, inFlight);
  }

  const pendingKeys = targetKeys.filter(
    (k) => Boolean(LANDING_ART_URLS[k]) && !bundle[k] && !inFlight!.has(k),
  );
  if (pendingKeys.length === 0) {
    const allReady = targetKeys.every((k) => Boolean(bundle[k]) || !LANDING_ART_URLS[k]);
    if (allReady) {
      onSettled?.({ allLoaded: true, failedKeys: [] });
    }
    return;
  }

  let remaining = pendingKeys.length;
  const failedKeys: ArtAssetKey[] = [];
  const markDone = (key: ArtAssetKey) => {
    inFlight!.delete(key);
    remaining -= 1;
    if (remaining <= 0) {
      onSettled?.({ allLoaded: failedKeys.length === 0, failedKeys: failedKeys.slice() });
    }
  };

  for (let i = 0; i < pendingKeys.length; i += 1) {
    const key = pendingKeys[i];
    const url = LANDING_ART_URLS[key];
    inFlight.add(key);

    let img: any = null;
    try {
      if (typeof canvas.createImage === 'function') {
        img = canvas.createImage();
      } else if (typeof Image !== 'undefined') {
        img = new Image();
      }
    } catch {
      img = null;
    }
    if (!img) {
      failedKeys.push(key);
      markDone(key);
      continue;
    }

    img.onload = () => {
      bundle[key] = img;
      onUpdate(key);
      markDone(key);
    };
    img.onerror = (err: unknown) => {
      console.warn(`[bakery-painter] failed to load art ${key}:`, err);
      failedKeys.push(key);
      markDone(key);
    };
    img.src = url;
  }
}

function drawImageCover(ctx: CanvasRenderingContext2D, img: any, w: number, h: number): void {
  const iw = img.width || img.naturalWidth || 960;
  const ih = img.height || img.naturalHeight || 540;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = (w - dw) / 2;
  const dy = (h - dh) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, dx, dy, dw, dh);
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawGloss(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + r * 1.45, y + r * 0.9, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  fill: string | null,
  stroke: string | null,
): void {
  ctx.beginPath();
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i += 1) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
}

function drawCatHeartBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  timeSec: number,
  catId: number,
): void {
  const bob = Math.sin(timeSec * 4 + catId) * 3;
  ctx.save();
  ctx.translate(x + 20 * scale, y - 34 * scale + bob);
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#F07C8C';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F07C8C';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♥', 0, 1);
  ctx.restore();
}

/** 轻量矢量甜品卡片兜底（仅 CDN 水彩雪碧图尚未就绪或失败时生效，128×128 局部坐标） */
export function drawItemArtwork(ctx: CanvasRenderingContext2D, id: string): void {
  const def = ITEMS[id];
  const fill = def?.color || '#F6DCAA';
  const accent = def?.accent || '#E89B4C';
  const badge = def?.isGenerator
    ? id === 'G1'
      ? '烤箱'
      : '咖啡'
    : def?.name
      ? Array.from(def.name).slice(0, 2).join('')
      : id;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 柔和阴影
  ctx.fillStyle = 'rgba(156, 114, 82, 0.22)';
  ctx.beginPath();
  ctx.ellipse(64, 104, 36, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // 主体卡片 / 徽章
  if (def?.isGenerator) {
    roundRectPath(ctx, 18, 22, 92, 82, 20);
  } else {
    ctx.beginPath();
    ctx.arc(64, 62, 42, 0, Math.PI * 2);
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4;
  ctx.stroke();

  // 内环装饰
  if (def?.isGenerator) {
    roundRectPath(ctx, 28, 32, 72, 62, 12);
  } else {
    ctx.beginPath();
    ctx.arc(64, 62, 33, 0, Math.PI * 2);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawGloss(ctx, 44, 42, 4.5);

  // 居中可读标签（重置不透明 fillStyle）
  ctx.fillStyle = OUTLINE;
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, 64, 58);

  if (def && !def.isGenerator) {
    ctx.fillStyle = '#7E5E4B';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`Lv.${def.level}`, 64, 84);
  }

  ctx.restore();
}

export function drawItemSprite(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  id: string,
  x: number,
  y: number,
  size: number,
): void {
  const ws = WATERCOLOR_SPRITE_SLOT[id];
  if (art.sprites && ws) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(art.sprites, ws.col * 128, ws.row * 128, 128, 128, x, y, size, size);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / SPRITE_SIZE, size / SPRITE_SIZE);
  drawItemArtwork(ctx, id);
  ctx.restore();
}

export function drawCat(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  catDef: CatDef,
  x: number,
  y: number,
  scale: number,
  pose: number,
  flip: boolean,
  timeSec: number,
  feverOn: boolean,
  showHeartBubble: boolean,
): void {
  const s = scale || 1;
  if (art.cats) {
    const cid0 = Math.max(0, Math.min(5, (catDef.id || 1) - 1));
    const cCol = cid0 % 3;
    const cRow = Math.floor(cid0 / 3);
    const breath0 = Math.sin(timeSec * (feverOn ? 7 : 2.8) + catDef.id) * 0.032;
    // 4 种姿态在动态橱窗与静态拍立得下均有清晰可辨识的体态与装饰区分
    const poseAngle =
      feverOn
        ? Math.sin(timeSec * 8 + catDef.id) * 0.08
        : pose === 1
          ? -0.11 + Math.sin(timeSec * 8 + catDef.id) * 0.05
          : pose === 2
            ? 0.15
            : pose === 3
              ? -0.02
              : 0;
    const poseScaleX = pose === 0 ? 1.07 : pose === 2 ? 1.13 : pose === 3 ? 1.03 : 0.98;
    const poseScaleY = pose === 0 ? 0.90 : pose === 2 ? 0.91 : pose === 1 ? 1.05 : 1.04;
    const bounce0 = feverOn ? -Math.abs(Math.sin(timeSec * 8 + catDef.id)) * 9 : pose === 1 ? -3 * s : 0;
    const drawSz = 78 * s;

    ctx.save();
    ctx.translate(x, y + bounce0);
    ctx.fillStyle = 'rgba(118, 82, 54, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, drawSz * 0.30, drawSz * 0.34 * poseScaleX, drawSz * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(poseAngle);
    ctx.scale((flip ? -1 : 1) * poseScaleX * (1 + breath0), poseScaleY * (1 - breath0));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(art.cats, cCol * 256, cRow * 256, 256, 256, -drawSz / 2, -drawSz * 0.62, drawSz, drawSz);
    ctx.restore();

    if (!feverOn) {
      const zb = Math.sin(timeSec * 2.4 + catDef.id) * 2.5;
      if (pose === 0) {
        ctx.save();
        ctx.fillStyle = '#8A6B58';
        ctx.font = `bold ${Math.round(12 * s)}px sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText('zZ', x + 18 * s, y - 26 * s + zb);
        ctx.restore();
      } else if (pose === 1) {
        ctx.save();
        ctx.fillStyle = '#F07C8C';
        ctx.font = `bold ${Math.round(13 * s)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♥', x + 20 * s, y - 30 * s - zb);
        ctx.fillStyle = '#E89B4C';
        ctx.font = `bold ${Math.round(11 * s)}px sans-serif`;
        ctx.fillText('♪', x - 22 * s, y - 24 * s + zb);
        ctx.restore();
      } else if (pose === 2) {
        ctx.save();
        ctx.strokeStyle = '#E89B4C';
        ctx.lineWidth = Math.max(1.8, 2.2 * s);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(x + 22 * s, y - 24 * s, 7 * s, -0.9, 0.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - 24 * s, y - 16 * s, 6 * s, 2.4, 3.9);
        ctx.stroke();
        ctx.restore();
      } else if (pose === 3) {
        drawStarShape(ctx, x + 18 * s, y - 34 * s, 4, 7 * s, 3 * s, '#FFD55C', OUTLINE);
      }
    }

    if (showHeartBubble) {
      drawCatHeartBubble(ctx, x, y, s, timeSec, catDef.id);
    }
    return;
  }

  // 轻量矢量小猫兜底（仅 CDN 猫咪图集未就绪时生效）
  const bounceY = feverOn ? -Math.abs(Math.sin(timeSec * 8 + catDef.id)) * 7 : 0;
  ctx.save();
  ctx.translate(x, y + bounceY);
  ctx.scale(flip ? -s : s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;

  ctx.fillStyle = 'rgba(130, 92, 62, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 20, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = catDef.bodyColor;
  ctx.beginPath();
  ctx.ellipse(0, 6, 17, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const headY = -10;
  ctx.beginPath();
  ctx.moveTo(-13, headY - 7); ctx.lineTo(-16, headY - 20); ctx.lineTo(-4, headY - 12); ctx.closePath();
  ctx.moveTo(13, headY - 7); ctx.lineTo(16, headY - 20); ctx.lineTo(4, headY - 12); ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, headY, 16, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = catDef.eyeColor;
  ctx.beginPath();
  ctx.arc(-5.5, headY, 2.4, 0, Math.PI * 2);
  ctx.arc(5.5, headY, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F07C8C';
  ctx.beginPath();
  ctx.arc(0, headY + 3.5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (showHeartBubble) {
    drawCatHeartBubble(ctx, x, y, s, timeSec, catDef.id);
  }
}

export function drawShopScene(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  w: number,
  h: number,
  areas: number[],
  unlockedDex: string[],
  timeSec: number,
  filterIdx: number,
  feverOn: boolean,
): void {
  void unlockedDex;
  ctx.save();

  if (art.bgOld) {
    drawImageCover(ctx, art.bgOld, w, h);

    if (art.bgNew) {
      const regions = [
        { idx: 0, x: 0, y: 0, rw: 0.30, rh: 1.0 },
        { idx: 1, x: 0.25, y: 0.45, rw: 0.48, rh: 0.52 },
        { idx: 2, x: 0.70, y: 0.16, rw: 0.30, rh: 0.76 },
        { idx: 3, x: 0.30, y: 0.22, rw: 0.42, rh: 0.26 },
        { idx: 4, x: 0, y: 0, rw: 1.0, rh: 0.24 },
      ];
      let totalProg = 0;
      for (let p = 0; p < 5; p += 1) totalProg += areas[p] || 0;
      if (totalProg >= 10) {
        drawImageCover(ctx, art.bgNew, w, h);
      } else {
        for (let ri = 0; ri < regions.length; ri += 1) {
          const reg = regions[ri];
          const lv = areas[reg.idx] || 0;
          if (lv <= 0) continue;
          ctx.save();
          ctx.globalAlpha = lv >= 2 ? 1.0 : 0.76;
          roundRectPath(ctx, reg.x * w, reg.y * h, reg.rw * w, reg.rh * h, 14);
          ctx.clip();
          drawImageCover(ctx, art.bgNew, w, h);
          ctx.restore();
        }
      }
    }
  } else {
    // 轻量法式奶油甜品屋渐变背景兜底（仅 CDN 背景未就绪时生效）
    const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (filterIdx === 3) {
      wallGrad.addColorStop(0, '#4E5875');
      wallGrad.addColorStop(1, '#7D6A68');
    } else {
      wallGrad.addColorStop(0, areas[0] >= 1 ? '#FFF4E0' : '#EFE5D5');
      wallGrad.addColorStop(1, areas[0] >= 1 ? '#FBE7C6' : '#E3D5C1');
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = areas[0] >= 1 ? '#E5C39C' : '#CBB69D';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);

    // 简洁法式拱窗剪影
    roundRectPath(ctx, w * 0.08, h * 0.14, w * 0.28, h * 0.52, 24);
    ctx.fillStyle = filterIdx === 3 ? '#3A4A6B' : '#DFEFF9';
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 简洁柜台剪影
    roundRectPath(ctx, w * 0.40, h * 0.48, w * 0.32, h * 0.28, 10);
    ctx.fillStyle = areas[1] >= 1 ? '#FFF6E3' : '#D5B594';
    ctx.fill();
    ctx.stroke();
  }

  if ((areas[4] || 0) >= 1) {
    for (let bi = 1; bi <= 7; bi += 1) {
      const t = bi / 8;
      const gl = 0.35 + 0.35 * Math.sin(timeSec * 3.5 + bi);
      ctx.fillStyle = `rgba(255, 232, 150, ${gl.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(w * t, h * (0.10 + Math.sin(t * Math.PI) * 0.05), 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (feverOn) {
    for (let fi = 0; fi < 10; fi += 1) {
      const fx = (fi * 97 + timeSec * 42) % w;
      const fy = (fi * 53 + timeSec * 28) % (h * 0.85);
      drawStarShape(ctx, fx, fy, 4, 6, 2.5, 'rgba(255, 220, 110, 0.9)', null);
    }
  }

  const filter = PHOTO_FILTERS[filterIdx || 0];
  if (filter && filterIdx > 0) {
    ctx.fillStyle = filter.tint;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

export function renderShopCanvas(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  w: number,
  h: number,
  state: GameState,
  timeSec: number,
  nowMs: number,
  catHitTargets: CatHitTarget[],
  visitOverride?: {
    areas: number[];
    cats: Array<{ id: number; x: number; y: number; pose: number; scale: number; flip: boolean }>;
    filter: number;
  } | null,
): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  const feverOn = !visitOverride && isFeverActive(state, nowMs);
  const areas = visitOverride ? visitOverride.areas : state.areas;
  const filterIdx = visitOverride ? visitOverride.filter : 0;

  drawShopScene(ctx, art, w, h, areas, state.dex, timeSec, filterIdx, feverOn);

  catHitTargets.length = 0;
  if (visitOverride) {
    for (let i = 0; i < visitOverride.cats.length; i += 1) {
      const c = visitOverride.cats[i];
      const def = CATS[c.id - 1];
      if (!def) continue;
      const cx = c.x * w;
      const cy = c.y * h;
      drawCat(ctx, art, def, cx, cy, 0.86, c.pose, c.flip, timeSec, false, true);
      catHitTargets.push({ id: c.id, x: cx, y: cy, r: 28 });
    }
  } else {
    for (let i = 0; i < state.cats.unlocked.length; i += 1) {
      const cid = state.cats.unlocked[i];
      const def = CATS[cid - 1];
      if (!def) continue;
      const cx = def.homePos.x * w;
      const cy = def.homePos.y * h;
      const canPet = nowMs >= (state.cats.petCd[String(cid)] || 0);
      const pose = feverOn ? 1 : canPet ? 3 : cid % 2 === 0 ? 0 : 1;
      drawCat(ctx, art, def, cx, cy, 0.86, pose, cid % 2 === 0, timeSec, feverOn, canPet);
      catHitTargets.push({ id: cid, x: cx, y: cy, r: 28 });
    }
  }
  ctx.restore();
}

export function renderBoardCanvas(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  w: number,
  h: number,
  state: GameState,
  ui: BoardUiOverlayState,
  timeSec: number,
  nowMs: number,
): BoardLayoutMetrics {
  const pad = 6;
  const cellSize = Math.floor(Math.min((w - pad * 2) / BOARD_COLS, (h - pad * 2) / BOARD_ROWS));
  const boardW = cellSize * BOARD_COLS;
  const boardH = cellSize * BOARD_ROWS;
  const offsetX = Math.floor((w - boardW) / 2);
  const offsetY = Math.min(12, Math.max(4, Math.floor((h - boardH) / 2)));

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // 棋盘奶油木框
  roundRectPath(ctx, offsetX - 5, offsetY - 5, boardW + 10, boardH + 10, 14);
  ctx.fillStyle = '#E8D5BD';
  ctx.fill();
  ctx.strokeStyle = '#C9AE92';
  ctx.lineWidth = 2;
  ctx.stroke();

  const feverOn = isFeverActive(state, nowMs);

  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const rc = rcOf(i);
    const cx = offsetX + rc.c * cellSize;
    const cy = offsetY + rc.r * cellSize;

    roundRectPath(ctx, cx + 2, cy + 2, cellSize - 4, cellSize - 4, 9);
    ctx.fillStyle = (rc.r + rc.c) % 2 === 0 ? '#FFFBF4' : '#F3E6D3';
    ctx.fill();

    const cell = state.board[i];
    const isSelected = ui.selectedIdx === i;
    const isGuideGen = Boolean(ui.highlightGenId && cell && cell.id === ui.highlightGenId);

    const shakeAnim = ui.shakeAnims?.[i];
    const isShaking = Boolean(shakeAnim && nowMs < shakeAnim.until);
    let shakeDx = 0;
    if (isShaking && shakeAnim) {
      const sp = 1 - (shakeAnim.until - nowMs) / shakeAnim.dur;
      shakeDx = Math.sin(sp * Math.PI * 5) * 4.5 * (1 - sp);
    }

    if (isShaking) {
      ctx.strokeStyle = '#E85D75';
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(232, 93, 117, 0.18)';
      ctx.fill();
    } else if (isGuideGen) {
      ctx.strokeStyle = '#E89B4C';
      ctx.lineWidth = 2.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(232, 155, 76, 0.18)';
      ctx.fill();
    } else if (isSelected) {
      ctx.strokeStyle = '#F07C8C';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    if (!cell) continue;
    if (ui.drag && ui.drag.active && ui.drag.fromIdx === i) continue;

    let popScale = 1;
    const anim = ui.cellAnims[i];
    if (anim && nowMs < anim.until) {
      const p = 1 - (anim.until - nowMs) / anim.dur;
      popScale = 1 + Math.sin(p * Math.PI) * 0.22;
    }

    const spriteSize = (cellSize - 8) * popScale;
    const sx = cx + shakeDx + (cellSize - spriteSize) / 2;
    const sy = cy + (cellSize - spriteSize) / 2;

    ctx.save();
    if (cell.lock > 0) ctx.globalAlpha = 0.72;
    drawItemSprite(ctx, art, cell.id, sx, sy, spriteSize);
    ctx.restore();

    // 蛛网 (lock = 1) 与 爱心锁链 (lock = 2)
    if (cell.lock >= 1) {
      ctx.save();
      roundRectPath(ctx, cx + 3, cy + 3, cellSize - 6, cellSize - 6, 8);
      ctx.fillStyle = cell.lock === 2 ? 'rgba(218, 198, 174, 0.44)' : 'rgba(238, 230, 218, 0.36)';
      ctx.fill();
      if (art.locks) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(art.locks, 0, 0, 128, 128, cx + 1, cy + 1, cellSize - 2, cellSize - 2);
        if (cell.lock === 2) {
          const lockSz = cellSize * 0.56;
          ctx.drawImage(art.locks, 128, 0, 128, 128, cx + (cellSize - lockSz) / 2, cy + (cellSize - lockSz) / 2, lockSz, lockSz);
        }
      } else {
        ctx.strokeStyle = 'rgba(138, 114, 96, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx + 6, cy + 6); ctx.lineTo(cx + cellSize - 6, cy + cellSize - 6);
        ctx.moveTo(cx + cellSize - 6, cy + 6); ctx.lineTo(cx + 6, cy + cellSize - 6);
        ctx.stroke();
        if (cell.lock === 2) {
          ctx.fillStyle = '#E89B4C';
          ctx.beginPath();
          ctx.arc(cx + cellSize / 2, cy + cellSize / 2, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('锁', cx + cellSize / 2, cy + cellSize / 2 + 0.5);
        }
      }
      ctx.restore();
    }

    // 母体闪电角标
    if (cell.id === 'G1' || cell.id === 'G2') {
      const gState = state.gen[cell.id];
      ctx.save();
      ctx.fillStyle = feverOn ? '#FFD55C' : gState.chg > 0 ? '#E89B4C' : '#B5A89E';
      ctx.strokeStyle = '#FFFBF4';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx + cellSize - 10, cy + 10, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5B3E31';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(feverOn ? '★' : '⚡', cx + cellSize - 10, cy + 10.5);
      ctx.restore();
    }

    // 奶油幸运泡泡
    if (cell.bubbleUntil && cell.bubbleUntil > nowMs) {
      const bSec = Math.max(1, Math.ceil((cell.bubbleUntil - nowMs) / 1000));
      ctx.save();
      const bx = cx + cellSize / 2;
      const by = cy + cellSize / 2;
      const br = cellSize * 0.44;
      ctx.fillStyle = 'rgba(255, 224, 236, 0.34)';
      ctx.strokeStyle = '#F07C8C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, bx - br * 0.42, by - br * 0.42, 3);
      ctx.fillStyle = '#E89B4C';
      roundRectPath(ctx, cx + 3, cy + cellSize - 15, cellSize - 6, 12, 6);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${cell.bubbleCoin || 10}币 ${bSec}s`, bx, cy + cellSize - 9);
      ctx.restore();
    }

    // 满级小星芒
    const cDef = ITEMS[cell.id];
    if (cell.lock === 0 && cDef && !cDef.next && !cDef.isGenerator && cDef.level >= 6) {
      drawStarShape(ctx, cx + cellSize - 10, cy + 10, 4, 6, 2.5, '#FFD55C', OUTLINE);
    }
  }

  // 开局虚线弧引导（R3C2 -> R3C3）
  if (
    !state.tutorialDone &&
    state.board[20]?.id === 'A1' &&
    state.board[21]?.id === 'A1'
  ) {
    const x1 = offsetX + 2.5 * cellSize;
    const y1 = offsetY + 3.5 * cellSize;
    const x2 = offsetX + 3.5 * cellSize;
    ctx.save();
    ctx.strokeStyle = '#E89B4C';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 8);
    ctx.quadraticCurveTo((x1 + x2) / 2, y1 - 28, x2, y1 - 8);
    ctx.stroke();
    ctx.restore();
  }

  // 粒子特效
  for (let pi = ui.particles.length - 1; pi >= 0; pi -= 1) {
    const pt = ui.particles[pi];
    const age = (nowMs - pt.born) / pt.life;
    if (age >= 1) {
      ui.particles.splice(pi, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = 1 - age;
    const px = pt.x + pt.vx * age;
    const py = pt.y + pt.vy * age + 18 * age * age;
    drawStarShape(ctx, px, py, 4, pt.r, pt.r * 0.45, pt.color, null);
    ctx.restore();
  }

  // 拖拽浮影
  if (ui.drag && ui.drag.active) {
    const dragCell = state.board[ui.drag.fromIdx];
    if (dragCell && dragCell.lock === 0 && !dragCell.bubbleUntil) {
      const gSize = cellSize * 1.12;
      drawItemSprite(ctx, art, dragCell.id, ui.drag.x - gSize / 2, ui.drag.y - gSize / 2 - 8, gSize);
    }
  }

  ctx.restore();
  return { offsetX, offsetY, cellSize, boardW, boardH };
}

export function renderPolaroidCard(
  ctx: CanvasRenderingContext2D,
  art: ArtBundle,
  W: number,
  H: number,
  sceneData: PolaroidSceneData,
  timeSec: number,
): void {
  const scale = W / 1080;
  ctx.save();
  ctx.fillStyle = '#FDF6EC';
  ctx.fillRect(0, 0, W, H);

  const pad = Math.round(44 * scale);
  const frameW = W - pad * 2;
  const frameH = Math.round(980 * scale);

  ctx.save();
  roundRectPath(ctx, pad, pad, frameW, frameH, Math.round(28 * scale));
  ctx.clip();
  ctx.translate(pad, pad);
  drawShopScene(ctx, art, frameW, frameH, sceneData.areas, sceneData.dex || [], timeSec || 0, sceneData.filter || 0, false);

  // 摆拍甜品
  for (let di = 0; di < sceneData.desserts.length; di += 1) {
    const d = sceneData.desserts[di];
    const dsz = Math.round(118 * scale);
    drawItemSprite(ctx, art, d.id, d.x * frameW - dsz / 2, d.y * frameH - dsz / 2, dsz);
  }

  // 摆拍猫咪（带柔和接地软阴影，确保在柜台台面或木地板透视自然）
  for (let ci = 0; ci < sceneData.cats.length; ci += 1) {
    const c = sceneData.cats[ci];
    const cDef = CATS[c.id - 1];
    if (!cDef) continue;
    const cx = c.x * frameW;
    const cy = c.y * frameH;
    const cScale = (c.scale || 1) * 2.5 * scale;
    ctx.save();
    ctx.fillStyle = 'rgba(74, 42, 22, 0.20)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4 * cScale, 28 * cScale, 7.5 * cScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawCat(ctx, art, cDef, cx, cy, cScale, c.pose || 0, !!c.flip, timeSec || 0, false, false);
  }

  // 贴纸
  for (let ki = 0; ki < sceneData.stickers.length; ki += 1) {
    const k = sceneData.stickers[ki];
    const kDef = PHOTO_STICKERS[k.id];
    if (!kDef) continue;
    ctx.save();
    ctx.translate(k.x * frameW, k.y * frameH);
    ctx.rotate(((k.rot || 0) * Math.PI) / 180);
    const sw = Math.round(220 * scale);
    const sh = Math.round(58 * scale);
    roundRectPath(ctx, -sw / 2, -sh / 2, sw, sh, Math.round(28 * scale));
    ctx.fillStyle = kDef.bg;
    ctx.fill();
    ctx.strokeStyle = kDef.border;
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.stroke();
    ctx.fillStyle = kDef.fg;
    ctx.font = `bold ${Math.round(28 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kDef.text, 0, 1);
    ctx.restore();
  }

  // 今日品鉴限定印章
  if (sceneData.dailyStamp) {
    ctx.save();
    ctx.translate(frameW - Math.round(145 * scale), Math.round(92 * scale));
    ctx.rotate(0.12);
    roundRectPath(ctx, -Math.round(120 * scale), -Math.round(32 * scale), Math.round(240 * scale), Math.round(64 * scale), Math.round(14 * scale));
    ctx.fillStyle = 'rgba(255, 248, 232, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#E89B4C';
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.stroke();
    ctx.fillStyle = '#C96F24';
    ctx.font = `bold ${Math.round(24 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`★ ${sceneData.dailyStamp}`, 0, 1);
    ctx.restore();
  }

  ctx.restore();

  // 相框描边
  roundRectPath(ctx, pad, pad, frameW, frameH, Math.round(28 * scale));
  ctx.strokeStyle = '#E5D3BC';
  ctx.lineWidth = Math.max(2, 4 * scale);
  ctx.stroke();

  // 底部信息区（经典拍立得留白 + 高清可读印刷排版）
  const infoTop = pad + frameH + Math.round(46 * scale);
  ctx.fillStyle = '#4A2B1D';
  ctx.font = `bold ${Math.round(56 * scale)}px "PingFang SC", "Hiragino Sans GB", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`「${sceneData.shopName || '我的猫猫甜品屋'}」`, pad, infoTop);

  ctx.fillStyle = '#C96F24';
  ctx.font = `bold ${Math.round(40 * scale)}px "PingFang SC", "Hiragino Sans GB", sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(`★${sceneData.starSum || 0} · 猫猫 ${sceneData.catCount || 1}/6`, W - pad, infoTop + Math.round(10 * scale));

  ctx.fillStyle = '#73513E';
  ctx.font = `600 ${Math.round(38 * scale)}px "PingFang SC", "Hiragino Sans GB", sans-serif`;
  ctx.textAlign = 'left';
  const titlePrefix = sceneData.shopTitle ? `${sceneData.shopTitle} · ` : '';
  ctx.fillText(`${titlePrefix}第 ${sceneData.dayCount || 1} 天 · 图鉴 ${sceneData.dexCount || 1}/20`, pad, infoTop + Math.round(84 * scale));

  const footY = H - Math.round(74 * scale);
  ctx.strokeStyle = '#DFC8AE';
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.beginPath();
  ctx.moveTo(pad, footY - Math.round(24 * scale));
  ctx.lineTo(W - pad, footY - Math.round(24 * scale));
  ctx.stroke();

  ctx.fillStyle = '#6E4F3D';
  ctx.font = `600 ${Math.round(36 * scale)}px "PingFang SC", "Hiragino Sans GB", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('猫猫甜品屋 · 奶油法式二合小店', pad, footY);

  ctx.restore();
}
