/**
 * 《猫猫甜品屋》抖音兴趣卡落地页平台适配层（彻底替代原 xhs-bridge.js）
 * 统一封装：存档 v2 读写与 v1 迁移、卡面双通道交接、开放域榜单 API、短音效池、震动、相册导出（microapp-canvas-save-image）。
 */
import Taro from '@tarojs/taro';
import { Network } from '@/network';
import {
  MiniappAudioPlayer,
  enableShareMenuSafe,
  readStorageJson,
  removeStorageSafe,
  setKeepScreenOnSafe,
  showToastSafe,
  vibrateShortSafe,
  writeStorageJson,
  type VibrateType,
} from '@/lib/dy-microapp-bridge';
import {
  deserializeState,
  serializeState,
  type CardHandoffPayload,
  type GameState,
} from '@/core';

const BAKERY_SFX_URLS: Record<'spawn' | 'merge' | 'order' | 'pet' | 'unlock' | 'error', string> = {
  spawn: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/c8baad028bcf.mp3',
  merge: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/e23db730de41.mp3',
  order: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/f66fcb80de87.mp3',
  pet: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/d70d4ed72a28.mp3',
  unlock: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/e1bd79bf9780.mp3',
  error: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/3d19029ee0a5.mp3',
};

const SAVE_KEY_V2 = 'cbm_save_v2';
const LEGACY_SAVE_KEY_V1 = 'cbm_save_v1';
const HANDOFF_STORAGE_KEY = 'cbm_card_handoff_v1';
const CLIENT_ID_KEY = 'cbm_client_id_v1';
const VERIFIED_SHOP_NAME_KEY = 'cbm_verified_shop_name_v1';

export const DEFAULT_SHOP_NAME = '我的猫猫甜品屋';
export const DEFAULT_VISIT_SHOP_NAME = '好友的猫猫甜品屋';
const MAX_SHOP_NAME_LENGTH = 12;

export type ShopNameCensorStatus = 'passed' | 'rejected' | 'invalid' | 'unavailable';

export interface ShopNameCensorResponse {
  ok: boolean;
  status: ShopNameCensorStatus;
  shopName?: string;
  message: string;
}

export type BakerySfxKey = 'spawn' | 'merge' | 'order' | 'pet' | 'unlock' | 'error';

export interface RankRow {
  rank: number;
  shopName: string;
  shopTitle: string;
  score: number;
  cats: number;
  dex: number;
  isSelf: boolean;
}

export interface RankListResponse {
  ok: boolean;
  board: number;
  dateKey: string;
  list: RankRow[];
  myRank: number | null;
  myScore: number | null;
}

// =========================================================
// 1. 存档读写（含 v1 -> v2 自动迁移与异常兜底）
// =========================================================
export function loadGameState(nowMs?: number): GameState {
  const rawV2 = readStorageJson<unknown>(SAVE_KEY_V2);
  if (rawV2) {
    return deserializeState(rawV2, nowMs);
  }
  const rawV1 = readStorageJson<unknown>(LEGACY_SAVE_KEY_V1);
  if (rawV1) {
    const migrated = deserializeState(rawV1, nowMs);
    writeStorageJson(SAVE_KEY_V2, serializeState(migrated));
    return migrated;
  }
  return deserializeState(null, nowMs);
}

export function saveGameState(state: GameState): boolean {
  return writeStorageJson(SAVE_KEY_V2, serializeState(state));
}

