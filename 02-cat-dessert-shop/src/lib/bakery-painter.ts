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

/**
 * 为指定 Canvas V2 节点异步加载平台 CDN 水彩原画图集。
 * 抖音小程序 Canvas V2 要求使用 canvas.createImage() 创建同上下文图像对象。
 */
export function loadArtBundleForCanvas(
  canvas: any,
  bundle: ArtBundle,
  onUpdate: (key: ArtAssetKey) => void,
  onSettled?: (summary: ArtLoadSummary) => void,
): void {
  if (!canvas) {
    onSettled?.({ allLoaded: false, failedKeys: Object.keys(LANDING_ART_URLS) as ArtAssetKey[] });
    return;
  }
  const keys = Object.keys(LANDING_ART_URLS) as ArtAssetKey[];
  const pendingKeys = keys.filter((k) => Boolean(LANDING_ART_URLS[k]) && !bundle[k]);
  if (pendingKeys.length === 0) {
    onSettled?.({ allLoaded: true, failedKeys: [] });
    return;
  }

  let remaining = pendingKeys.length;
  const failedKeys: ArtAssetKey[] = [];
  const markDone = () => {
    remaining -= 1;
    if (remaining <= 0) {
      onSettled?.({ allLoaded: failedKeys.length === 0, failedKeys: failedKeys.slice() });
    }
  };

  for (let i = 0; i < pendingKeys.length; i += 1) {
    const key = pendingKeys[i];
    const url = LANDING_ART_URLS[key];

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
      markDone();
      continue;
    }

    img.onload = () => {
      bundle[key] = img;
      onUpdate(key);
      markDone();
    };
    img.onerror = (err: unknown) => {
      console.warn(`[bakery-painter] failed to load art ${key}:`, err);
      failedKeys.push(key);
      markDone();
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

function drawSoftShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(156, 114, 82, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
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

/** 绘制单个甜品 / 母体 / 道具的绘本级程序原画（128×128 局部坐标） */
export function drawItemArtwork(ctx: CanvasRenderingContext2D, id: string): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4.2;

  drawSoftShadow(ctx, 64, 104, 38, 12);

  if (id === 'G1') {
    roundRectPath(ctx, 18, 28, 92, 76, 16);
    ctx.fillStyle = '#E89B4C';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 28, 48, 72, 44, 10);
    ctx.fillStyle = '#FFF0D1';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F7C97E';
    ctx.beginPath();
    ctx.ellipse(64, 76, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFBF4';
    ctx.beginPath();
    ctx.arc(38, 38, 5, 0, Math.PI * 2);
    ctx.arc(54, 38, 5, 0, Math.PI * 2);
    ctx.arc(88, 38, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 36, 56, 4.5);
  } else if (id === 'G2') {
    roundRectPath(ctx, 22, 24, 84, 30, 12);
    ctx.fillStyle = '#7CB798';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 30, 52, 68, 42, 8);
    ctx.fillStyle = '#EBF6EF';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 18, 90, 92, 14, 7);
    ctx.fillStyle = '#5F9E7E';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 48, 66, 32, 24, 8);
    ctx.fillStyle = '#FFFBF4';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8C5332';
    ctx.fillRect(61, 52, 6, 14);
    ctx.fillStyle = '#FFFBF4';
    ctx.beginPath();
    ctx.arc(64, 39, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 34, 34, 4);
  } else if (id === 'A1') {
    ctx.fillStyle = '#F6DCAA';
    ctx.beginPath();
    ctx.ellipse(64, 72, 38, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#C99658';
    ctx.beginPath();
    ctx.moveTo(48, 62);
    ctx.quadraticCurveTo(64, 54, 80, 62);
    ctx.moveTo(56, 50);
    ctx.quadraticCurveTo(64, 64, 72, 74);
    ctx.stroke();
    drawGloss(ctx, 46, 58, 5);
  } else if (id === 'A2') {
    ctx.fillStyle = '#E69B46';
    ctx.beginPath();
    ctx.moveTo(22, 82);
    ctx.quadraticCurveTo(32, 36, 64, 36);
    ctx.quadraticCurveTo(96, 36, 106, 82);
    ctx.quadraticCurveTo(84, 92, 64, 80);
    ctx.quadraticCurveTo(44, 92, 22, 82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(46, 44);
    ctx.quadraticCurveTo(44, 66, 50, 82);
    ctx.moveTo(82, 44);
    ctx.quadraticCurveTo(84, 66, 78, 82);
    ctx.stroke();
    drawGloss(ctx, 52, 50, 5);
  } else if (id === 'A3') {
    ctx.fillStyle = '#DFA157';
    ctx.beginPath();
    ctx.moveTo(28, 58);
    ctx.lineTo(38, 96);
    ctx.quadraticCurveTo(64, 104, 90, 96);
    ctx.lineTo(100, 58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F7CA57';
    ctx.beginPath();
    ctx.ellipse(64, 58, 36, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9E4D22';
    ctx.beginPath();
    ctx.ellipse(56, 56, 9, 4.5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(74, 60, 6, 3.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    drawGloss(ctx, 46, 53, 4);
  } else if (id === 'A4') {
    ctx.fillStyle = '#E09242';
    ctx.beginPath();
    ctx.ellipse(64, 72, 42, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#C95D3A';
    ctx.beginPath();
    ctx.ellipse(64, 68, 32, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F4C57A';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(42, 60); ctx.lineTo(86, 60);
    ctx.moveTo(38, 72); ctx.lineTo(90, 72);
    ctx.moveTo(52, 50); ctx.lineTo(52, 84);
    ctx.moveTo(76, 50); ctx.lineTo(76, 84);
    ctx.stroke();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(64, 68, 32, 19, 0, 0, Math.PI * 2);
    ctx.stroke();
    drawGloss(ctx, 48, 54, 4.5);
  } else if (id === 'A5') {
    roundRectPath(ctx, 34, 38, 60, 60, 12);
    ctx.fillStyle = '#FFF7EA';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8C583F';
    ctx.fillRect(36, 40, 56, 12);
    ctx.fillStyle = '#D9A773';
    ctx.fillRect(36, 64, 56, 12);
    ctx.fillStyle = '#8C583F';
    ctx.fillRect(36, 84, 56, 12);
    roundRectPath(ctx, 34, 38, 60, 60, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(78, 38);
    ctx.lineTo(92, 18);
    ctx.stroke();
    drawGloss(ctx, 44, 56, 4);
  } else if (id === 'A6') {
    ctx.fillStyle = '#FFF2D6';
    ctx.beginPath();
    ctx.moveTo(26, 86);
    ctx.lineTo(96, 86);
    ctx.lineTo(96, 46);
    ctx.lineTo(26, 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#DF9E53';
    ctx.lineWidth = 3;
    for (let ly = 58; ly <= 80; ly += 7) {
      ctx.beginPath();
      ctx.moveTo(28, ly + 4);
      ctx.lineTo(94, ly);
      ctx.stroke();
    }
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 4;
    ctx.fillStyle = '#B85A28';
    ctx.beginPath();
    ctx.moveTo(26, 62);
    ctx.lineTo(96, 46);
    ctx.lineTo(76, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 64, 42, 4.5);
  } else if (id === 'A7' || id === 'S1') {
    roundRectPath(ctx, 24, 66, 80, 34, 10);
    ctx.fillStyle = '#FFF7EC';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 36, 40, 56, 28, 10);
    ctx.fillStyle = id === 'S1' ? '#FFE1E8' : '#FFFBF5';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6E4634';
    ctx.beginPath();
    ctx.moveTo(42, 40); ctx.lineTo(36, 22); ctx.lineTo(54, 36); ctx.closePath();
    ctx.moveTo(86, 40); ctx.lineTo(92, 22); ctx.lineTo(74, 36); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F5C147';
    ctx.beginPath();
    ctx.moveTo(52, 36); ctx.lineTo(54, 20); ctx.lineTo(64, 28); ctx.lineTo(74, 20); ctx.lineTo(76, 36); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F07C8C';
    ctx.beginPath();
    ctx.arc(44, 66, 6, 0, Math.PI * 2);
    ctx.arc(64, 66, 6, 0, Math.PI * 2);
    ctx.arc(84, 66, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawStarShape(ctx, 102, 26, 4, 10, 4, '#FFD55C', OUTLINE);
  } else if (id === 'B1') {
    const beans: Array<[number, number, number]> = [[48, 72, -0.4], [76, 74, 0.3], [62, 52, 0.1]];
    for (let bi = 0; bi < beans.length; bi += 1) {
      ctx.save();
      ctx.translate(beans[bi][0], beans[bi][1]);
      ctx.rotate(beans[bi][2]);
      ctx.fillStyle = '#7A4A33';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#D5A783';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.quadraticCurveTo(5, 0, 0, 15);
      ctx.stroke();
      ctx.restore();
    }
    drawGloss(ctx, 56, 44, 3.5);
  } else if (id === 'B2') {
    ctx.beginPath();
    ctx.arc(92, 68, 12, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    roundRectPath(ctx, 32, 48, 58, 48, 16);
    ctx.fillStyle = '#FFFBF4';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7A472C';
    ctx.beginPath();
    ctx.ellipse(61, 52, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 46, 64, 4);
  } else if (id === 'B3') {
    ctx.beginPath();
    ctx.arc(96, 68, 13, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    roundRectPath(ctx, 28, 44, 66, 54, 20);
    ctx.fillStyle = '#F7E7D4';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B87F54';
    ctx.beginPath();
    ctx.ellipse(61, 48, 30, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.arc(56, 46, 5, 0, Math.PI * 2);
    ctx.arc(66, 46, 5, 0, Math.PI * 2);
    ctx.lineTo(61, 54);
    ctx.closePath();
    ctx.fill();
    drawGloss(ctx, 42, 66, 4.5);
  } else if (id === 'B4') {
    roundRectPath(ctx, 36, 30, 56, 70, 12);
    ctx.fillStyle = '#FFF7EA';
    ctx.fill();
    ctx.fillStyle = '#B57B4C';
    ctx.fillRect(38, 56, 52, 22);
    ctx.fillStyle = '#E89B4C';
    ctx.fillRect(38, 44, 52, 12);
    roundRectPath(ctx, 36, 30, 56, 70, 12);
    ctx.stroke();
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.arc(64, 32, 22, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 50, 26, 4);
  } else if (id === 'B5') {
    roundRectPath(ctx, 34, 38, 60, 62, 14);
    ctx.fillStyle = '#84C196';
    ctx.fill();
    ctx.fillStyle = '#FFF9F0';
    ctx.fillRect(36, 74, 56, 24);
    roundRectPath(ctx, 34, 38, 60, 62, 14);
    ctx.stroke();
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.ellipse(64, 38, 20, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F497A6';
    ctx.beginPath();
    ctx.arc(64, 40, 5.5, 0, Math.PI * 2);
    ctx.arc(54, 33, 3.2, 0, Math.PI * 2);
    ctx.arc(64, 30, 3.2, 0, Math.PI * 2);
    ctx.arc(74, 33, 3.2, 0, Math.PI * 2);
    ctx.fill();
    drawGloss(ctx, 44, 56, 4);
  } else if (id === 'B6') {
    ctx.fillStyle = '#F5E5D0';
    ctx.beginPath();
    ctx.ellipse(64, 92, 46, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8CC4A8';
    ctx.beginPath();
    ctx.arc(48, 66, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 68, 64, 30, 26, 8);
    ctx.fillStyle = '#FFFBF4';
    ctx.fill();
    ctx.stroke();
    drawStarShape(ctx, 96, 30, 4, 10, 4, '#FFD55C', OUTLINE);
    drawGloss(ctx, 40, 56, 4.5);
  } else if (id === 'C1') {
    ctx.fillStyle = '#EB5E74';
    ctx.beginPath();
    ctx.moveTo(64, 98);
    ctx.bezierCurveTo(28, 80, 28, 38, 64, 42);
    ctx.bezierCurveTo(100, 38, 100, 80, 64, 98);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7CB798';
    ctx.beginPath();
    ctx.moveTo(64, 42); ctx.lineTo(44, 30); ctx.lineTo(58, 36);
    ctx.lineTo(64, 24); ctx.lineTo(70, 36); ctx.lineTo(84, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFE4A0';
    const seeds: Array<[number, number]> = [[52, 62], [64, 58], [76, 62], [58, 76], [70, 76], [64, 86]];
    for (let si = 0; si < seeds.length; si += 1) {
      ctx.beginPath();
      ctx.arc(seeds[si][0], seeds[si][1], 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGloss(ctx, 48, 52, 4.5);
  } else if (id === 'C2') {
    roundRectPath(ctx, 34, 44, 60, 56, 16);
    ctx.fillStyle = '#E86278';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 44, 60, 40, 24, 6);
    ctx.fillStyle = '#FFF8EE';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 30, 30, 68, 18, 8);
    ctx.fillStyle = '#FFD3DF';
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 44, 52, 4);
  } else if (id === 'C3') {
    ctx.fillStyle = '#FFF9FA';
    ctx.beginPath();
    ctx.ellipse(64, 74, 40, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#EB5E74';
    ctx.beginPath();
    ctx.arc(64, 72, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, 44, 62, 5);
  } else if (id === 'C4') {
    ctx.fillStyle = '#E5A152';
    ctx.beginPath();
    ctx.moveTo(26, 66); ctx.lineTo(36, 98); ctx.lineTo(92, 98); ctx.lineTo(102, 66); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF5DD';
    ctx.beginPath();
    ctx.ellipse(64, 66, 38, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const bPos: Array<[number, number]> = [[46, 56], [64, 48], [82, 56]];
    for (let bj = 0; bj < bPos.length; bj += 1) {
      ctx.fillStyle = '#EB5E74';
      ctx.beginPath();
      ctx.arc(bPos[bj][0], bPos[bj][1], 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawGloss(ctx, 58, 44, 4);
  } else if (id === 'C5') {
    const macs = [
      { x: 46, y: 74, c: '#F59BB0' },
      { x: 82, y: 74, c: '#9DD1B2' },
      { x: 64, y: 48, c: '#FFE09E' },
    ];
    for (let mi = 0; mi < macs.length; mi += 1) {
      const m = macs[mi];
      ctx.fillStyle = m.c;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y - 6, 22, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(m.x, m.y + 6, 22, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(m.x - 19, m.y - 3, 38, 6);
    }
    drawGloss(ctx, 56, 40, 4);
  } else if (id === 'C6') {
    ctx.fillStyle = '#FFF4F7';
    ctx.beginPath();
    ctx.moveTo(36, 46); ctx.lineTo(54, 88); ctx.lineTo(74, 88); ctx.lineTo(92, 46); ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F5B5C5';
    ctx.beginPath();
    ctx.arc(64, 44, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#EB5E74';
    ctx.beginPath();
    ctx.arc(64, 26, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(46, 98); ctx.lineTo(82, 98);
    ctx.moveTo(64, 88); ctx.lineTo(64, 98);
    ctx.stroke();
    drawStarShape(ctx, 98, 28, 4, 10, 4, '#FFD55C', OUTLINE);
  } else if (id === 'E1' || id === 'E2' || id === 'E3') {
    const w = id === 'E1' ? 38 : id === 'E2' ? 50 : 62;
    const x0 = 64 - w / 2;
    roundRectPath(ctx, x0, 44, w, 54, 14);
    ctx.fillStyle = '#FFFDF8';
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, x0 + 6, 62, w - 12, 24, 6);
    ctx.fillStyle = id === 'E3' ? '#58A8DD' : '#8CC5E8';
    ctx.fill();
    roundRectPath(ctx, 50, 26, 28, 18, 7);
    ctx.fillStyle = '#FFD1DC';
    ctx.fill();
    ctx.stroke();
    drawGloss(ctx, x0 + 12, 54, 4);
  } else if (id === 'T1' || id === 'T2' || id === 'T3') {
    const rOut = id === 'T1' ? 28 : id === 'T2' ? 34 : 40;
    const starFill = id === 'T1' ? '#F4C361' : id === 'T2' ? '#F7B93E' : '#FFA62B';
    drawStarShape(ctx, 64, 64, 5, rOut, rOut * 0.5, starFill, OUTLINE);
    drawGloss(ctx, 54, 52, 4.5);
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
        // 窝睡：柔和 zZ 睡眠气泡
        ctx.save();
        ctx.fillStyle = '#8A6B58';
        ctx.font = `bold ${Math.round(12 * s)}px sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText('zZ', x + 18 * s, y - 26 * s + zb);
        ctx.restore();
      } else if (pose === 1) {
        // 踩奶：粉红小爱心与肉垫律动符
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
        // 伸懒腰：舒展弯弧动感线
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
        // 坐姿：头顶小金星闪耀
        drawStarShape(ctx, x + 18 * s, y - 34 * s, 4, 7 * s, 3 * s, '#FFD55C', OUTLINE);
      }
    }

    if (showHeartBubble) {
      const bob0 = Math.sin(timeSec * 4 + catDef.id) * 3;
      ctx.save();
      ctx.translate(x + 22 * s, y - 34 * s + bob0);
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
    return;
  }

  // 程序骨骼猫兜底绘制
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -s : s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.6;

  const breath = Math.sin(timeSec * (feverOn ? 7 : 2.6) + catDef.id) * 1.6;
  const tailWag = Math.sin(timeSec * (feverOn ? 8 : 3.2) + catDef.id * 1.3) * 0.25;
  const bounceY = feverOn ? -Math.abs(Math.sin(timeSec * 8 + catDef.id)) * 7 : 0;
  ctx.translate(0, bounceY);

  ctx.fillStyle = 'rgba(130, 92, 62, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // 尾巴
  ctx.save();
  ctx.translate(16, 8);
  ctx.rotate(tailWag + (pose === 2 ? -0.5 : 0));
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(14, -6, 12, -18);
  ctx.stroke();
  ctx.strokeStyle = catDef.bodyColor;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  ctx.restore();

  // 身体与肚皮
  const bodyRx = pose === 2 ? 22 : 18;
  const bodyRy = pose === 0 ? 13 : 15 + breath * 0.3;
  ctx.fillStyle = catDef.bodyColor;
  ctx.beginPath();
  ctx.ellipse(0, 6 - breath * 0.2, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = catDef.bellyColor;
  ctx.beginPath();
  ctx.ellipse(-2, 9, bodyRx * 0.55, bodyRy * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  if (catDef.patchColor) {
    ctx.fillStyle = catDef.patchColor;
    ctx.beginPath();
    ctx.arc(8, 2, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // 双爪
  const kneadL = pose === 1 || feverOn ? Math.sin(timeSec * 9 + catDef.id) * 3 : 0;
  const kneadR = pose === 1 || feverOn ? -kneadL : 0;
  ctx.fillStyle = catDef.bellyColor;
  ctx.beginPath();
  ctx.ellipse(-9, 16 + kneadL, 5.5, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(5, 16 + kneadR, 5.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 头部与耳朵
  const headY = -12 + breath * 0.5 + (pose === 0 ? 5 : 0);
  ctx.fillStyle = catDef.bodyColor;
  ctx.beginPath();
  ctx.moveTo(-14, headY - 8); ctx.lineTo(-17, headY - 22); ctx.lineTo(-4, headY - 14); ctx.closePath();
  ctx.moveTo(14, headY - 8); ctx.lineTo(17, headY - 22); ctx.lineTo(4, headY - 14); ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, headY, 17, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 虎斑纹
  ctx.strokeStyle = catDef.stripeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, headY - 11); ctx.lineTo(-3, headY - 6);
  ctx.moveTo(0, headY - 12); ctx.lineTo(0, headY - 6);
  ctx.moveTo(4, headY - 11); ctx.lineTo(3, headY - 6);
  ctx.stroke();

  // 腮红与眼睛
  ctx.fillStyle = 'rgba(240, 124, 140, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-10, headY + 3, 3.8, 2.2, 0, 0, Math.PI * 2);
  ctx.ellipse(10, headY + 3, 3.8, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const blink = pose === 0 || Math.sin(timeSec * 0.9 + catDef.id * 2.7) > 0.96;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.1;
  if (blink) {
    ctx.beginPath();
    ctx.arc(-6, headY, 3, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(6, headY, 3, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  } else {
    ctx.fillStyle = catDef.eyeColor;
    ctx.beginPath();
    ctx.arc(-6, headY, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = catDef.eyeColorRight || catDef.eyeColor;
    ctx.beginPath();
    ctx.arc(6, headY, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-6.8, headY - 0.9, 1, 0, Math.PI * 2);
    ctx.arc(5.2, headY - 0.9, 1, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#F07C8C';
  ctx.beginPath();
  ctx.arc(0, headY + 3, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3, headY + 5.5);
  ctx.quadraticCurveTo(-1.5, headY + 7.5, 0, headY + 5);
  ctx.quadraticCurveTo(1.5, headY + 7.5, 3, headY + 5.5);
  ctx.stroke();

  if (catDef.accessory === 'chef_hat') {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, headY - 21, 9, 0, Math.PI * 2);
    ctx.arc(-6, headY - 19, 6, 0, Math.PI * 2);
    ctx.arc(6, headY - 19, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (catDef.accessory === 'mint_bow' || catDef.accessory === 'pink_ribbon') {
    ctx.fillStyle = catDef.accessory === 'mint_bow' ? '#7CB798' : '#F497A6';
    ctx.beginPath();
    ctx.moveTo(0, headY + 13); ctx.lineTo(-7, headY + 9); ctx.lineTo(-7, headY + 17); ctx.closePath();
    ctx.moveTo(0, headY + 13); ctx.lineTo(7, headY + 9); ctx.lineTo(7, headY + 17); ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (catDef.accessory === 'berry_clip') {
    ctx.fillStyle = '#EB5E74';
    ctx.beginPath();
    ctx.arc(10, headY - 13, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (catDef.accessory === 'berry_cape') {
    ctx.fillStyle = '#F07C8C';
    ctx.beginPath();
    ctx.arc(0, headY + 16, 13, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  if (showHeartBubble) {
    const bob = Math.sin(timeSec * 4 + catDef.id) * 3;
    ctx.save();
    ctx.translate(x + 18 * s, y - 34 * s + bob);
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
  if (art.bgOld) {
    ctx.save();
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

    if ((areas[4] || 0) >= 1) {
      for (let bi0 = 1; bi0 <= 7; bi0 += 1) {
        const t0 = bi0 / 8;
        const gl = 0.35 + 0.35 * Math.sin(timeSec * 3.5 + bi0);
        ctx.fillStyle = `rgba(255, 232, 150, ${gl.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(w * t0, h * (0.10 + Math.sin(t0 * Math.PI) * 0.05), 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (feverOn) {
      for (let fi0 = 0; fi0 < 10; fi0 += 1) {
        const fx0 = (fi0 * 97 + timeSec * 42) % w;
        const fy0 = (fi0 * 53 + timeSec * 28) % (h * 0.85);
        drawStarShape(ctx, fx0, fy0, 4, 6, 2.5, 'rgba(255, 220, 110, 0.9)', null);
      }
    }

    const flt0 = PHOTO_FILTERS[filterIdx || 0];
    if (flt0 && filterIdx > 0) {
      ctx.fillStyle = flt0.tint;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
    return;
  }

  // 程序法式奶油甜品屋兜底实景
  ctx.save();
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

  // 拱窗
  const winX = w * 0.08;
  const winY = h * 0.12;
  const winW = w * 0.34;
  const winH = h * 0.56;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(winX, winY + winH);
  ctx.lineTo(winX, winY + winW * 0.38);
  ctx.arc(winX + winW / 2, winY + winW * 0.38, winW / 2, Math.PI, 0);
  ctx.lineTo(winX + winW, winY + winH);
  ctx.closePath();
  ctx.fillStyle = filterIdx === 3 ? '#3A4A6B' : areas[0] >= 1 ? '#D8F0FF' : '#D9E0E3';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3;
  ctx.stroke();

  if (areas[0] >= 2) {
    const stripes = 6;
    const sw = (winW + 16) / stripes;
    for (let si = 0; si < stripes; si += 1) {
      ctx.fillStyle = si % 2 === 0 ? '#E89B4C' : '#FFFBF4';
      roundRectPath(ctx, winX - 8 + si * sw, winY - 4, sw, 18, 5);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();

  // 中央甜品柜
  const cabX = w * 0.36;
  const cabY = h * 0.44;
  const cabW = w * 0.34;
  const cabH = h * 0.34;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.5;
  if (areas[1] === 0) {
    ctx.fillStyle = '#D5B594';
    roundRectPath(ctx, cabX, cabY + cabH * 0.45, cabW, cabH * 0.55, 8);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = areas[1] >= 2 ? '#FFF3D4' : '#FFF9F0';
    roundRectPath(ctx, cabX, cabY, cabW, cabH, 12);
    ctx.fill();
    ctx.stroke();
    const showcase = (unlockedDex || []).filter((id) => id !== 'A1' && id !== 'B1' && id !== 'C1').slice(-3);
    for (let di = 0; di < showcase.length; di += 1) {
      const iconSz = Math.min(34, cabW * 0.28);
      drawItemSprite(ctx, art, showcase[di], cabX + 10 + (di * (cabW - 20)) / 3, cabY + cabH * 0.12, iconSz);
    }
  }

  // 右侧猫爬架
  const treeX = w * 0.74;
  if (areas[2] >= 1) {
    ctx.fillStyle = '#D5A26B';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.2;
    ctx.fillRect(treeX + w * 0.07, h * 0.34, 10, h * 0.44);
    ctx.strokeRect(treeX + w * 0.07, h * 0.34, 10, h * 0.44);
    roundRectPath(ctx, treeX, h * 0.34, w * 0.17, 12, 6);
    ctx.fillStyle = '#F7DFC2';
    ctx.fill();
    ctx.stroke();
  }

  // 顶部灯串
  if (areas[4] >= 1) {
    const bulbCount = areas[4] >= 2 ? 9 : 5;
    for (let bi = 1; bi <= bulbCount; bi += 1) {
      const t = bi / (bulbCount + 1);
      const bx = w * t;
      const by = h * (0.09 + Math.sin(t * Math.PI) * 0.08);
      const glow = 0.65 + 0.35 * Math.sin(timeSec * 3.5 + bi);
      ctx.fillStyle = `rgba(255, 220, 122, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(bx, by + 4, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (feverOn) {
    for (let fi = 0; fi < 10; fi += 1) {
      const fx = (fi * 97 + timeSec * 42) % w;
      const fy = (fi * 53 + timeSec * 28) % (h * 0.85);
      drawStarShape(ctx, fx, fy, 4, 6, 2.5, 'rgba(255, 213, 92, 0.85)', null);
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
  const activeSrcIdx = ui.drag?.active ? ui.drag.fromIdx : ui.selectedIdx;
  const activeSrcCell = activeSrcIdx >= 0 ? state.board[activeSrcIdx] : null;
  const activeSrcId = activeSrcCell && activeSrcCell.lock === 0 && !activeSrcCell.bubbleUntil ? activeSrcCell.id : null;
  const activeSrcDef = activeSrcId ? ITEMS[activeSrcId] : null;
  const canMergeActive = Boolean(activeSrcDef && activeSrcDef.next);

  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const rc = rcOf(i);
    const cx = offsetX + rc.c * cellSize;
    const cy = offsetY + rc.r * cellSize;

    roundRectPath(ctx, cx + 2, cy + 2, cellSize - 4, cellSize - 4, 9);
    ctx.fillStyle = (rc.r + rc.c) % 2 === 0 ? '#FFFBF4' : '#F3E6D3';
    ctx.fill();

    const cell = state.board[i];
    const isSelected = ui.selectedIdx === i;
    const isHint = Boolean(ui.hintPair && (ui.hintPair[0] === i || ui.hintPair[1] === i));
    const isMatchTarget =
      canMergeActive &&
      activeSrcIdx !== i &&
      cell &&
      cell.lock === 0 &&
      !cell.bubbleUntil &&
      cell.id === activeSrcId;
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
    } else if (isMatchTarget || isGuideGen) {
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
    } else if (isHint) {
      popScale = 1 + Math.sin(timeSec * 5.5) * 0.06;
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
  if (ui.drag && ui.drag.active && activeSrcId) {
    const gSize = cellSize * 1.12;
    drawItemSprite(ctx, art, activeSrcId, ui.drag.x - gSize / 2, ui.drag.y - gSize / 2 - 8, gSize);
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
