/**
 * 《30秒口红色感挑战》落地页 Canvas 2D 渲染器（零浏览器 DOM API，完全兼容 Taro Canvas V2）
 * - 真实高定美妆「口红膏体横向涂抹」形态语言：
 *   斜切起笔压痕 → 厚涂堆料区 → 中段起伏膏脊（明暗立体起伏）→ 下缘重积料 → 右端自然拉薄与多层次渐隐擦痕
 * - 四种质地（Gloss / Velvet / Matte / Satin）在边缘虚实、膏脊立体度、微粒色调与高光结构上清晰区分
 * - 全程标准 Canvas 2D Bézier 路径（不依赖 Path2D），保证抖音 iOS/Android Canvas V2 100% 兼容
 */
import Taro from '@tarojs/taro';
import { createMulberry32, hexToRgb, rgbToHex, type LipstickShade } from '@/core';
import { getCachedPixelRatio } from '@/lib/canvas-game';

export interface SwatchRenderOptions {
  /** 0 ~ 1 动态扫光进度（仅对 gloss / satin 生效；未传时绘制纯静态质感） */
  highlightProgress?: number;
  /** 可选覆盖渲染 DPR（默认使用 canvas-game 模块级缓存，上限 2） */
  dpr?: number;
}

interface SmearBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SmearJitter {
  topDip: number;
  topSwell: number;
  botSwell: number;
  botDip: number;
  headAngle: number;
  tailSlope: number;
  tailTip1: number;
  tailTip2: number;
}

interface StaticSwatchCacheEntry {
  canvas: unknown;
  smearBox: SmearBox;
  jitter: SmearJitter;
}

const MAX_STATIC_SWATCH_CACHE = 16;
const staticSwatchCache = new Map<string, StaticSwatchCacheEntry>();
let offscreenSupported: boolean | null = null;

function tryCreateOffscreenCanvas(
  physW: number,
  physH: number,
): { canvas: any; ctx: CanvasRenderingContext2D } | null {
  if (offscreenSupported === false) return null;
  try {
    let canvas: any = null;
    if (typeof (Taro as any).createOffscreenCanvas === 'function') {
      canvas = (Taro as any).createOffscreenCanvas({ type: '2d', width: physW, height: physH });
    } else if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(physW, physH);
    }
    if (!canvas || typeof canvas.getContext !== 'function') {
      offscreenSupported = false;
      return null;
    }
    if (canvas.width !== physW) canvas.width = physW;
    if (canvas.height !== physH) canvas.height = physH;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) {
      offscreenSupported = false;
      return null;
    }
    offscreenSupported = true;
    return { canvas, ctx };
  } catch {
    offscreenSupported = false;
    return null;
  }
}