// =========================================================
// 2. 卡面 -> 落地页双通道状态交接（path query + Storage）
// =========================================================
export function parseCardHandoff(query?: Record<string, unknown>): CardHandoffPayload | null {
  if (query && (query.handoff === '1' || query.item)) {
    const item = typeof query.item === 'string' ? decodeURIComponent(query.item) : '';
    const dateKey = typeof query.date === 'string' ? decodeURIComponent(query.date) : '';
    const steps = Math.max(1, Math.min(2, Number(query.steps) || 2));
    const bonusStar = Math.max(5, Math.min(30, Number(query.star) || 20));
    const bonusEnergy = Math.max(3, Math.min(15, Number(query.en) || 8));
    const catId = Math.max(1, Math.min(6, Number(query.cat) || 1));
    if (item && dateKey) {
      removeStorageSafe(HANDOFF_STORAGE_KEY);
      return {
        dateKey,
        mergedItemId: item,
        mergedItemName: '',
        mergeSteps: steps,
        bonusStar,
        bonusEnergy,
        catId,
        timestamp: Date.now(),
      };
    }
  }

  const stored = readStorageJson<CardHandoffPayload>(HANDOFF_STORAGE_KEY);
  if (stored && stored.dateKey && stored.mergeSteps > 0) {
    // 24 小时内有效
    if (Date.now() - (stored.timestamp || 0) <= 86400000) {
      removeStorageSafe(HANDOFF_STORAGE_KEY);
      return stored;
    }
    removeStorageSafe(HANDOFF_STORAGE_KEY);
  }
  return null;
}

