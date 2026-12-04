// AUTO-SYNCED FROM shared/color-challenge-core/color-math.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 《30秒口红色感挑战》确定性色差引擎、题型调度与时间/计分公式
 * 对应原版：color-math.js（100% 数值一致性重写，补充惰性矩阵缓存与强类型）
 */
import { LIPSTICK_SHADES } from './shades.config';
import type {
  GameQuestion,
  LabColor,
  LipstickOption,
  PkCodeDecoded,
  QuestionA,
  QuestionB,
  RgbColor,
  ShadeFamilyKey,
} from './types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const POW25_7 = 6103515625; // 25^7

// 原版规则：时间预算常量（单局严格锁在 30s ~ 58s）
export const TIME_INIT = 30.0;
export const TIME_MAX = 35.0;
export const GAIN_BUDGET_MAX = 28.0;

// =========================================================
// 1. 确定性 PRNG（Mulberry32）与北京时间每日同题 Seed
// =========================================================
export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function nextFloat(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fnv1a32(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getBeijingDateKey(nowMs?: number): string {
  const ts = typeof nowMs === 'number' ? nowMs : Date.now();
  const bj = new Date(ts + 8 * 3600 * 1000);
  const y = bj.getUTCFullYear();
  const m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bj.getUTCDate()).padStart(2, '0');
  return String(y) + m + d;
}

export function formatDateBadge(dateKey: string): string {
  if (!dateKey || dateKey.length !== 8) return '每日更新';
  return `${dateKey.slice(4, 6)}.${dateKey.slice(6, 8)}`;
}

export function getDailySeed(dateKey?: string): number {
  const key = dateKey || getBeijingDateKey();
  const raw = fnv1a32('CC_DAILY_' + key) & 262143;
  return raw === 0 ? 131071 : raw;
}

export function randomSeed18(): number {
  const raw = Math.floor(Math.random() * 262142) + 1;
  return raw & 262143;
}

// =========================================================
// 2. 30-bit 6 位 Crockford Base32 挑战码编解码
// =========================================================
const BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function computeChecksum2(seed18: number, score10: number): number {
  return (seed18 ^ (seed18 >>> 6) ^ (seed18 >>> 12) ^ score10 ^ (score10 >>> 4) ^ 2) & 3;
}

export function encodePkCode(seed: number, score: number): string {
  let seed18 = (seed >>> 0) & 262143;
  if (seed18 === 0) seed18 = 1;
  const score10 = Math.max(0, Math.min(1023, Math.round((Number(score) || 0) / 50)));
  const chk2 = computeChecksum2(seed18, score10);
  let packed = ((seed18 << 12) | (score10 << 2) | chk2) >>> 0;
  const chars = new Array<string>(6);
  for (let i = 5; i >= 0; i -= 1) {
    chars[i] = BASE32_ALPHABET.charAt(packed & 31);
    packed = packed >>> 5;
  }
  return chars.join('');
}

export function decodePkCode(rawCode: string): PkCodeDecoded | null {
  if (typeof rawCode !== 'string') return null;
  const cleaned = rawCode.trim().toUpperCase().replace(/[\s-]/g, '');
  if (cleaned.length !== 6) return null;
  let normalized = '';
  for (let i = 0; i < 6; i += 1) {
    let ch = cleaned.charAt(i);
    if (ch === 'O') ch = '0';
    else if (ch === 'I' || ch === 'L') ch = '1';
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) return null;
    normalized += ch;
  }
  let packed = 0;
  for (let j = 0; j < 6; j += 1) {
    packed = packed * 32 + BASE32_ALPHABET.indexOf(normalized.charAt(j));
  }
  const chk2 = packed & 3;
  const score10 = (packed >>> 2) & 1023;
  const seed18 = (packed >>> 12) & 262143;
  if (seed18 === 0) return null;
  if (computeChecksum2(seed18, score10) !== chk2) return null;
  return {
    code: normalized,
    seed: seed18,
    challengerScore: score10 * 50,
  };
}

// =========================================================
// 3. sRGB <-> CIE XYZ <-> CIELAB <-> CIEDE2000 颜色空间引擎
// =========================================================
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = String(hex).replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const rr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
  const gg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
  const bb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
  return ('#' + rr + gg + bb).toUpperCase();
}

function srgbToLinear(c: number): number {
  const n = c / 255;
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
}

