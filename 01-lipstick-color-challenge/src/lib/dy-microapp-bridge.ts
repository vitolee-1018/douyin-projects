// AUTO-SYNCED FROM shared/api/dy-microapp-bridge.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 抖音小程序落地页通用平台能力适配层（公共模块）
 * 封装：存储、60ms 节流震动、屏幕常亮、剪贴板、Toast、InnerAudioContext 轮询池、Canvas V2 保存相册（microapp-canvas-save-image）
 */
import Taro from '@tarojs/taro';

const LOG_TAG = '[dy-microapp-bridge]';

export type VibrateType = 'light' | 'medium' | 'heavy';

export interface AudioPoolItem {
  ctx: Taro.InnerAudioContext;
  busy: boolean;
}

function invokeTaro<T>(
  start: (success: (value: T) => void, fail: (error: unknown) => void) => unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const returned = start(resolve, reject);
      Promise.resolve(returned).catch(reject);
    } catch (error) {
      reject(error);
    }
  });
}

// =========================================================
// 1. 本地存储（同步优先，异常安全兜底）
// =========================================================
export function readStorageJson<T>(key: string): T | null {
  try {
    const raw = Taro.getStorageSync(key);
    if (!raw) return null;
    if (typeof raw === 'string') {
      return JSON.parse(raw) as T;
    }
    return raw as T;
  } catch (err) {
    console.error(LOG_TAG, 'readStorageJson failed:', key, err);
    return null;
  }
}