// =========================================================
// 3. 轻量开放域榜单 API（带超时与本地静态兜底）
// =========================================================
function getOrCreateClientId(): string {
  const existing = readStorageJson<string>(CLIENT_ID_KEY);
  if (typeof existing === 'string' && existing.length >= 6) return existing;
  const fresh = `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  writeStorageJson(CLIENT_ID_KEY, fresh);
  return fresh;
}

export async function submitRankScore(params: {
  board: 1 | 2;
  score: number;
  shopName: string;
  shopTitle: string;
  cats: number;
  dex: number;
}): Promise<boolean> {
  if (!Number.isFinite(params.score) || params.score <= 0) return false;
  try {
    const res = await Network.request<{ ok?: boolean }>({
      url: '/api/cat-dessert/rank/submit',
      method: 'POST',
      timeout: 5000,
      data: {
        board: params.board,
        score: Math.round(params.score),
        shopName: params.shopName,
        shopTitle: params.shopTitle,
        cats: params.cats,
        dex: params.dex,
        clientId: getOrCreateClientId(),
      },
    });
    return Boolean(res?.data?.ok);
  } catch (err) {
    console.warn('[cat-platform] submitRankScore failed:', err);
    return false;
  }
}

export async function fetchRankBoard(board: 1 | 2): Promise<RankListResponse | null> {
  try {
    const clientId = encodeURIComponent(getOrCreateClientId());
    const res = await Network.request<RankListResponse>({
      url: `/api/cat-dessert/rank/list?board=${board}&clientId=${clientId}`,
      method: 'GET',
      timeout: 5000,
    });
    if (res?.data && res.data.ok && Array.isArray(res.data.list)) {
      return res.data;
    }
    return null;
  } catch (err) {
    console.warn('[cat-platform] fetchRankBoard failed:', err);
    return null;
  }
}

// =========================================================
// 3.5 自定义店名内容安全检测（平台 censorText 接口 + 本地校验状态标记）
// =========================================================
function stripControlChars(input: string): string {
  let out = '';
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    const isControl =
      (cp >= 0x0000 && cp <= 0x001f) ||
      (cp >= 0x007f && cp <= 0x009f) ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x202a && cp <= 0x202e) ||
      (cp >= 0x2060 && cp <= 0x206f) ||
      cp === 0xfeff;
    if (!isControl) out += ch;
  }
  return out;
}

export function sanitizeShopNameInput(raw: string): string {
  const stripped = stripControlChars(String(raw ?? '')).replace(/\s+/g, ' ').trim();
  if (!stripped) return '';
  return Array.from(stripped).slice(0, MAX_SHOP_NAME_LENGTH).join('').trim();
}

export function isShopNameVerifiedLocally(shopName: string): boolean {
  const clean = sanitizeShopNameInput(shopName);
  if (!clean || clean === DEFAULT_SHOP_NAME) return true;
  const saved = readStorageJson<string>(VERIFIED_SHOP_NAME_KEY);
  return typeof saved === 'string' && saved === clean;
}

export function markVerifiedShopName(shopName: string): void {
  const clean = sanitizeShopNameInput(shopName);
  if (!clean) return;
  writeStorageJson(VERIFIED_SHOP_NAME_KEY, clean);
}

export function clearVerifiedShopName(): void {
  removeStorageSafe(VERIFIED_SHOP_NAME_KEY);
}

export async function censorShopName(rawShopName: string): Promise<ShopNameCensorResponse> {
  const clean = sanitizeShopNameInput(rawShopName);
  if (!clean) {
    return {
      ok: false,
      status: 'invalid',
      message: '请输入 1~12 个字的店名',
    };
  }

  try {
    const res = await Network.request<ShopNameCensorResponse>({
      url: '/api/cat-dessert/shop-name/censor',
      method: 'POST',
      timeout: 6000,
      data: {
        shopName: clean,
      },
    });
    const data = res?.data;
    if (data?.ok === true && data.status === 'passed' && typeof data.shopName === 'string' && data.shopName.trim()) {
      return {
        ok: true,
        status: 'passed',
        shopName: data.shopName.trim(),
        message: data.message || '内容安全检测通过',
      };
    }
    if (data?.status === 'rejected') {
      return {
        ok: false,
        status: 'rejected',
        message: data.message || '店名包含违规或风险内容，暂不支持展示，请修改后重试',
      };
    }
    if (data?.status === 'invalid') {
      return {
        ok: false,
        status: 'invalid',
        message: data.message || '请输入 1~12 个字的店名',
      };
    }
    return {
      ok: false,
      status: 'unavailable',
      message: data?.message || '内容安全审核暂未完成，请稍后重试',
    };
  } catch (err) {
    console.warn('[cat-platform] censorShopName failed:', err);
    return {
      ok: false,
      status: 'unavailable',
      message: '内容安全审核暂未完成，请稍后重试',
    };
  }
}

// =========================================================
// 4. 音频与震动管理器
// =========================================================
export function createBakeryAudioPlayer(): MiniappAudioPlayer<BakerySfxKey> {
  return new MiniappAudioPlayer<BakerySfxKey>(BAKERY_SFX_URLS);
}

export function triggerHaptic(type: VibrateType = 'light'): void {
  vibrateShortSafe(type);
}

export { enableShareMenuSafe, setKeepScreenOnSafe, showToastSafe };

// =========================================================
// 5. 官方 microapp-canvas-save-image Flow（导出高清 3:4 拍立得）
// =========================================================
type CanvasV2Like = {
  toDataURL?: (type: string) => string;
};

function invokeTaroCallback<T>(
  starter: (success: (val: T) => void, fail: (err: unknown) => void) => unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const maybePromise = starter(resolve, reject);
      Promise.resolve(maybePromise).catch(reject);
    } catch (err) {
      reject(err);
    }
  });
}

function getUserDataPath(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    const ttEnv = typeof tt !== 'undefined' ? tt?.env?.USER_DATA_PATH : '';
    if (typeof ttEnv === 'string' && ttEnv) return ttEnv;
    const taroEnv = (Taro as any)?.env?.USER_DATA_PATH;
    if (typeof taroEnv === 'string' && taroEnv) return taroEnv;
  } catch {
    // ignore
  }
  return '';
}

export async function savePolaroidCanvasToAlbum(
  canvas: CanvasV2Like | null,
): Promise<{ ok: boolean; message: string }> {
  if (!canvas || typeof canvas.toDataURL !== 'function') {
    return { ok: false, message: '画布尚未就绪，请稍后重试' };
  }

  let dataUrl = '';
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch (err) {
    console.error('[cat-platform] canvas.toDataURL failed:', err);
    return { ok: false, message: '拍立得导出失败，请重试' };
  }

  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix) || dataUrl.length <= prefix.length) {
    return { ok: false, message: '图片生成无效，请重试' };
  }

  const userDataPath = getUserDataPath();
  if (!userDataPath || typeof Taro.getFileSystemManager !== 'function') {
    console.warn('[cat-platform] USER_DATA_PATH unavailable in current environment');
    return { ok: false, message: '请在抖音 App 内保存高清图至相册' };
  }

  const filePath = `${userDataPath}/cat-bakery-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`;
  const fs = Taro.getFileSystemManager();
  let written = false;

  try {
    await invokeTaroCallback((success, fail) =>
      fs.writeFile({
        filePath,
        data: dataUrl.slice(prefix.length),
        encoding: 'base64',
        success,
        fail,
      }),
    );
    written = true;

    await invokeTaroCallback((success, fail) =>
      Taro.saveImageToPhotosAlbum({
        filePath,
        success,
        fail,
      }),
    );
    return { ok: true, message: '拍立得打卡图已保存到相册！' };
  } catch (err: any) {
    console.warn('[cat-platform] saveImageToPhotosAlbum failed:', err);
    const errNo = Number(err?.errNo || err?.errCode || 0);
    if (errNo === 112080 || errNo === 112090 || errNo === 112089) {
      return { ok: false, message: '请授权相册权限后重新点击保存' };
    }
    return { ok: false, message: '保存未完成，请检查权限后重试' };
  } finally {
    if (written) {
      await invokeTaroCallback((success, fail) =>
        fs.unlink({
          filePath,
          success,
          fail,
        }),
      ).catch((err) => {
        console.warn('[cat-platform] cleanup temp polaroid failed:', err);
      });
    }
  }
}

export interface FollowAwemeAttemptResult {
  status: 'ok' | 'cancel' | 'unavailable';
  followed?: boolean;
  errMsg?: string;
}

/**
 * 尝试拉起抖音原生关注弹窗（followAwemeUser），未绑定抖音号或未开通权限时安全降级返回 unavailable。
 */
export async function followAwemeUserSafe(awemeId?: string): Promise<FollowAwemeAttemptResult> {
  const runtime = Taro as typeof Taro & {
    followAwemeUser?: (options: {
      awemeId?: string;
      success?: (res: { followed?: boolean; errMsg?: string }) => void;
      fail?: (err: { errCode?: number; errNo?: number; errMsg?: string }) => void;
    }) => void;
  };
  if (typeof runtime.followAwemeUser !== 'function') {
    return { status: 'unavailable', errMsg: 'followAwemeUser not supported' };
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: FollowAwemeAttemptResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => {
      finish({ status: 'unavailable', errMsg: 'timeout' });
    }, 4500);
    try {
      const opts: {
        awemeId?: string;
        success: (res: { followed?: boolean; errMsg?: string }) => void;
        fail: (err: { errCode?: number; errNo?: number; errMsg?: string }) => void;
      } = {
        success: (res) => {
          console.log('[cat-platform] followAwemeUser success', res);
          finish({ status: 'ok', followed: Boolean(res?.followed), errMsg: res?.errMsg });
        },
        fail: (err) => {
          console.warn('[cat-platform] followAwemeUser fail', err);
          const msg = String(err?.errMsg || '');
          const code = Number(err?.errCode || err?.errNo || 0);
          if (code === 106595 || /cancel/i.test(msg)) {
            finish({ status: 'cancel', errMsg: msg });
          } else {
            finish({ status: 'unavailable', errMsg: msg });
          }
        },
      };
      if (awemeId) opts.awemeId = awemeId;
      runtime.followAwemeUser!(opts);
    } catch (err: any) {
      console.warn('[cat-platform] followAwemeUser throw', err);
      finish({ status: 'unavailable', errMsg: String(err?.message || err) });
    }
  });
}