function linearToSrgb(u: number): number {
  const clipped = clamp(u, 0, 1);
  const v = clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * Math.pow(clipped, 1 / 2.4) - 0.055;
  return clamp(Math.round(v * 255), 0, 255);
}

export function rgbToLab(rgb: RgbColor): LabColor {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / 1.0;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;

  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const fx = x > eps ? Math.cbrt(x) : (kappa * x + 16) / 116;
  const fy = y > eps ? Math.cbrt(y) : (kappa * y + 16) / 116;
  const fz = z > eps ? Math.cbrt(z) : (kappa * z + 16) / 116;

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function labToRgb(lab: LabColor): RgbColor {
  const fy = (lab.L + 16) / 116;
  const fx = lab.a / 500 + fy;
  const fz = fy - lab.b / 200;

  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const fx3 = fx * fx * fx;
  const fz3 = fz * fz * fz;

  const xr = fx3 > eps ? fx3 : (116 * fx - 16) / kappa;
  const yr = lab.L > kappa * eps ? Math.pow((lab.L + 16) / 116, 3) : lab.L / kappa;
  const zr = fz3 > eps ? fz3 : (116 * fz - 16) / kappa;

  const x = xr * 0.95047;
  const y = yr * 1.0;
  const z = zr * 1.08883;

  const rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const gl = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

  const inGamut = rl >= -0.002 && rl <= 1.002 && gl >= -0.002 && gl <= 1.002 && bl >= -0.002 && bl <= 1.002;
  return {
    r: linearToSrgb(rl),
    g: linearToSrgb(gl),
    b: linearToSrgb(bl),
    inGamut,
  };
}

export function hexToLab(hex: string): LabColor {
  return rgbToLab(hexToRgb(hex));
}

export function deltaE2000(lab1: LabColor, lab2: LabColor): number {
  const C1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
  const C2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + POW25_7)));

  const a1p = (1 + G) * lab1.a;
  const a2p = (1 + G) * lab2.a;
  const C1p = Math.sqrt(a1p * a1p + lab1.b * lab1.b);
  const C2p = Math.sqrt(a2p * a2p + lab2.b * lab2.b);

  const h1p = lab1.b === 0 && a1p === 0 ? 0 : (Math.atan2(lab1.b, a1p) * RAD2DEG + 360) % 360;
  const h2p = lab2.b === 0 && a2p === 0 ? 0 : (Math.atan2(lab2.b, a2p) * RAD2DEG + 360) % 360;

  const dLp = lab2.L - lab1.L;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * DEG2RAD);

  const Lbarp = (lab1.L + lab2.L) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) {
      hbarp = (h1p + h2p) / 2;
    } else if (h1p + h2p < 360) {
      hbarp = (h1p + h2p + 360) / 2;
    } else {
      hbarp = (h1p + h2p - 360) / 2;
    }
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * DEG2RAD) +
    0.24 * Math.cos(2 * hbarp * DEG2RAD) +
    0.32 * Math.cos((3 * hbarp + 6) * DEG2RAD) -
    0.2 * Math.cos((4 * hbarp - 63) * DEG2RAD);

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + POW25_7));
  const lm50sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * lm50sq) / Math.sqrt(20 + lm50sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * DEG2RAD) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;
  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
}

// 原版规则：真实口红色域硬守卫，杜绝非口红色（蓝/绿/青/紫）
function isRealisticLipstickLab(lab: LabColor, rgb: RgbColor): boolean {
  if (!rgb || !rgb.inGamut) return false;
  if (rgb.r < rgb.g + 16 || rgb.r < rgb.b + 12) return false;
  return lab.L >= 24 && lab.L <= 78 && lab.a >= 14 && lab.a <= 72 && lab.b >= -8 && lab.b <= 48;
}

// 性能规则（R-11）：惰性预计算 60 色库 Lab 坐标与 60×60 色差矩阵，不阻塞首屏 FMP
let cachedShadeLabs: LabColor[] | null = null;
let cachedDeMatrix: number[][] | null = null;

