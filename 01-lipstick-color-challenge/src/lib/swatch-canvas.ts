/**
 * 《30秒口红色感挑战》落地页 Canvas 2D 渲染器（零浏览器 DOM API，完全兼容 Taro Canvas V2）
 * 对应原版：canvas-render.js（4 种质地手臂试色笔触 + 900×1200 3:4 高定杂志风战绩海报）
 */
import { createMulberry32, hexToRgb, rgbToHex, type LipstickShade, type ResultReport } from '@/core';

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

  const swLeft = 74;
  const swW = 204;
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

  // 5. 左侧极简黑金唇釉植绒刷头剪影
  ctx.save();
  ctx.translate(46, Math.round(H * 0.5));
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const str = String(text || '');
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charAt(i);
    const next = cur + ch;
    if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      if (maxLines && lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (cur && (!maxLines || lines.length < maxLines)) {
    lines.push(cur);
  }
  return lines;
}

/** 绘制 900×1200（3:4）高定杂志风战绩海报（去原平台刊头，融入 AI 毒评与 6 位挑战码） */
export function drawResultPoster(
  ctx: CanvasRenderingContext2D,
  report: ResultReport,
  aiReview?: string,
  W = 900,
  H = 1200,
): void {
  ctx.clearRect(0, 0, W, H);

  // 1. 象牙白杂志底纸
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#FAF6F1');
  bgGrad.addColorStop(1, '#F2E9DF');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. 顶部杂志刊头
  ctx.fillStyle = '#73665E';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('PANTONE LAB · COLOR ACUITY ATELIER', 56, 58);

  ctx.fillStyle = '#1D1917';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillText('30秒口红色感挑战', 56, 104);

  ctx.strokeStyle = '#DFD3C6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 124);
  ctx.lineTo(W - 56, 124);
  ctx.stroke();

  // 3. 主潘通纯白战绩卡
  const cardX = 56;
  const cardY = 146;
  const cardW = W - 112;
  const cardH = 972;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 30);
  ctx.clip();

  // 3.1 顶部段位色卡头图
  const headH = 164;
  ctx.fillStyle = report.tierHex || '#B8332A';
  ctx.fillRect(cardX, cardY, cardW, headH);
  const headShine = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headH);
  headShine.addColorStop(0, 'rgba(255,255,255,0.16)');
  headShine.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = headShine;
  ctx.fillRect(cardX, cardY, cardW, headH);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(report.kicker, cardX + 40, cardY + 48);

  if (report.isNewBest) {
    drawRoundedRect(ctx, cardX + cardW - 172, cardY + 24, 132, 34, 17);
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText('NEW BEST', cardX + cardW - 150, cardY + 47);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillText(report.tierEn, cardX + 40, cardY + 132);

  // 3.2 称号、得分与升段提示
  const bodyX = cardX + 40;
  const bodyW = cardW - 80;
  let curY = cardY + headH + 58;

  ctx.fillStyle = '#1D1917';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(report.tierName, bodyX, curY);

  ctx.fillStyle = '#C93B43';
  ctx.font = 'bold 56px Georgia, serif';
  const scoreStr = String(report.score);
  const scoreW = ctx.measureText(scoreStr).width;
  ctx.fillText(scoreStr, cardX + cardW - 40 - scoreW, curY + 4);

  curY += 34;
  ctx.fillStyle = '#73665E';
  ctx.font = '21px sans-serif';
  ctx.fillText(report.subline, bodyX, curY);

  curY += 28;
  ctx.fillStyle = '#9C7228';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(report.nextTierText, bodyX, curY);

  curY += 24;
  ctx.strokeStyle = '#F0E8E0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bodyX, curY);
  ctx.lineTo(bodyX + bodyW, curY);
  ctx.stroke();

  // 3.3 三维度色感体检仪
  curY += 34;
  for (let i = 0; i < report.meters.length && i < 3; i += 1) {
    const m = report.meters[i];
    ctx.fillStyle = '#544A44';
    ctx.font = '21px sans-serif';
    ctx.fillText(m.label, bodyX, curY);

    const valW = ctx.measureText(m.valText).width;
    ctx.fillStyle = '#1D1917';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText(m.valText, bodyX + bodyW - valW, curY);

    curY += 13;
    drawRoundedRect(ctx, bodyX, curY, bodyW, 12, 6);
    ctx.fillStyle = '#F0E8E0';
    ctx.fill();

    const pct = Math.max(0, Math.min(100, Number(m.pct) || 0));
    if (pct > 0) {
      drawRoundedRect(ctx, bodyX, curY, Math.max(12, Math.round((bodyW * pct) / 100)), 12, 6);
      ctx.fillStyle = '#C93B43';
      ctx.fill();
    }
    curY += 42;
  }

  // 3.4 汇总行
  ctx.fillStyle = '#73665E';
  ctx.font = '20px sans-serif';
  ctx.fillText(report.summary, bodyX, curY + 4);
  curY += 28;

  // 3.5 AI 时尚主编毒评 / 静态金句卡片
  const commentText = aiReview || report.quote;
  const quoteH = 98;
  drawRoundedRect(ctx, bodyX, curY, bodyW, quoteH, 14);
  ctx.fillStyle = '#FAF7F4';
  ctx.fill();
  ctx.fillStyle = '#C69B53';
  ctx.fillRect(bodyX, curY, 7, quoteH);

  ctx.fillStyle = '#3A322E';
  ctx.font = '20px sans-serif';
  const qLines = wrapLines(ctx, commentText, bodyW - 42, 3);
  const qStartY = qLines.length <= 1 ? curY + 56 : qLines.length === 2 ? curY + 40 : curY + 30;
  for (let ql = 0; ql < qLines.length; ql += 1) {
    ctx.fillText(qLines[ql], bodyX + 24, qStartY + ql * 28);
  }
  curY += quoteH + 20;

  // 3.6 本局失误复盘（最多 2 条）
  const mistakes = report.mistakes.slice(0, 2);
  if (mistakes.length > 0) {
    ctx.fillStyle = '#1D1917';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('本局失误复盘', bodyX, curY + 14);
    curY += 26;

    for (let mkIdx = 0; mkIdx < mistakes.length; mkIdx += 1) {
      const mk = mistakes[mkIdx];
      const rowH = 44;
      drawRoundedRect(ctx, bodyX, curY, bodyW, rowH, 10);
      ctx.fillStyle = '#FAF7F4';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(bodyX + 22, curY + 22, 10, 0, Math.PI * 2);
      ctx.fillStyle = mk.hexA;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bodyX + 48, curY + 22, 10, 0, Math.PI * 2);
      ctx.fillStyle = mk.hexB;
      ctx.fill();

      ctx.fillStyle = '#1D1917';
      ctx.font = '19px sans-serif';
      ctx.fillText(mk.label, bodyX + 70, curY + 29);

      const tagW = ctx.measureText(mk.tagText).width;
      ctx.fillStyle = '#73665E';
      ctx.fillText(mk.tagText, bodyX + bodyW - 14 - tagW, curY + 29);

      curY += rowH + 10;
    }
  }

  // 3.7 同题挑战码区域
  if (report.pkCode) {
    const pkBoxH = 98;
    const pkBoxY = Math.min(Math.max(curY + 8, cardY + cardH - pkBoxH - 28), cardY + cardH - pkBoxH - 18);
    drawRoundedRect(ctx, bodyX, pkBoxY, bodyW, pkBoxH, 16);
    ctx.fillStyle = '#FAF7F4';
    ctx.fill();
    ctx.strokeStyle = '#D6C7B8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#73665E';
    ctx.font = '19px sans-serif';
    const pkHint = '打开《30秒口红色感挑战》输入同题挑战码 PK';
    const pkHintW = ctx.measureText(pkHint).width;
    ctx.fillText(pkHint, bodyX + (bodyW - pkHintW) / 2, pkBoxY + 34);

    ctx.fillStyle = '#1D1917';
    ctx.font = 'bold 38px Georgia, serif';
    const codeW = ctx.measureText(report.pkCode).width;
    ctx.fillText(report.pkCode, bodyX + (bodyW - codeW) / 2, pkBoxY + 78);
  }
  ctx.restore();

  // 4. 页脚引导
  ctx.fillStyle = '#73665E';
  ctx.font = '21px sans-serif';
  const footText = '你是「人间潘通」还是「直男审美天花板」？抖音搜同款立刻开测';
  const footW = ctx.measureText(footText).width;
  ctx.fillText(footText, (W - footW) / 2, H - 36);
}