function setStaticCacheEntry(key: string, entry: StaticSwatchCacheEntry): void {
  if (staticSwatchCache.has(key)) {
    staticSwatchCache.delete(key);
  } else if (staticSwatchCache.size >= MAX_STATIC_SWATCH_CACHE) {
    const oldestKey = staticSwatchCache.keys().next().value;
    if (oldestKey !== undefined) {
      staticSwatchCache.delete(oldestKey);
    }
  }
  staticSwatchCache.set(key, entry);
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp01(alpha).toFixed(3)})`;
}

/** 按比例向暖象牙白提亮，避免死白发灰 */
function lightenHex(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  const t = clamp01(amount);
  const r = Math.round(rgb.r + (255 - rgb.r) * t);
  const g = Math.round(rgb.g + (246 - rgb.g) * t);
  const b = Math.round(rgb.b + (240 - rgb.b) * t);
  return rgbToHex(r, g, b);
}

/** 按比例向深酒棕压暗，模拟真实厚涂膏体暗部与积料边缘 */
function darkenHex(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  const t = clamp01(amount);
  const r = Math.round(rgb.r * (1 - t) + 18 * t);
  const g = Math.round(rgb.g * (1 - t) + 3 * t);
  const b = Math.round(rgb.b * (1 - t) + 7 * t);
  return rgbToHex(r, g, b);
}

function createSmearJitter(rng: () => number): SmearJitter {
  return {
    topDip: (rng() - 0.5) * 0.035,
    topSwell: (rng() - 0.5) * 0.035,
    botSwell: (rng() - 0.5) * 0.035,
    botDip: (rng() - 0.5) * 0.03,
    headAngle: (rng() - 0.5) * 0.025,
    tailSlope: (rng() - 0.5) * 0.03,
    tailTip1: (rng() - 0.5) * 0.03,
    tailTip2: (rng() - 0.5) * 0.03,
  };
}

/**
 * 1. 构造真实「斜切口红膏体横向抹痕」非对称轮廓
 * - 左侧起笔呈真实口红斜切面压下后的微倾钝缘（非圆球头），左下角略有堆料鼓感
 * - 上缘向右展开时带细微手腕起伏并自然微收，绝非平整直线
 * - 右端自然斜向收束并顺刷痕分出柔和参差薄尾（无卡通圆头、无生硬大缺口）
 * - 下缘略沉且中前段更厚实，呈现重力与按压方向造成的积料轮廓
 */
function buildLipSmearPath(
  ctx: CanvasRenderingContext2D,
  box: SmearBox,
  j: SmearJitter,
  expandX = 0,
  expandY = 0,
): void {
  const x = box.x - expandX;
  const y = box.y - expandY;
  const w = box.w + expandX * 2;
  const h = box.h + expandY * 2;

  ctx.beginPath();

  // 左下起笔压痕角（口红膏体斜切边初次压在皮肤上的落笔点）
  ctx.moveTo(x + w * (0.03 + j.headAngle), y + h * 0.72);

  // 左侧斜切起笔缘：略向右上方倾斜的微弧钝边（打破胶囊对称左端）
  ctx.bezierCurveTo(
    x + w * 0.005,
    y + h * 0.52,
    x + w * 0.045,
    y + h * 0.25,
    x + w * (0.14 + j.headAngle),
    y + h * (0.17 + j.topDip),
  );

  // 上缘前中段：饱满压开，随后轻微起伏
  ctx.bezierCurveTo(
    x + w * 0.27,
    y + h * (0.115 + j.topSwell),
    x + w * 0.45,
    y + h * (0.195 + j.topDip),
    x + w * 0.62,
    y + h * (0.165 - j.topSwell * 0.5),
  );

  // 上缘后段向右下柔和收束进入拖尾区
  ctx.bezierCurveTo(
    x + w * 0.76,
    y + h * (0.145 + j.tailSlope),
    x + w * 0.87,
    y + h * (0.21 + j.tailSlope),
    x + w * (0.945 + j.tailTip1),
    y + h * 0.305,
  );

  // 右端自然抹尾：顺擦痕斜切微锯齿收束（贴合真实拉薄笔锋）
  ctx.bezierCurveTo(
    x + w * (0.92 + j.tailTip1),
    y + h * 0.37,
    x + w * 0.895,
    y + h * 0.41,
    x + w * (0.965 + j.tailTip2),
    y + h * 0.47,
  );

  ctx.bezierCurveTo(
    x + w * (0.985 + j.tailTip2),
    y + h * 0.53,
    x + w * 0.915,
    y + h * 0.585,
    x + w * (0.94 + j.tailTip1),
    y + h * 0.645,
  );

  ctx.bezierCurveTo(
    x + w * 0.895,
    y + h * 0.715,
    x + w * 0.84,
    y + h * 0.745,
    x + w * 0.77,
    y + h * (0.785 + j.botDip),
  );

  // 下缘中后段：比上缘更沉、有厚涂积料微弧
  ctx.bezierCurveTo(
    x + w * 0.64,
    y + h * (0.86 + j.botSwell),
    x + w * 0.46,
    y + h * (0.835 + j.botDip),
    x + w * 0.31,
    y + h * (0.88 + j.botSwell),
  );

  // 下缘左前段：起笔堆积厚边，收口回到左下压笔角
  ctx.bezierCurveTo(
    x + w * 0.16,
    y + h * 0.905,
    x + w * 0.06,
    y + h * 0.855,
    x + w * (0.03 + j.headAngle),
    y + h * 0.72,
  );

  ctx.closePath();
}

/** 2. 柔暖肤色手臂试色底衬 */
function drawBackground(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const skinGrad = ctx.createLinearGradient(0, 0, W, H);
  skinGrad.addColorStop(0, '#F7E7DA');
  skinGrad.addColorStop(0.52, '#F2DCCB');
  skinGrad.addColorStop(1, '#EAD0BC');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, W, H);

  // 柔和手臂圆柱受光渐变（上柔亮、下微暖暗）
  const armGlow = ctx.createLinearGradient(0, 0, 0, H);
  armGlow.addColorStop(0, 'rgba(255, 252, 248, 0.32)');
  armGlow.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
  armGlow.addColorStop(1, 'rgba(128, 82, 58, 0.09)');
  ctx.fillStyle = armGlow;
  ctx.fillRect(0, 0, W, H);
}

/**
 * 3. 右端薄擦晕染面 + 层次分明的干刷/膏体拖尾（自然从主体延伸而出，而非独立装饰线）
 */
function drawLipSmearTail(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  rng: () => number,
): void {
  const { x, y, w, h } = box;
  const washBase = shade.finish === 'velvet' ? 0.28 : shade.finish === 'matte' ? 0.22 : 0.3;

  ctx.save();

  // 3a. 宽幅渐隐薄擦底面（膏体尾部拉薄后透出底层暖肤色）
  const sheer1 = ctx.createLinearGradient(x + w * 0.74, y + h * 0.35, x + w * 1.15, y + h * 0.45);
  sheer1.addColorStop(0, hexToRgba(shade.hex, washBase));
  sheer1.addColorStop(0.48, hexToRgba(shade.hex, washBase * 0.44));
  sheer1.addColorStop(1, hexToRgba(shade.hex, 0));
  ctx.fillStyle = sheer1;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.72, y + h * 0.17);
  ctx.bezierCurveTo(x + w * 0.9, y + h * 0.18, x + w * 1.06, y + h * 0.25, x + w * 1.15, y + h * 0.34);
  ctx.bezierCurveTo(x + w * 1.11, y + h * 0.58, x + w * 0.98, y + h * 0.76, x + w * 0.74, y + h * 0.8);
  ctx.closePath();
  ctx.fill();

  // 3b. 中段局部薄擦舌面（增强不规则层次）
  const sheer2 = ctx.createLinearGradient(x + w * 0.8, y + h * 0.48, x + w * 1.19, y + h * 0.54);
  sheer2.addColorStop(0, hexToRgba(lightenHex(shade.hex, 0.06), washBase * 0.78));
  sheer2.addColorStop(0.6, hexToRgba(shade.hex, washBase * 0.26));
  sheer2.addColorStop(1, hexToRgba(shade.hex, 0));
  ctx.fillStyle = sheer2;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.78, y + h * 0.34);
  ctx.bezierCurveTo(x + w * 0.98, y + h * 0.35, x + w * 1.12, y + h * 0.43, x + w * 1.19, y + h * 0.51);
  ctx.bezierCurveTo(x + w * 1.12, y + h * 0.63, x + w * 0.96, y + h * 0.7, x + w * 0.76, y + h * 0.68);
  ctx.closePath();
  ctx.fill();

  // 3c. 宽窄交替的膏体拖擦带（用渐尖闭合形状 + 柔和拉丝，呈现真实收笔拉薄而非机械细线）
  const bandCount = 5;
  for (let b = 0; b < bandCount; b += 1) {
    const bt = (b + 0.35) / bandCount;
    const by = y + h * (0.21 + bt * 0.55) + (rng() - 0.5) * h * 0.04;
    const bx = x + w * (0.76 + rng() * 0.09);
    const blen = w * (0.14 + rng() * 0.22) * (1 - Math.abs(bt - 0.48) * 0.45);
    const thick = h * (0.055 + rng() * 0.045);
    const drift = (rng() - 0.46) * h * 0.07;
    const alpha = 0.38 + rng() * 0.26;

    const grad = ctx.createLinearGradient(bx, by, bx + blen, by + drift);
    grad.addColorStop(0, hexToRgba(shade.hex, alpha));
    grad.addColorStop(0.55, hexToRgba(shade.hex, alpha * 0.42));
    grad.addColorStop(1, hexToRgba(shade.hex, 0));

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx, by - thick * 0.5);
    ctx.bezierCurveTo(
      bx + blen * 0.42,
      by - thick * 0.38 + drift * 0.3,
      bx + blen * 0.78,
      by - thick * 0.12 + drift * 0.75,
      bx + blen,
      by + drift,
    );
    ctx.bezierCurveTo(
      bx + blen * 0.76,
      by + thick * 0.16 + drift * 0.78,
      bx + blen * 0.4,
      by + thick * 0.42 + drift * 0.35,
      bx,
      by + thick * 0.5,
    );
    ctx.closePath();
    ctx.fill();
  }

  // 3d. 10 道极细虚实擦丝，细腻补足干刷收笔细节
  for (let i = 0; i < 10; i += 1) {
    const t = i / 9;
    const sx = x + w * (0.8 + rng() * 0.11);
    const sy = y + h * (0.2 + t * 0.58) + (rng() - 0.5) * h * 0.04;
    const len = w * (0.09 + rng() * 0.21) * (1 - Math.abs(t - 0.5) * 0.5);
    const dy = (rng() - 0.48) * h * 0.07;
    const alpha = 0.22 + rng() * 0.28;

    const sGrad = ctx.createLinearGradient(sx, sy, sx + len, sy + dy);
    sGrad.addColorStop(0, hexToRgba(shade.hex, alpha));
    sGrad.addColorStop(0.5, hexToRgba(shade.hex, alpha * 0.45));
    sGrad.addColorStop(1, hexToRgba(shade.hex, 0));

    ctx.strokeStyle = sGrad;
    ctx.lineWidth = 0.9 + rng() * 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + len * 0.5, sy + dy * 0.45 + (rng() - 0.5) * 2, sx + len, sy + dy);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 4. 膏体贴肤厚涂微影 + Velvet 绵柔外晕边 / Matte 克制贴肤边
 */
function drawLipSmearBaseShape(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  j: SmearJitter,
): void {
  // 贴肤极柔微影（用双层渐进扩展轮廓替代高开销 shadowBlur，保留厚涂隆起立体感）
  const shadowHex = darkenHex(shade.hex, 0.6);
  ctx.save();
  ctx.translate(0.5, 2.2);
  buildLipSmearPath(ctx, box, j, 2.2, 1.9);
  ctx.fillStyle = hexToRgba(shadowHex, shade.finish === 'gloss' ? 0.08 : 0.05);
  ctx.fill();
  buildLipSmearPath(ctx, box, j, 0.5, 0.5);
  ctx.fillStyle = hexToRgba(shadowHex, shade.finish === 'gloss' ? 0.17 : 0.11);
  ctx.fill();
  ctx.restore();

  if (shade.finish === 'velvet') {
    // Velvet：四层渐进柔雾晕边，边缘松散融肤、绵糯不脏
    ctx.save();
    buildLipSmearPath(ctx, box, j, 5.4, 4.6);
    ctx.fillStyle = hexToRgba(shade.hex, 0.07);
    ctx.fill();
    buildLipSmearPath(ctx, box, j, 3.4, 2.9);
    ctx.fillStyle = hexToRgba(shade.hex, 0.16);
    ctx.fill();
    buildLipSmearPath(ctx, box, j, 1.8, 1.5);
    ctx.fillStyle = hexToRgba(shade.hex, 0.3);
    ctx.fill();
    buildLipSmearPath(ctx, box, j, 0.7, 0.6);
    ctx.fillStyle = hexToRgba(shade.hex, 0.48);
    ctx.fill();
    ctx.restore();
  } else if (shade.finish === 'matte') {
    // Matte：边缘略清晰但保持手抹粉雾贴肤感
    ctx.save();
    buildLipSmearPath(ctx, box, j, 0.85, 0.75);
    ctx.fillStyle = hexToRgba(shade.hex, 0.24);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * 5. 主膏体三层色阶 + 左前起笔堆积 + 立体横向膏脊（涂抹推开的立体起伏）+ 右端薄擦过渡
 * 调用前已处于 buildLipSmearPath + ctx.clip() 状态。
 */
function drawLipSmearBody(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  j: SmearJitter,
  rng: () => number,
): void {
  const { x, y, w, h } = box;

  // 5a. 主体多层立体色阶（上微亮 / 中高饱和主色 / 下厚涂压暗）
  const topLight = shade.finish === 'gloss' ? 0.12 : shade.finish === 'satin' ? 0.09 : 0.05;
  const botDark = shade.finish === 'gloss' ? 0.24 : shade.finish === 'satin' ? 0.16 : 0.12;

  const bodyGrad = ctx.createLinearGradient(x, y + h * 0.12, x + w * 0.1, y + h * 0.9);
  bodyGrad.addColorStop(0, lightenHex(shade.hex, topLight));
  bodyGrad.addColorStop(0.28, shade.hex);
  bodyGrad.addColorStop(0.7, darkenHex(shade.hex, botDark * 0.52));
  bodyGrad.addColorStop(1, darkenHex(shade.hex, botDark));
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(x - 8, y - 8, w + 16, h + 16);

  // 5b. 左前段起笔堆积丘（模拟斜切口红初次压下堆出的厚实膏层）
  const pressGrad = ctx.createRadialGradient(
    x + w * 0.14,
    y + h * 0.56,
    w * 0.015,
    x + w * 0.16,
    y + h * 0.56,
    w * 0.24,
  );
  pressGrad.addColorStop(0, hexToRgba(darkenHex(shade.hex, 0.16), 0.36));
  pressGrad.addColorStop(0.55, hexToRgba(shade.hex, 0.16));
  pressGrad.addColorStop(1, hexToRgba(shade.hex, 0));
  ctx.fillStyle = pressGrad;
  ctx.fillRect(x - 6, y - 6, w * 0.45, h + 12);

  // 5c. 雕塑感横向膏脊（关键：3 条宽幅明暗成对的推抹起伏，表现真实膏体被抹开时的厚薄波纹）
  ctx.save();
  const sculptConfigs = [
    { yFrac: 0.31, width: h * 0.12, lightAlpha: shade.finish === 'gloss' ? 0.15 : 0.08, darkAlpha: 0.09 },
    { yFrac: 0.53, width: h * 0.14, lightAlpha: shade.finish === 'gloss' ? 0.12 : 0.065, darkAlpha: 0.11 },
    { yFrac: 0.72, width: h * 0.1, lightAlpha: shade.finish === 'gloss' ? 0.08 : 0.045, darkAlpha: 0.13 },
  ];

  for (const sc of sculptConfigs) {
    const cy = y + h * sc.yFrac;
    const wave = (rng() - 0.5) * h * 0.045;

    // 膏脊暗槽（下方压暗）
    const troughGrad = ctx.createLinearGradient(x + w * 0.06, cy, x + w * 0.94, cy);
    troughGrad.addColorStop(0, hexToRgba(darkenHex(shade.hex, 0.32), 0));
    troughGrad.addColorStop(0.2, hexToRgba(darkenHex(shade.hex, 0.32), sc.darkAlpha));
    troughGrad.addColorStop(0.75, hexToRgba(darkenHex(shade.hex, 0.32), sc.darkAlpha * 0.8));
    troughGrad.addColorStop(1, hexToRgba(darkenHex(shade.hex, 0.32), 0));
    ctx.strokeStyle = troughGrad;
    ctx.lineWidth = sc.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.07, cy + sc.width * 0.32);
    ctx.bezierCurveTo(
      x + w * 0.34,
      cy + sc.width * 0.32 + wave + j.topDip * h,
      x + w * 0.65,
      cy + sc.width * 0.32 - wave * 0.8,
      x + w * 0.93,
      cy + sc.width * 0.22,
    );
    ctx.stroke();

    // 膏脊受光面（上方微亮）
    const crestGrad = ctx.createLinearGradient(x + w * 0.08, cy, x + w * 0.9, cy);
    crestGrad.addColorStop(0, hexToRgba(lightenHex(shade.hex, 0.26), 0));
    crestGrad.addColorStop(0.24, hexToRgba(lightenHex(shade.hex, 0.26), sc.lightAlpha));
    crestGrad.addColorStop(0.72, hexToRgba(lightenHex(shade.hex, 0.26), sc.lightAlpha * 0.85));
    crestGrad.addColorStop(1, hexToRgba(lightenHex(shade.hex, 0.26), 0));
    ctx.strokeStyle = crestGrad;
    ctx.lineWidth = sc.width * 0.62;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.09, cy - sc.width * 0.14);
    ctx.bezierCurveTo(
      x + w * 0.34,
      cy - sc.width * 0.14 + wave + j.topDip * h,
      x + w * 0.65,
      cy - sc.width * 0.14 - wave * 0.8,
      x + w * 0.89,
      cy - sc.width * 0.1,
    );
    ctx.stroke();
  }

  // 5d. 细密手抹刷痕丝（6 条顺走势微细膏纹）
  for (let r = 0; r < 6; r += 1) {
    const rt = (r + 0.5) / 6;
    const ry = y + h * (0.2 + rt * 0.62) + (rng() - 0.5) * 2;
    const isLight = r % 2 === 0;
    const alpha = shade.finish === 'gloss' ? 0.07 : 0.055;
    const col = isLight ? lightenHex(shade.hex, 0.22) : darkenHex(shade.hex, 0.26);
    const rGrad = ctx.createLinearGradient(x + w * 0.1, ry, x + w * 0.94, ry);
    rGrad.addColorStop(0, hexToRgba(col, 0));
    rGrad.addColorStop(0.25, hexToRgba(col, alpha));
    rGrad.addColorStop(0.78, hexToRgba(col, alpha * 0.8));
    rGrad.addColorStop(1, hexToRgba(col, 0));

    ctx.strokeStyle = rGrad;
    ctx.lineWidth = 1.1 + rng() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w * (0.09 + rng() * 0.06), ry);
    ctx.bezierCurveTo(
      x + w * 0.38,
      ry + (rng() - 0.5) * 3.5,
      x + w * 0.68,
      ry + (rng() - 0.5) * 3.5,
      x + w * (0.91 + rng() * 0.06),
      ry + (rng() - 0.5) * 2.5,
    );
    ctx.stroke();
  }
  ctx.restore();

  // 5e. 右端 24% 自然薄擦透肤过渡（与拖尾薄擦面衔接，无生硬截断边界）
  const thinGrad = ctx.createLinearGradient(x + w * 0.72, 0, x + w * 0.99, 0);
  thinGrad.addColorStop(0, 'rgba(242, 220, 203, 0)');
  thinGrad.addColorStop(0.58, 'rgba(242, 220, 203, 0.15)');
  thinGrad.addColorStop(1, 'rgba(242, 220, 203, 0.36)');
  ctx.fillStyle = thinGrad;
  ctx.fillRect(x + w * 0.7, y - 4, w * 0.34, h + 8);
}

/**
 * 6. 边缘积料厚度（下缘厚涂暗脊 + 左侧压笔唇膏堆料暗弧）
 * 调用前已处于 buildLipSmearPath + ctx.clip() 状态。
 */
function drawLipSmearEdgeDepth(ctx: CanvasRenderingContext2D, shade: LipstickShade, box: SmearBox): void {
  const { x, y, w, h } = box;
  const darkColor = darkenHex(shade.hex, 0.42);

  // 6a. 下缘重积料暗带
  const lowerAlpha = shade.finish === 'gloss' ? 0.36 : shade.finish === 'satin' ? 0.24 : 0.16;
  const edgeShadow = ctx.createLinearGradient(0, y + h * 0.6, 0, y + h * 0.92);
  edgeShadow.addColorStop(0, hexToRgba(darkColor, 0));
  edgeShadow.addColorStop(0.55, hexToRgba(darkColor, lowerAlpha * 0.48));
  edgeShadow.addColorStop(1, hexToRgba(darkColor, lowerAlpha));
  ctx.fillStyle = edgeShadow;
  ctx.fillRect(x - 4, y + h * 0.56, w + 8, h * 0.42);

  // 6b. 左侧起笔斜缘积料立体暗边（强化“压下起笔”的厚感）
  const leftPoolGrad = ctx.createLinearGradient(x + w * 0.01, y + h * 0.45, x + w * 0.16, y + h * 0.48);
  leftPoolGrad.addColorStop(0, hexToRgba(darkColor, lowerAlpha * 0.9));
  leftPoolGrad.addColorStop(0.45, hexToRgba(darkColor, lowerAlpha * 0.3));
  leftPoolGrad.addColorStop(1, hexToRgba(darkColor, 0));
  ctx.fillStyle = leftPoolGrad;
  ctx.fillRect(x - 4, y - 4, w * 0.2, h + 8);

  // 6c. Gloss / Satin 局部深色琉璃叠色阴影（增强“贵、厚、润”）
  if (shade.finish === 'gloss' || shade.finish === 'satin') {
    const richPool = ctx.createRadialGradient(
      x + w * 0.36,
      y + h * 0.72,
      w * 0.02,
      x + w * 0.36,
      y + h * 0.72,
      w * 0.28,
    );
    richPool.addColorStop(0, hexToRgba(darkColor, shade.finish === 'gloss' ? 0.22 : 0.11));
    richPool.addColorStop(1, hexToRgba(darkColor, 0));
    ctx.fillStyle = richPool;
    ctx.fillRect(x + w * 0.06, y + h * 0.42, w * 0.64, h * 0.52);
  }
}

/**
 * 7. 四种质地专属肌理（使用同色系微粒替代刺眼白点，保持高定干净质感）
 * 调用前已处于 buildLipSmearPath + ctx.clip() 状态。
 */
function drawLipSmearTexture(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  rng: () => number,
): void {
  const { x, y, w, h } = box;

  if (shade.finish === 'gloss') {
    // 镜面水光：中上部油膜透亮叠色（无干粉颗粒，强化油润厚涂感）
    const oilFilm = ctx.createLinearGradient(x + w * 0.08, y + h * 0.12, x + w * 0.56, y + h * 0.76);
    oilFilm.addColorStop(0, hexToRgba(lightenHex(shade.hex, 0.3), 0.2));
    oilFilm.addColorStop(0.4, 'rgba(255, 250, 246, 0.05)');
    oilFilm.addColorStop(0.75, hexToRgba(darkenHex(shade.hex, 0.26), 0.14));
    oilFilm.addColorStop(1, hexToRgba(lightenHex(shade.hex, 0.16), 0.08));
    ctx.fillStyle = oilFilm;
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  } else if (shade.finish === 'velvet') {
    // 柔雾唇泥：绵糯柔焦云感 + 同色系极细绒雾微粒（不显白尘，不脏）
    const plushBloom = ctx.createRadialGradient(
      x + w * 0.42,
      y + h * 0.48,
      w * 0.04,
      x + w * 0.42,
      y + h * 0.48,
      w * 0.48,
    );
    plushBloom.addColorStop(0, hexToRgba(lightenHex(shade.hex, 0.15), 0.18));
    plushBloom.addColorStop(0.65, hexToRgba(shade.hex, 0.04));
    plushBloom.addColorStop(1, hexToRgba(darkenHex(shade.hex, 0.14), 0.1));
    ctx.fillStyle = plushBloom;
    ctx.fillRect(x, y, w, h);

    // 极细同色系柔雾微粒（比纯白柔和自然得多，呈现高级唇泥绵糯触感）
    ctx.fillStyle = hexToRgba(lightenHex(shade.hex, 0.3), 0.14);
    for (let p = 0; p < 240; p += 1) {
      const px = x + rng() * w;
      const py = y + rng() * h;
      const sz = 0.65 + rng() * 0.55;
      ctx.fillRect(px, py, sz, sz);
    }

    ctx.fillStyle = hexToRgba(darkenHex(shade.hex, 0.28), 0.1);
    for (let p = 0; p < 180; p += 1) {
      const px = x + rng() * w;
      const py = y + rng() * h;
      const sz = 0.7 + rng() * 0.55;
      ctx.fillRect(px, py, sz, sz);
    }
  } else if (shade.finish === 'matte') {
    // 极致哑光：克制细腻干爽粉雾微粒（极低反射、色彩均匀扎实）
    ctx.fillStyle = hexToRgba(lightenHex(shade.hex, 0.22), 0.09);
    for (let p = 0; p < 140; p += 1) {
      ctx.fillRect(x + rng() * w, y + rng() * h, 0.85, 0.85);
    }
    ctx.fillStyle = hexToRgba(darkenHex(shade.hex, 0.24), 0.08);
    for (let p = 0; p < 100; p += 1) {
      ctx.fillRect(x + rng() * w, y + rng() * h, 0.9, 0.9);
    }
  } else if (shade.finish === 'satin') {
    // 缎光：细腻丝绸包覆感（比 Matte 更润，比 Gloss 更克制）
    const satinWrap = ctx.createLinearGradient(0, y + h * 0.14, 0, y + h * 0.86);
    satinWrap.addColorStop(0, 'rgba(255, 248, 242, 0.03)');
    satinWrap.addColorStop(0.32, 'rgba(255, 248, 242, 0.2)');
    satinWrap.addColorStop(0.56, 'rgba(255, 246, 240, 0.07)');
    satinWrap.addColorStop(1, 'rgba(20, 4, 8, 0.1)');
    ctx.fillStyle = satinWrap;
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  }
}

/**
 * 8a. 静态液态/丝缎高光层（零 shadowBlur：以柔和双层羽化笔触替代高开销高斯模糊）
 * 调用前已处于 buildLipSmearPath + ctx.clip() 状态。
 */
function drawLipSmearStaticHighlight(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  j: SmearJitter,
): void {
  const { x, y, w, h } = box;

  if (shade.finish === 'gloss') {
    // 主液态高光带（不均匀宽窄、顺膏体上缘起伏、暖白双层羽化）
    ctx.save();
    const mainGrad = ctx.createLinearGradient(x + w * 0.1, y + h * 0.2, x + w * 0.86, y + h * 0.34);
    mainGrad.addColorStop(0, 'rgba(255, 250, 247, 0.02)');
    mainGrad.addColorStop(0.16, 'rgba(255, 252, 250, 0.5)');
    mainGrad.addColorStop(0.42, 'rgba(255, 249, 246, 0.26)');
    mainGrad.addColorStop(0.66, 'rgba(255, 252, 250, 0.44)');
    mainGrad.addColorStop(0.86, 'rgba(255, 249, 246, 0.14)');
    mainGrad.addColorStop(1, 'rgba(255, 249, 246, 0)');

    ctx.beginPath();
    ctx.moveTo(x + w * 0.12, y + h * (0.3 + j.topDip));
    ctx.bezierCurveTo(
      x + w * 0.24,
      y + h * (0.195 + j.topSwell),
      x + w * 0.44,
      y + h * (0.26 + j.topDip),
      x + w * 0.63,
      y + h * (0.225 - j.topSwell * 0.5),
    );
    ctx.bezierCurveTo(
      x + w * 0.74,
      y + h * 0.215,
      x + w * 0.81,
      y + h * 0.26,
      x + w * 0.86,
      y + h * 0.325,
    );
    ctx.bezierCurveTo(
      x + w * 0.78,
      y + h * 0.315,
      x + w * 0.69,
      y + h * 0.305,
      x + w * 0.6,
      y + h * (0.335 - j.topSwell * 0.4),
    );
    ctx.bezierCurveTo(
      x + w * 0.43,
      y + h * (0.325 + j.topDip),
      x + w * 0.26,
      y + h * (0.32 + j.topSwell),
      x + w * 0.12,
      y + h * (0.3 + j.topDip),
    );
    ctx.closePath();

    // 柔和外羽化描边替代 shadowBlur
    ctx.strokeStyle = 'rgba(255, 248, 244, 0.16)';
    ctx.lineWidth = Math.max(3, h * 0.065);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = mainGrad;
    ctx.fill();
    ctx.restore();

    // 1~2 处极克制油润高光亮锋（底层柔晕 + 上层锐锋替代 shadowBlur）
    ctx.save();
    ctx.lineCap = 'round';
    const w1 = Math.max(1.5, h * 0.028);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.175, y + h * (0.265 + j.topSwell));
    ctx.quadraticCurveTo(x + w * 0.25, y + h * (0.222 + j.topSwell), x + w * 0.33, y + h * (0.25 + j.topDip));
    ctx.strokeStyle = 'rgba(255, 252, 250, 0.22)';
    ctx.lineWidth = w1 * 2.1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 254, 252, 0.66)';
    ctx.lineWidth = w1;
    ctx.stroke();

    const w2 = Math.max(1.2, h * 0.02);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.58, y + h * 0.265);
    ctx.quadraticCurveTo(x + w * 0.655, y + h * 0.242, x + w * 0.73, y + h * 0.268);
    ctx.strokeStyle = 'rgba(255, 252, 250, 0.16)';
    ctx.lineWidth = w2 * 2.1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 253, 251, 0.44)';
    ctx.lineWidth = w2;
    ctx.stroke();
    ctx.restore();

    // 中下段膏脊弱反射带（双层柔光笔触替代 shadowBlur）
    ctx.save();
    const subGrad = ctx.createLinearGradient(x + w * 0.14, y + h * 0.56, x + w * 0.78, y + h * 0.64);
    subGrad.addColorStop(0, 'rgba(255, 246, 242, 0)');
    subGrad.addColorStop(0.28, 'rgba(255, 246, 242, 0.2)');
    subGrad.addColorStop(0.66, 'rgba(255, 246, 242, 0.14)');
    subGrad.addColorStop(1, 'rgba(255, 246, 242, 0)');

    const subW = Math.max(2.4, h * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.15, y + h * 0.61);
    ctx.bezierCurveTo(x + w * 0.35, y + h * 0.675, x + w * 0.56, y + h * 0.625, x + w * 0.75, y + h * 0.605);
    ctx.strokeStyle = 'rgba(255, 244, 240, 0.08)';
    ctx.lineWidth = subW * 1.85;
    ctx.stroke();
    ctx.strokeStyle = subGrad;
    ctx.lineWidth = subW;
    ctx.stroke();
    ctx.restore();
  } else if (shade.finish === 'satin') {
    // 丝缎光泽：宽而柔滑的暖白丝缎光泽带，双层柔化替代 shadowBlur
    ctx.save();
    const silkGrad = ctx.createLinearGradient(x + w * 0.08, y + h * 0.2, x + w * 0.88, y + h * 0.5);
    silkGrad.addColorStop(0, 'rgba(255, 249, 244, 0)');
    silkGrad.addColorStop(0.24, 'rgba(255, 249, 244, 0.24)');
    silkGrad.addColorStop(0.56, 'rgba(255, 249, 244, 0.19)');
    silkGrad.addColorStop(0.84, 'rgba(255, 249, 244, 0.06)');
    silkGrad.addColorStop(1, 'rgba(255, 249, 244, 0)');

    const silkW = Math.max(9, h * 0.19);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.13, y + h * 0.37);
    ctx.bezierCurveTo(x + w * 0.34, y + h * 0.3, x + w * 0.58, y + h * 0.34, x + w * 0.82, y + h * 0.39);
    ctx.strokeStyle = 'rgba(255, 248, 242, 0.08)';
    ctx.lineWidth = silkW * 1.45;
    ctx.stroke();
    ctx.strokeStyle = silkGrad;
    ctx.lineWidth = silkW;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * 8b. 动态镜面扫光层（每帧仅叠画光带，不重绘静态试色底图）
 * 调用前已处于 buildLipSmearPath + ctx.clip() 状态。
 */
function drawLipSmearSweep(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  box: SmearBox,
  highlightProgress: number,
): void {
  if (shade.finish !== 'gloss' && shade.finish !== 'satin') return;
  const p = clamp01(highlightProgress);
  const edgeFade = Math.sin(p * Math.PI);
  if (edgeFade <= 0.005) return;

  const { x, y, w, h } = box;
  const isGloss = shade.finish === 'gloss';
  const bandW = w * (isGloss ? 0.22 : 0.36);
  const slant = h * (isGloss ? 0.44 : 0.32);
  const centerX = x - bandW * 0.65 + p * (w + bandW * 1.3);

  ctx.save();
  const sweepGrad = ctx.createLinearGradient(
    centerX - bandW * 0.5,
    y,
    centerX + bandW * 0.5 + slant,
    y + h,
  );

  if (isGloss) {
    const peak = 0.34 * edgeFade;
    const mid = 0.15 * edgeFade;
    sweepGrad.addColorStop(0, 'rgba(255, 252, 250, 0)');
    sweepGrad.addColorStop(0.3, `rgba(255, 251, 248, ${mid.toFixed(3)})`);
    sweepGrad.addColorStop(0.5, `rgba(255, 253, 252, ${peak.toFixed(3)})`);
    sweepGrad.addColorStop(0.7, `rgba(255, 251, 248, ${mid.toFixed(3)})`);
    sweepGrad.addColorStop(1, 'rgba(255, 252, 250, 0)');
  } else {
    const peak = 0.16 * edgeFade;
    const soft = 0.075 * edgeFade;
    sweepGrad.addColorStop(0, 'rgba(255, 248, 242, 0)');
    sweepGrad.addColorStop(0.32, `rgba(255, 248, 242, ${soft.toFixed(3)})`);
    sweepGrad.addColorStop(0.5, `rgba(255, 250, 245, ${peak.toFixed(3)})`);
    sweepGrad.addColorStop(0.68, `rgba(255, 248, 242, ${soft.toFixed(3)})`);
    sweepGrad.addColorStop(1, 'rgba(255, 248, 242, 0)');
  }

  ctx.fillStyle = sweepGrad;
  ctx.fillRect(x - 6, y - 6, w + 12, h + 12);

  if (isGloss) {
    const coreW = w * 0.052;
    const coreGrad = ctx.createLinearGradient(
      centerX - coreW,
      y,
      centerX + coreW + slant * 0.92,
      y + h,
    );
    const corePeak = 0.24 * edgeFade;
    coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    coreGrad.addColorStop(0.5, `rgba(255, 253, 251, ${corePeak.toFixed(3)})`);
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
  }
  ctx.restore();
}

/**
 * 9. 克制的左侧高定斜面唇刷剪影（小巧克制、与膏体拉开呼吸距，不喧宾夺主）
 */
function drawBrushApplicator(ctx: CanvasRenderingContext2D, shade: LipstickShade, W: number, H: number): void {
  ctx.save();
  const brushScale = Math.min(0.78, (W / 320) * 0.78);
  ctx.translate(Math.round(W * 0.11), Math.round(H * 0.58));
  ctx.scale(brushScale, brushScale);
  ctx.rotate(-0.32);

  // 纤细黑金杆身
  ctx.fillStyle = '#25211F';
  ctx.fillRect(-54, -2.8, 35, 5.6);
  // 香槟金金属箍
  const ferruleGrad = ctx.createLinearGradient(0, -3.2, 0, 3.2);
  ferruleGrad.addColorStop(0, '#E4C586');
  ferruleGrad.addColorStop(0.5, '#C49A52');
  ferruleGrad.addColorStop(1, '#8D6A32');
  ctx.fillStyle = ferruleGrad;
  ctx.fillRect(-20, -3.1, 7, 6.2);
  // 金属颈
  ctx.fillStyle = '#E6DDD3';
  ctx.fillRect(-13, -1.2, 13, 2.4);

  // 斜切植绒唇刷头
  ctx.beginPath();
  ctx.moveTo(0, -3.4);
  ctx.bezierCurveTo(6.5, -5, 15, -3.6, 18.5, -0.4);
  ctx.bezierCurveTo(16.8, 4.1, 7.5, 4.9, 0, 3.2);
  ctx.closePath();
  const tipGrad = ctx.createLinearGradient(0, -3.8, 17, 3.8);
  tipGrad.addColorStop(0, darkenHex(shade.hex, 0.14));
  tipGrad.addColorStop(0.55, shade.hex);
  tipGrad.addColorStop(1, lightenHex(shade.hex, 0.1));
  ctx.fillStyle = tipGrad;
  ctx.fill();

  if (shade.finish === 'gloss' || shade.finish === 'satin') {
    ctx.strokeStyle = 'rgba(255, 252, 250, 0.32)';
    ctx.lineWidth = 0.95;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, -1.7);
    ctx.quadraticCurveTo(10.5, -2.6, 14.5, -0.8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStaticLipstickSwatch(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  W: number,
  H: number,
  smearBox: SmearBox,
  jitter: SmearJitter,
  rng: () => number,
): void {
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) {
    (ctx as CanvasRenderingContext2D & { imageSmoothingQuality: string }).imageSmoothingQuality = 'high';
  }
  ctx.clearRect(0, 0, W, H);

  // 1. 柔暖肤色试色底衬
  drawBackground(ctx, W, H);

  // 2. 右端半透明薄擦面与多层次渐隐拖尾
  drawLipSmearTail(ctx, shade, smearBox, rng);

  // 3. 贴肤厚涂微影与 Velvet 柔雾晕边
  drawLipSmearBaseShape(ctx, shade, smearBox, jitter);

  // 4. 在有机手抹路径 clip 内部绘制：主膏体与膏脊 → 边缘积料厚度 → 质地肌理 → 静态顺形高光
  ctx.save();
  buildLipSmearPath(ctx, smearBox, jitter);
  ctx.clip();

  drawLipSmearBody(ctx, shade, smearBox, jitter, rng);
  drawLipSmearEdgeDepth(ctx, shade, smearBox);
  drawLipSmearTexture(ctx, shade, smearBox, rng);
  drawLipSmearStaticHighlight(ctx, shade, smearBox, jitter);

  ctx.restore();

  // 5. 左侧克制的高定斜面唇刷剪影
  drawBrushApplicator(ctx, shade, W, H);
}

/**
 * 绘制 4 种高定质地「口红横向涂抹试色」（320×140 逻辑画布，离屏缓存静态底图 + 按帧仅叠画动态扫光）
 */
export function drawLipstickSwatch(
  ctx: CanvasRenderingContext2D,
  shade: LipstickShade,
  seedVal = 101,
  W = 320,
  H = 140,
  options?: SwatchRenderOptions,
): void {
  if (W <= 0 || H <= 0) return;

  const seed = (seedVal || 101) >>> 0;
  const dpr = Math.min(2, Math.max(1, options?.dpr ?? getCachedPixelRatio()));
  const cacheKey = `${shade.id}|${shade.hex}|${shade.finish}|${seed}|${W}x${H}@${dpr}`;

  let entry = staticSwatchCache.get(cacheKey);
  let blitted = false;

  if (!entry && offscreenSupported !== false) {
    const physW = Math.max(1, Math.round(W * dpr));
    const physH = Math.max(1, Math.round(H * dpr));
    const offscreen = tryCreateOffscreenCanvas(physW, physH);
    if (offscreen) {
      const rng = createMulberry32(seed);
      const jitter = createSmearJitter(rng);
      const smearBox: SmearBox = {
        x: Math.round(W * 0.21),
        y: Math.round(H * 0.215),
        w: Math.round(W * 0.65),
        h: Math.round(H * 0.56),
      };
      if (typeof offscreen.ctx.setTransform === 'function') {
        offscreen.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else if (typeof offscreen.ctx.scale === 'function') {
        offscreen.ctx.scale(dpr, dpr);
      }
      drawStaticLipstickSwatch(offscreen.ctx, shade, W, H, smearBox, jitter, rng);
      entry = { canvas: offscreen.canvas, smearBox, jitter };
      setStaticCacheEntry(cacheKey, entry);
    }
  }

  let smearBox: SmearBox;
  let jitter: SmearJitter;

  if (entry) {
    smearBox = entry.smearBox;
    jitter = entry.jitter;
    try {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(entry.canvas as any, 0, 0, W, H);
      blitted = true;
    } catch {
      // 小程序若不支持将 OffscreenCanvas 绘制到 Canvas V2，立即降级回普通直接绘制
      offscreenSupported = false;
      staticSwatchCache.clear();
    }
  } else {
    const rng = createMulberry32(seed);
    jitter = createSmearJitter(rng);
    smearBox = {
      x: Math.round(W * 0.21),
      y: Math.round(H * 0.215),
      w: Math.round(W * 0.65),
      h: Math.round(H * 0.56),
    };
    drawStaticLipstickSwatch(ctx, shade, W, H, smearBox, jitter, rng);
    blitted = true;
  }

  if (!blitted) {
    const rng = createMulberry32(seed);
    jitter = createSmearJitter(rng);
    drawStaticLipstickSwatch(ctx, shade, W, H, smearBox, jitter, rng);
  }

  if (options?.highlightProgress !== undefined && (shade.finish === 'gloss' || shade.finish === 'satin')) {
    ctx.save();
    buildLipSmearPath(ctx, smearBox, jitter);
    ctx.clip();
    drawLipSmearSweep(ctx, shade, smearBox, options.highlightProgress);
    ctx.restore();
  }
}