function ensureShadeTables(): { labs: LabColor[]; matrix: number[][] } {
  if (cachedShadeLabs && cachedDeMatrix) {
    return { labs: cachedShadeLabs, matrix: cachedDeMatrix };
  }
  const labs: LabColor[] = LIPSTICK_SHADES.map((s) => hexToLab(s.hex));
  const matrix: number[][] = [];
  for (let ri = 0; ri < labs.length; ri += 1) {
    const row: number[] = [];
    for (let ci = 0; ci < labs.length; ci += 1) {
      row.push(ri === ci ? 0 : deltaE2000(labs[ri], labs[ci]));
    }
    matrix.push(row);
  }
  cachedShadeLabs = labs;
  cachedDeMatrix = matrix;
  return { labs, matrix };
}

interface LabDirection {
  dL: number;
  da: number;
  db: number;
}

function synthesizeLipstickColorAtDeltaE(
  baseLab: LabColor,
  baseHex: string,
  dir: LabDirection,
  targetDe: number,
): { hex: string; realDe: number; err: number } | null {
  const attempts: LabDirection[] = [
    dir,
    { dL: -dir.dL, da: -dir.da, db: -dir.db },
    { dL: 0.9, da: 0.3, db: 0.3 },
    { dL: -0.9, da: -0.3, db: -0.3 },
  ];
  let best: { hex: string; realDe: number; err: number } | null = null;

  for (let k = 0; k < attempts.length; k += 1) {
    const u = attempts[k];
    let lo = 0.5;
    let hi = targetDe * 2.5;
    for (let iter = 0; iter < 8; iter += 1) {
      const mid = (lo + hi) / 2;
      const candLab: LabColor = {
        L: clamp(baseLab.L + u.dL * mid, 24, 78),
        a: clamp(baseLab.a + u.da * mid, 14, 72),
        b: clamp(baseLab.b + u.db * mid, -8, 48),
      };
      const rgb = labToRgb(candLab);
      const realLab = rgbToLab(rgb);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      const realDe = deltaE2000(baseLab, realLab);
      const err = Math.abs(realDe - targetDe);
      if (hex !== baseHex && isRealisticLipstickLab(realLab, rgb) && (!best || err < best.err)) {
        best = { hex, realDe, err };
      }
      if (realDe < targetDe) lo = mid;
      else hi = mid;
    }
    if (best && best.err <= 0.45) return best;
  }
  return best;
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// =========================================================
// 4. 纯口红双题型确定性生成器（支持全色系 & 6 大色系专场）
// =========================================================
export interface QuestionScheduler {
  nextQuestion: (qNum: number) => GameQuestion;
}

export function createQuestionScheduler(seed: number, familyKey?: ShadeFamilyKey): QuestionScheduler {
  const { labs: shadeLabs, matrix: shadeDeMatrix } = ensureShadeTables();
  const rng = createMulberry32(seed);
  let bag: Array<'A' | 'B'> = [];
  const recentTypes: Array<'A' | 'B'> = [];
  let lastShadeIdxA = -1;
  let lastShadeIdxB = -1;

  const poolIndices: number[] = [];
  for (let pi = 0; pi < LIPSTICK_SHADES.length; pi += 1) {
    if (!familyKey || familyKey === 'all' || LIPSTICK_SHADES[pi].family === familyKey) {
      poolIndices.push(pi);
    }
  }
  if (poolIndices.length === 0) {
    for (let pj = 0; pj < LIPSTICK_SHADES.length; pj += 1) poolIndices.push(pj);
  }

  function pickPoolIndex(prevIdx: number): number {
    if (poolIndices.length === 1) return poolIndices[0];
    const pos = Math.floor(rng() * poolIndices.length);
    let picked = poolIndices[pos];
    if (picked === prevIdx) {
      picked = poolIndices[(pos + 1 + Math.floor(rng() * (poolIndices.length - 1))) % poolIndices.length];
    }
    return picked;
  }

  function nextType(qNum: number): 'A' | 'B' {
    // 原版规则：前 5 题固定节奏 A -> B -> A -> B -> A
    if (qNum === 1) return 'A';
    if (qNum === 2) return 'B';
    if (qNum === 3) return 'A';
    if (qNum === 4) return 'B';
    if (qNum === 5) return 'A';

    if (bag.length === 0) {
      bag = shuffleInPlace(['A', 'A', 'B', 'B'], rng);
    }
    if (recentTypes.length >= 2 && recentTypes[0] === recentTypes[1] && bag[0] === recentTypes[0]) {
      for (let i = 1; i < bag.length; i += 1) {
        if (bag[i] !== recentTypes[0]) {
          const swap = bag[0];
          bag[0] = bag[i];
          bag[i] = swap;
          break;
        }
      }
    }
    const picked = bag.shift()!;
    recentTypes.unshift(picked);
    if (recentTypes.length > 2) recentTypes.pop();
    return picked;
  }

  function buildLipstickQuestion(qNum: number): QuestionA {
    const idx = pickPoolIndex(lastShadeIdxA);
    lastShadeIdxA = idx;

    const target = LIPSTICK_SHADES[idx];
    const targetLab = shadeLabs[idx];

    const isSingleFamily = !!(familyKey && familyKey !== 'all');
    // 优化难度梯度：热身期也保持同色域相近色差，避免跨色域突兀送分题
    let minDe = isSingleFamily ? 4.2 : 7.5;
    let maxDe = isSingleFamily ? 11.5 : 15.5;
    if (qNum >= 18) {
      minDe = 2.6;
      maxDe = 5.5;
    } else if (qNum >= 10) {
      minDe = 3.6;
      maxDe = 7.8;
    } else if (qNum >= 5) {
      minDe = isSingleFamily ? 3.5 : 5.2;
      maxDe = isSingleFamily ? 9.0 : 11.5;
    }

    const candidates: Array<{ shade: (typeof LIPSTICK_SHADES)[number]; de: number; idx: number; sortKey: number }> = [];
    const targetMidDe = (minDe + maxDe) / 2;
    if (isSingleFamily) {
      for (let s = 0; s < poolIndices.length; s += 1) {
        const sId = poolIndices[s];
        if (sId === idx) continue;
        const sDe = shadeDeMatrix[idx][sId];
        if (sDe >= Math.max(2.4, minDe * 0.7) && sDe <= maxDe) {
          candidates.push({
            shade: LIPSTICK_SHADES[sId],
            de: sDe,
            idx: sId,
            sortKey: Math.abs(sDe - targetMidDe) + rng() * 2.5,
          });
        }
      }
    } else {
      for (let i = 0; i < LIPSTICK_SHADES.length; i += 1) {
        if (i === idx) continue;
        const de = shadeDeMatrix[idx][i];
        if (de >= minDe && de <= maxDe) {
          candidates.push({
            shade: LIPSTICK_SHADES[i],
            de,
            idx: i,
            sortKey: Math.abs(de - targetMidDe) + rng() * 2.8,
          });
        }
      }
    }
    candidates.sort((a, b) => a.sortKey - b.sortKey);

    const chosen: LipstickOption[] = [];
    const chosenHexes: string[] = [target.hex.toUpperCase()];
    const chosenLabs: LabColor[] = [targetLab];

    function isDistinctEnough(candLab: LabColor, candHex: string): boolean {
      if (chosenHexes.indexOf(candHex.toUpperCase()) !== -1) return false;
      for (let c = 0; c < chosenLabs.length; c += 1) {
        if (deltaE2000(candLab, chosenLabs[c]) < 2.4) return false;
      }
      return true;
    }

    for (let j = 0; j < candidates.length && chosen.length < 3; j += 1) {
      const cIdx = candidates[j].idx;
      if (isDistinctEnough(shadeLabs[cIdx], candidates[j].shade.hex)) {
        chosen.push({
          id: candidates[j].shade.id,
          code: candidates[j].shade.code,
          name: candidates[j].shade.name,
          hex: candidates[j].shade.hex,
          de: candidates[j].de,
          isCorrect: false,
        });
        chosenHexes.push(candidates[j].shade.hex.toUpperCase());
        chosenLabs.push(shadeLabs[cIdx]);
      }
    }

    const sisterLabels = ['暖橘调', '玫粉调', '深棕调', '浅奶调', '复古调'];
    const sisterDirs: LabDirection[] = [
      { dL: 0.25, da: 0.4, db: 0.88 },
      { dL: 0.2, da: 0.72, db: -0.66 },
      { dL: -0.82, da: -0.3, db: 0.48 },
      { dL: 0.84, da: -0.32, db: 0.43 },
      { dL: -0.68, da: 0.55, db: -0.48 },
    ];
    let sisterAttempt = 0;
    while (chosen.length < 3 && sisterAttempt < sisterDirs.length) {
      const desiredDe = minDe + rng() * (maxDe - minDe);
      const synth = synthesizeLipstickColorAtDeltaE(targetLab, target.hex, sisterDirs[sisterAttempt], desiredDe);
      if (synth) {
        const sLab = hexToLab(synth.hex);
        if (isDistinctEnough(sLab, synth.hex)) {
          chosen.push({
            id: `${target.id}_s${sisterAttempt}`,
            code: `${target.code}-${sisterAttempt + 1}`,
            name: `${target.name}·${sisterLabels[sisterAttempt]}`,
            hex: synth.hex,
            de: synth.realDe,
            isCorrect: false,
          });
          chosenHexes.push(synth.hex.toUpperCase());
          chosenLabs.push(sLab);
        }
      }
      sisterAttempt += 1;
    }

    if (chosen.length < 3) {
      const fallback: Array<{ idx: number; shade: (typeof LIPSTICK_SHADES)[number]; de: number; dist: number }> = [];
      for (let fi = 0; fi < LIPSTICK_SHADES.length; fi += 1) {
        if (fi === idx) continue;
        fallback.push({
          idx: fi,
          shade: LIPSTICK_SHADES[fi],
          de: shadeDeMatrix[idx][fi],
          dist: Math.abs(shadeDeMatrix[idx][fi] - (minDe + maxDe) / 2),
        });
      }
      fallback.sort((a, b) => a.dist - b.dist);
      for (let fk = 0; fk < fallback.length && chosen.length < 3; fk += 1) {
        if (chosenHexes.indexOf(fallback[fk].shade.hex.toUpperCase()) === -1) {
          chosen.push({
            id: fallback[fk].shade.id,
            code: fallback[fk].shade.code,
            name: fallback[fk].shade.name,
            hex: fallback[fk].shade.hex,
            de: fallback[fk].de,
            isCorrect: false,
          });
          chosenHexes.push(fallback[fk].shade.hex.toUpperCase());
        }
      }
    }

    const options: LipstickOption[] = chosen.concat([
      {
        id: target.id,
        code: target.code,
        name: target.name,
        hex: target.hex,
        de: 0,
        isCorrect: true,
      },
    ]);
    shuffleInPlace(options, rng);

    return {
      type: 'A',
      qNum,
      seedVal: Math.floor(rng() * 1000000),
      target,
      hideNames: qNum >= 16,
      options,
      difficultyDe: minDe,
    };
  }

  function buildMatrixQuestion(qNum: number): QuestionB {
    let gridSize = 2;
    let targetDe = 24.0;
    let lWeight = 0.8;

    if (qNum <= 3) {
      gridSize = 2;
      targetDe = 13.0 + rng() * 3.5;
      lWeight = 0.72;
    } else if (qNum <= 7) {
      gridSize = 3;
      targetDe = 9.0 + rng() * 3.0;
      lWeight = 0.55;
    } else if (qNum <= 13) {
      gridSize = 4;
      targetDe = 6.2 + rng() * 2.5;
      lWeight = 0.35;
    } else if (qNum <= 21) {
      gridSize = 5;
      targetDe = 4.2 + rng() * 1.8;
      lWeight = 0.22;
    } else if (qNum <= 30) {
      gridSize = 6;
      targetDe = 3.0 + rng() * 1.2;
      lWeight = 0.14;
    } else {
      gridSize = 6;
      targetDe = Math.max(3.5, 4.2 - 0.06 * (qNum - 30));
      lWeight = 0.12;
    }

    const sIdx = pickPoolIndex(lastShadeIdxB);
    lastShadeIdxB = sIdx;

    const baseShade = LIPSTICK_SHADES[sIdx];
    const baseHex = baseShade.hex;
    const baseLab = shadeLabs[sIdx];

    const angle = rng() * Math.PI * 2;
    const lSign = rng() < 0.5 ? 1 : -1;
    const chromaW = Math.sqrt(Math.max(0.01, 1 - lWeight * lWeight));
    const dir: LabDirection = {
      dL: lSign * lWeight,
      da: chromaW * Math.cos(angle),
      db: chromaW * Math.sin(angle),
    };

    let oddResult: { hex: string; realDe: number } | null = synthesizeLipstickColorAtDeltaE(
      baseLab,
      baseHex,
      dir,
      targetDe,
    );
    if (!oddResult || oddResult.hex === baseHex) {
      let bestIdx = (sIdx + 1) % LIPSTICK_SHADES.length;
      let bestDiff = 999;
      for (let k = 0; k < LIPSTICK_SHADES.length; k += 1) {
        if (k === sIdx) continue;
        const d = Math.abs(shadeDeMatrix[sIdx][k] - targetDe);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = k;
        }
      }
      oddResult = {
        hex: LIPSTICK_SHADES[bestIdx].hex,
        realDe: shadeDeMatrix[sIdx][bestIdx],
      };
    }

    const total = gridSize * gridSize;
    const oddIndex = Math.floor(rng() * total);

    return {
      type: 'B',
      qNum,
      gridSize,
      shadeId: baseShade.id,
      shadeName: baseShade.name,
      shadeCode: baseShade.code,
      baseHex,
      oddHex: oddResult.hex,
      oddIndex,
      realDe: Math.round(oddResult.realDe * 10) / 10,
    };
  }

  return {
    nextQuestion(qNum: number): GameQuestion {
      const t = nextType(qNum);
      if (t === 'A') return buildLipstickQuestion(qNum);
      return buildMatrixQuestion(qNum);
    },
  };
}