export function writeStorageJson(key: string, value: unknown): boolean {
  try {
    Taro.setStorageSync(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.error(LOG_TAG, 'writeStorageJson failed:', key, err);
    return false;
  }
}

// =========================================================
// 2. 震动反馈（60ms 节流，对齐原版 audio-haptics.js 策略）
// =========================================================
let lastVibrateAt = 0;

export function vibrateShortSafe(type: VibrateType = 'light'): void {
  const now = Date.now();
  if (now - lastVibrateAt < 60) return;
  lastVibrateAt = now;
  try {
    if (typeof Taro.vibrateShort === 'function') {
      void Promise.resolve(Taro.vibrateShort({ type } as any)).catch(() => undefined);
    }
  } catch {
    // 模拟器或低版本端静默降级
  }
}

export function setKeepScreenOnSafe(keepScreenOn: boolean): void {
  try {
    if (typeof Taro.setKeepScreenOn === 'function') {
      void Promise.resolve(Taro.setKeepScreenOn({ keepScreenOn })).catch(() => undefined);
    }
  } catch {
    // 静默降级
  }
}

export function showToastSafe(title: string, icon: 'none' | 'success' = 'none'): void {
  try {
    if (typeof Taro.showToast === 'function') {
      void Promise.resolve(Taro.showToast({ title, icon, duration: 1800 })).catch(() => undefined);
    }
  } catch {
    // 静默降级
  }
}

export async function copyToClipboard(data: string): Promise<boolean> {
  try {
    await invokeTaro((success, fail) => Taro.setClipboardData({ data, success, fail }));
    return true;
  } catch (err) {
    console.error(LOG_TAG, 'copyToClipboard failed:', err);
    return false;
  }
}

export function enableShareMenuSafe(): void {
  try {
    if (typeof Taro.showShareMenu === 'function') {
      void Promise.resolve(Taro.showShareMenu({ withShareTicket: true } as any)).catch(() => undefined);
    }
  } catch {
    // 静默降级
  }
}

// =========================================================
// 3. 轻量短音效播放管理器（InnerAudioContext 轮询池 + 异常静默降级）
// =========================================================
export type SfxKey = 'tap' | 'correct' | 'fever' | 'wrong' | 'finish';

export class MiniappAudioPlayer {
  private enabled = true;
  private sources: Partial<Record<SfxKey, string>> = {};
  private pools: Map<SfxKey, Taro.InnerAudioContext[]> = new Map();
  private cursors: Map<SfxKey, number> = new Map();
  private destroyed = false;

  constructor(sources: Partial<Record<SfxKey, string>>) {
    this.sources = sources;
    try {
      if (typeof (Taro as any).setInnerAudioOption === 'function') {
        void Promise.resolve((Taro as any).setInnerAudioOption({ obeyMuteSwitch: false })).catch(() => undefined);
      }
    } catch {
      // 静默降级
    }
  }

  setEnabled(next: boolean): void {
    this.enabled = !!next;
    if (!this.enabled) {
      this.stopAll();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  play(key: SfxKey): void {
    if (!this.enabled || this.destroyed) return;
    const src = this.sources[key];
    if (!src) return;
    if (typeof Taro.createInnerAudioContext !== 'function') return;

    try {
      let pool = this.pools.get(key);
      let isFresh = false;
      if (!pool) {
        const poolSize = key === 'correct' || key === 'tap' ? 2 : 1;
        pool = [];
        for (let i = 0; i < poolSize; i += 1) {
          const ctx = Taro.createInnerAudioContext();
          ctx.src = src;
          ctx.autoplay = i === 0;
          ctx.onError((e) => {
            console.error(LOG_TAG, `audio(${key}) error:`, e);
          });
          pool.push(ctx);
        }
        this.pools.set(key, pool);
        this.cursors.set(key, 0);
        isFresh = true;
      }

      const idx = this.cursors.get(key) || 0;
      const ctx = pool[idx % pool.length];
      this.cursors.set(key, (idx + 1) % pool.length);

      if (isFresh && idx === 0) {
        ctx.autoplay = false;
        return;
      }
      try {
        ctx.stop();
      } catch {
        // 忽略未播放时的 stop 异常
      }
      ctx.play();
    } catch (err) {
      console.error(LOG_TAG, `audio(${key}) play failed:`, err);
    }
  }

  stopAll(): void {
    for (const pool of this.pools.values()) {
      for (const ctx of pool) {
        try {
          ctx.stop();
        } catch {
          // 忽略
        }
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const pool of this.pools.values()) {
      for (const ctx of pool) {
        try {
          ctx.stop();
          ctx.destroy();
        } catch {
          // 忽略
        }
      }
    }
    this.pools.clear();
    this.cursors.clear();
  }
}

// =========================================================
// 4. Canvas V2 海报导出并保存相册（遵循官方 microapp-canvas-save-image Flow）
// =========================================================
export interface CanvasV2Exportable {
  toDataURL: (type?: string) => string;
}

export async function exportCanvasToAlbum(
  canvas: CanvasV2Exportable,
): Promise<{ ok: boolean; message: string }> {
  try {
    const dataUrl = canvas.toDataURL('image/png');
    const prefix = 'data:image/png;base64,';
    if (!dataUrl || !dataUrl.startsWith(prefix) || dataUrl.length <= prefix.length) {
      return { ok: false, message: '战绩海报生成失败，请重试' };
    }

    const userDataPath =
      ((Taro as any).env && (Taro as any).env.USER_DATA_PATH) ||
      (typeof (globalThis as any).tt !== 'undefined' && (globalThis as any).tt?.env?.USER_DATA_PATH) ||
      '';

    if (userDataPath && typeof Taro.getFileSystemManager === 'function') {
      const filePath = `${userDataPath}/lipstick-report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
      const fs = Taro.getFileSystemManager();
      let written = false;
      try {
        await invokeTaro((success, fail) =>
          fs.writeFile({
            filePath,
            data: dataUrl.slice(prefix.length),
            encoding: 'base64',
            success,
            fail,
          }),
        );
        written = true;
        await invokeTaro((success, fail) =>
          Taro.saveImageToPhotosAlbum({
            filePath,
            success,
            fail,
          }),
        );
        console.log(LOG_TAG, 'saveImageToPhotosAlbum success');
        return { ok: true, message: '战绩海报已保存到相册' };
      } finally {
        if (written) {
          await invokeTaro((success, fail) => fs.unlink({ filePath, success, fail })).catch((err) => {
            console.error(LOG_TAG, 'cleanup temp poster failed:', err);
          });
        }
      }
    }

    // Web 预览器降级下载（仅当无小程序文件系统时）
    if (typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `lipstick-color-report-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return { ok: true, message: '战绩海报已触发下载' };
    }

    return { ok: false, message: '当前环境暂不支持保存相册，请直接截屏分享' };
  } catch (err: any) {
    console.error(LOG_TAG, 'exportCanvasToAlbum failed:', err);
    const errMsg = String(err?.errMsg || err?.message || '');
    if (/auth|deny|cancel/i.test(errMsg)) {
      return { ok: false, message: '未授予相册权限，可在右上角设置开启后重试' };
    }
    return { ok: false, message: '保存失败，请稍后重试或直接截屏' };
  }
}
