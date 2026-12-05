/**
 * 《30秒口红色感挑战》落地页 Canvas 2D 渲染器（零浏览器 DOM API，完全兼容 Taro Canvas V2）
 * 对应原版：canvas-render.js（4 种质地手臂试色笔触）
 */
import { createMulberry32, hexToRgb, rgbToHex, type LipstickShade } from '@/core';

function adjustRgb(hex: string, delta: number): string {
  const rgb = hexToRgb(hex);
  return rgbToHex(rgb.r + delta, rgb.g + delta, rgb.b + delta);
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
}

function buildSwatchPath(ctx: CanvasRenderingContext2D, left: number, top: number, w: number, h: number) {
  ctx.beginPath();
  ctx.moveTo(left + 20, top + 6);
  ctx.bezierCurveTo(left + w * 0.32, top - 2, left + w * 0.68, top + 3, left + w - 12, top + 10);
  ctx.bezierCurveTo(left + w + 5, top + h * 0.38, left + w - 2, top + h * 0.72, left + w - 16, top + h - 8);
  ctx.bezierCurveTo(left + w * 0.65, top + h + 3, left + w * 0.28, top + h - 1, left + 18, top + h - 6);
  ctx.bezierCurveTo(left - 2, top + h * 0.76, left - 2, top + h * 0.24, left + 20, top + 6);
  ctx.closePath();
}