// =========================================================
// 5. 时间预算、计分公式、估算百分位与直觉难度文案
// =========================================================
export function getTimeRules(qNum: number): { ok: number; err: number } {
  if (qNum <= 5) return { ok: 1.2, err: 2.0 };
  if (qNum <= 10) return { ok: 1.0, err: 3.0 };
  if (qNum <= 18) return { ok: 0.7, err: 3.0 };
  if (qNum <= 28) return { ok: 0.4, err: 3.5 };
  return { ok: 0.25, err: 3.5 };
}

export function applyCorrectTime(
  timeLeft: number,
  gainBudgetUsed: number,
  qNum: number,
  newCombo: number,
): { timeLeft: number; gainBudgetUsed: number; actualGain: number; milestoneBonus: number } {
  const rules = getTimeRules(qNum);
  const milestoneBonus = newCombo > 0 && newCombo % 10 === 0 ? 1.5 : 0;
  const rawGain = rules.ok + milestoneBonus;
  const budgetLeft = Math.max(0, GAIN_BUDGET_MAX - gainBudgetUsed);
  const capLeft = Math.max(0, TIME_MAX - timeLeft);
  const actualGain = Math.max(0, Math.min(rawGain, budgetLeft, capLeft));
  return {
    timeLeft: timeLeft + actualGain,
    gainBudgetUsed: gainBudgetUsed + actualGain,
    actualGain,
    milestoneBonus,
  };
}

