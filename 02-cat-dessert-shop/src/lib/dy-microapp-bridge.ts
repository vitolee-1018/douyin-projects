// AUTO-SYNCED FROM shared/api/dy-microapp-bridge.ts — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
/**
 * 抖音小程序落地页通用平台能力适配层（公共模块）
 * 封装：存储、60ms 节流震动、屏幕常亮、Toast、分享菜单与 InnerAudioContext 轮询池
 */
import Taro from '@tarojs/taro';

const LOG_TAG = '[dy-microapp-bridge]';

export type VibrateType = 'light' | 'medium' | 'heavy';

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

export function removeStorageSafe(key: string): void {
  try {
    if (typeof Taro.removeStorageSync === 'function') {
      Taro.removeStorageSync(key);
    }
  } catch {
    // 静默降级
  }
}

// =========================================================
// 2. 震动反馈（60ms 节流）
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

export type ToastTone = 'info' | 'success' | 'warn';

export interface ToastPayload {
  id: number;
  title: string;
  tone: ToastTone;
  duration: number;
}

type ToastListener = (payload: ToastPayload) => void;

const toastListeners = new Set<ToastListener>();
let toastSeq = 0;

export function subscribeToast(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

function inferToastTone(title: string, icon: 'none' | 'success' | 'warn'): ToastTone {
  if (icon === 'success') return 'success';
  if (icon === 'warn') return 'warn';
  if (/不足|无法|不可|满啦|不能为空|冷却中|锁链|蛛网|取消|失败|最多|未开放|尚未就绪|还需要/.test(title)) {
    return 'warn';
  }
  return 'info';
}

export function showToastSafe(title: string, icon: 'none' | 'success' | 'warn' = 'none'): void {
  const text = String(title || '').trim();
  if (!text) return;
  if (toastListeners.size > 0) {
    const payload: ToastPayload = {
      id: ++toastSeq,
      title: text,
      tone: inferToastTone(text, icon),
      duration: text.length > 16 ? 2100 : 1600,
    };
    toastListeners.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // 忽略单个订阅者异常
      }
    });
    return;
  }
  try {
    if (typeof Taro.showToast === 'function') {
      const nativeIcon = icon === 'success' ? 'success' : 'none';
      void Promise.resolve(Taro.showToast({ title: text, icon: nativeIcon, duration: 1800 })).catch(() => undefined);
    }
  } catch {
    // 静默降级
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
// 3. 轻量短音效播放管理器（InnerAudioContext 轮询池 + onCanplay 就绪播放）
// =========================================================
export type SfxKey = 'tap' | 'correct' | 'fever' | 'wrong' | 'finish';

interface AudioSlot {
  ctx: Taro.InnerAudioContext;
  ready: boolean;
  pendingPlay: boolean;
  played: boolean;
  onCanplayFn: () => void;
  onPlayFn: () => void;
  onErrorFn: (e: unknown) => void;
}

export class MiniappAudioPlayer<K extends string = SfxKey> {
  private enabled = true;
  private audioOptionConfigured = false;
  private sources: Partial<Record<K, string>> = {};
  private pools: Map<K, AudioSlot[]> = new Map();
  private cursors: Map<K, number> = new Map();
  private destroyed = false;

  constructor(sources: Partial<Record<K, string>>) {
    this.sources = sources;
  }

  private ensureAudioOption(): void {
    if (this.audioOptionConfigured || !this.enabled) return;
    this.audioOptionConfigured = true;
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

  play(key: K): void {
    if (!this.enabled || this.destroyed) return;
    const src = this.sources[key];
    if (!src) return;
    if (typeof Taro.createInnerAudioContext !== 'function') return;

    this.ensureAudioOption();

    try {
      let pool = this.pools.get(key);
      if (!pool) {
        const poolSize = key === 'correct' || key === 'tap' || key === 'spawn' || key === 'merge' ? 2 : 1;
        pool = [];
        for (let i = 0; i < poolSize; i += 1) {
          const ctx = Taro.createInnerAudioContext();
          const slot: AudioSlot = {
            ctx,
            ready: false,
            pendingPlay: false,
            played: false,
            onCanplayFn: () => {
              slot.ready = true;
              if (slot.pendingPlay && this.enabled && !this.destroyed) {
                slot.pendingPlay = false;
                try {
                  ctx.play();
                } catch {
                  // 忽略异步播放异常
                }
              }
            },
            onPlayFn: () => {
              slot.pendingPlay = false;
              slot.played = true;
            },
            onErrorFn: (e: unknown) => {
              slot.pendingPlay = false;
              console.error(LOG_TAG, `audio(${key}) error:`, e);
            },
          };
          ctx.autoplay = false;
          ctx.onCanplay(slot.onCanplayFn);
          if (typeof ctx.onPlay === 'function') {
            ctx.onPlay(slot.onPlayFn);
          }
          ctx.onError(slot.onErrorFn);
          ctx.src = src;
          pool.push(slot);
        }
        this.pools.set(key, pool);
        this.cursors.set(key, 0);
      }

      const idx = this.cursors.get(key) || 0;
      const slot = pool[idx % pool.length];
      this.cursors.set(key, (idx + 1) % pool.length);

      if (slot.ready) {
        if (slot.played) {
          try {
            slot.ctx.stop();
          } catch {
            // 忽略未播放时的 stop 异常
          }
        }
        slot.pendingPlay = false;
        slot.ctx.play();
      } else {
        // 未就绪时仅置 pendingPlay，交由 onCanplay 真实触发首播（避免未解码时 play 被端侧静默丢弃）
        slot.pendingPlay = true;
      }
    } catch (err) {
      console.error(LOG_TAG, `audio(${key}) play failed:`, err);
    }
  }

  stopAll(): void {
    for (const pool of this.pools.values()) {
      for (const slot of pool) {
        slot.pendingPlay = false;
        if (slot.played) {
          try {
            slot.ctx.stop();
          } catch {
            // 忽略
          }
        }
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const pool of this.pools.values()) {
      for (const slot of pool) {
        slot.pendingPlay = false;
        try {
          if (typeof slot.ctx.offCanplay === 'function') slot.ctx.offCanplay(slot.onCanplayFn);
          if (typeof slot.ctx.offPlay === 'function') slot.ctx.offPlay(slot.onPlayFn);
          if (typeof slot.ctx.offError === 'function') slot.ctx.offError(slot.onErrorFn);
          if (slot.played) slot.ctx.stop();
          slot.ctx.destroy();
        } catch {
          // 忽略
        }
      }
    }
    this.pools.clear();
    this.cursors.clear();
  }
}