/** 绘制 4 种高定质地唇釉试色笔触（320×140 逻辑画布） */
export function drawLipstickSwatch(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  seedVal = 101,
  W = 320,
  H = 140,
): void {
  const rng = createMulberry32((seedVal || 101) >>> 0);
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) {
    (ctx as CanvasRenderingContext2D & { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
  }
  ctx.clearRect(0, 0, W, H);

  // 1. 柔暖肤色手臂试色卡底衬
  const skinGrad = ctx.createLinearGradient(0, 0, W, H);
  skinGrad.addColorStop(0, '#F8E8DA');
  skinGrad.addColorStop(0.55, '#F3DCCB');
  skinGrad.addColorStop(1, '#ECD0BC');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, W, H);

  const armGlow = ctx.createLinearGradient(0, 0, 0, H);
  armGlow.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  armGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  armGlow.addColorStop(1, 'rgba(130, 82, 58, 0.08)');
  ctx.fillStyle = armGlow;
  ctx.fillRect(0, 0, W, H);

  const swLeft = Math.round(W * 0.23);
  const swW = Math.round(W * 0.64);
  const swH = Math.round(H * 0.46);
  const swTop = Math.round((H - swH) / 2);

  // 2. 右侧干刷尾迹细丝
  ctx.save();
  for (let b = 0; b < 9; b += 1) {
    const by = swTop + 7 + (b / 8) * (swH - 14) + (rng() - 0.5) * 3;
    const blen = 14 + rng() * 22;
    const bw = 1.6 + rng() * 2.1;
    const bGrad = ctx.createLinearGradient(swLeft + swW - 22, by, swLeft + swW - 10 + blen, by);
    bGrad.addColorStop(0, hexToRgba(shade.hex, 0.78));
    bGrad.addColorStop(1, hexToRgba(shade.hex, 0.02));
    ctx.strokeStyle = bGrad;
    ctx.lineWidth = bw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(swLeft + swW - 22, by);
    ctx.lineTo(swLeft + swW - 10 + blen, by + (rng() - 0.5) * 2.5);
    ctx.stroke();
  }
  ctx.restore();

  // 3. 柔雾晕染边缘
  if (shade.finish === 'velvet') {
    ctx.save();
    ctx.translate(-2, 0);
    buildSwatchPath(ctx, swLeft - 3, swTop - 3, swW + 6, swH + 6);
    ctx.fillStyle = hexToRgba(shade.hex, 0.22);
    ctx.fill();
    buildSwatchPath(ctx, swLeft - 1, swTop - 1, swW + 2, swH + 2);
    ctx.fillStyle = hexToRgba(shade.hex, 0.42);
    ctx.fill();
    ctx.restore();
  }

  // 4. 按质地分层的笔触主体
  ctx.save();
  buildSwatchPath(ctx, swLeft, swTop, swW, swH);
  ctx.clip();

  const bodyGrad = ctx.createLinearGradient(swLeft, swTop, swLeft + swW, swTop + swH);
  bodyGrad.addColorStop(0, adjustRgb(shade.hex, -8));
  bodyGrad.addColorStop(0.2, shade.hex);
  bodyGrad.addColorStop(0.82, shade.hex);
  bodyGrad.addColorStop(1, hexToRgba(shade.hex, 0.78));
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(swLeft - 6, swTop - 6, swW + 12, swH + 12);

  if (shade.finish === 'gloss') {
    const rimGrad = ctx.createLinearGradient(0, swTop + swH - 14, 0, swTop + swH);
    rimGrad.addColorStop(0, 'rgba(0,0,0,0)');
    rimGrad.addColorStop(1, 'rgba(20,0,5,0.22)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(swLeft, swTop + swH - 14, swW, 16);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(swLeft + 22, swTop + 13);
    ctx.quadraticCurveTo(swLeft + swW * 0.45, swTop + 7, swLeft + swW * 0.74, swTop + 14);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.74)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(swLeft + 32, swTop + 11);
    ctx.quadraticCurveTo(swLeft + swW * 0.46, swTop + 6, swLeft + swW * 0.62, swTop + 11);
    ctx.stroke();
  } else if (shade.finish === 'velvet') {
    ctx.fillStyle = 'rgba(255, 248, 244, 0.09)';
    for (let p = 0; p < 140; p += 1) {
      ctx.fillRect(swLeft + rng() * swW, swTop + rng() * swH, 1.5, 1.5);
    }
  } else if (shade.finish === 'matte') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    for (let mx = swLeft - 20; mx < swLeft + swW + 20; mx += 7) {
      ctx.beginPath();
      ctx.moveTo(mx, swTop + swH);
      ctx.lineTo(mx + 14, swTop);
      ctx.stroke();
    }
  } else if (shade.finish === 'satin') {
    const satinGrad = ctx.createLinearGradient(0, swTop + 4, 0, swTop + swH - 4);
    satinGrad.addColorStop(0, 'rgba(255,245,238,0)');
    satinGrad.addColorStop(0.38, 'rgba(255,245,238,0.22)');
    satinGrad.addColorStop(0.62, 'rgba(255,245,238,0.06)');
    satinGrad.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = satinGrad;
    ctx.fillRect(swLeft, swTop, swW, swH);
  }
  ctx.restore();

  // 5. 左侧极简黑金唇釉植绒刷头剪影（按窄屏画布宽等比缩放，防止 320px 屏左端裁切）
  ctx.save();
  const brushScale = Math.min(1, W / 320);
  ctx.translate(Math.round(W * 0.145), Math.round(H * 0.5));
  ctx.scale(brushScale, brushScale);
  ctx.rotate(-0.24);
  ctx.fillStyle = '#1D1917';
  ctx.fillRect(-52, -4, 34, 8);
  ctx.fillStyle = '#C69B53';
  ctx.fillRect(-20, -4.5, 6, 9);
  ctx.fillStyle = '#E8DFD5';
  ctx.fillRect(-14, -2, 16, 4);
  ctx.beginPath();
  ctx.moveTo(1, -5);
  ctx.quadraticCurveTo(18, -7, 22, 0);
  ctx.quadraticCurveTo(18, 7, 1, 5);
  ctx.closePath();
  ctx.fillStyle = shade.hex;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(5, -2.5);
  ctx.quadraticCurveTo(13, -3.5, 17, -1);
  ctx.stroke();
  ctx.restore();
}