export function applyWrongTime(timeLeft: number, qNum: number): { timeLeft: number; penalty: number } {
  const rules = getTimeRules(qNum);
  return {
    timeLeft: Math.max(0, timeLeft - rules.err),
    penalty: rules.err,
  };
}

export function computeQuestionScore(
  type: 'A' | 'B',
  qNum: number,
  reactionSec: number,
  newCombo: number,
): number {
  const base = type === 'A' ? 120 : 100;
  const diffMult = 1 + 0.08 * Math.min(qNum - 1, 30);
  const speedMult = reactionSec <= 1.0 ? 1.35 : reactionSec <= 2.0 ? 1.15 : 1.0;
  const comboMult = 1 + Math.min(1.5, 0.1 * Math.floor(newCombo / 2));
  return Math.round(base * diffMult * speedMult * comboMult);
}

export function estimatePercentile(score: number): number {
  const s = Math.max(0, Number(score) || 0);
  const val = 100 / (1 + Math.exp(-1.85 * (Math.log(s + 1) - Math.log(3000))));
  return Math.round(clamp(val, 1.0, 99.9) * 10) / 10;
}

// 原版去术语化文案（app.js L40-52）
export function getMatrixDifficultyLabel(realDe: number): string {
  if (realDe >= 20) return '入门辨色';
  if (realDe >= 13) return '进阶色差';
  if (realDe >= 8) return '高难姐妹色';
  if (realDe >= 5) return '地狱级微差';
  return '神级眼力考验';
}

export function getMistakeSimilarityTag(realDe: number): string {
  if (realDe < 8) return '极近姐妹色';
  if (realDe < 15) return '同色系盲区';
  return '色号误判';
}
