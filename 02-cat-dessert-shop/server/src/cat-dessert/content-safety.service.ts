import { Injectable } from '@nestjs/common';
import {
  censorText,
  type CallOptions,
  type TextCensorParams,
} from '@open-dy/ai_coding_sdk/openapi';

export const DEFAULT_SHOP_NAME = '我的猫猫甜品屋';
export const DEFAULT_VISIT_SHOP_NAME = '好友的猫猫甜品屋';
export const MAX_SHOP_NAME_LENGTH = 12;

const FALLBACK_APP_ID = 'tt5a8e2c33c4fe340501';
const SAFE_CACHE_TTL_MS = 30 * 60 * 1000;
const SAFE_CACHE_MAX_SIZE = 500;
const CLIENT_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export type TextCensorStatus = 'passed' | 'rejected' | 'invalid' | 'unavailable';

export interface ShopNameCensorResult {
  ok: boolean;
  status: TextCensorStatus;
  shopName?: string;
  message: string;
  logId?: string;
}

interface CensorPredictItem {
  target?: string;
  prob?: number;
  hit?: boolean;
  model_name?: string;
}

interface CensorTextItem {
  code?: number;
  data_id?: string;
  msg?: string;
  task_id?: string;
  predicts?: CensorPredictItem[];
}

interface RawCensorEnvelope {
  err_no?: number;
  err_msg?: string;
  error?: number;
  code?: number;
  message?: string;
  log_id?: string;
  data?: CensorTextItem[] | {
    data?: CensorTextItem[];
    log_id?: string;
  };
}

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

/**
 * 清洗店名输入：移除不可见控制字符、规整空白并按 Unicode 码点安全截断至 12 字。
 */
export function sanitizeShopName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const stripped = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  if (!stripped) return '';
  return Array.from(stripped).slice(0, MAX_SHOP_NAME_LENGTH).join('').trim();
}

@Injectable()
export class ContentSafetyService {
  private readonly verifiedSafeCache = new Map<string, number>();
  private devClientTokenCache: { token: string; expiresAt: number } | null = null;

  private getAppId(): string {
    return (process.env.APP_ID || FALLBACK_APP_ID).trim();
  }

  private getCachedSafe(name: string): boolean {
    const expiresAt = this.verifiedSafeCache.get(name);
    if (!expiresAt) return false;
    if (Date.now() > expiresAt) {
      this.verifiedSafeCache.delete(name);
      return false;
    }
    return true;
  }

  private markCachedSafe(name: string): void {
    if (this.verifiedSafeCache.size >= SAFE_CACHE_MAX_SIZE && !this.verifiedSafeCache.has(name)) {
      const oldestKey = this.verifiedSafeCache.keys().next().value;
      if (oldestKey) {
        this.verifiedSafeCache.delete(oldestKey);
      }
    }
    this.verifiedSafeCache.set(name, Date.now() + SAFE_CACHE_TTL_MS);
  }

  /**
   * 仅限 APP_ENV=DEV 本地无有效 delegateToken 时，按平台规范使用应用凭证换取 client_token。
   * 线上云调用环境不走此兜底，直接由 SDK 沿用平台调用链。
   */
  private async resolveCallOptions(options?: CallOptions): Promise<CallOptions | undefined> {
    if (options?.delegateToken) {
      return options;
    }
    if (process.env.APP_ENV !== 'DEV') {
      return options;
    }
    const clientKey = (process.env.APP_ID || '').trim();
    const clientSecret = (process.env.APP_ID_SECRET || '').trim();
    if (!clientKey || !clientSecret) {
      return options;
    }

    const now = Date.now();
    if (this.devClientTokenCache && now < this.devClientTokenCache.expiresAt) {
      return { ...options, delegateToken: this.devClientTokenCache.token };
    }

    try {
      const body = new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        grant_type: 'client_credential',
      });
      const resp = await fetch('https://open.douyin.com/oauth/client_token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
      const json = (await resp.json()) as {
        data?: {
          error_code?: number;
          access_token?: string;
          expires_in?: number;
          description?: string;
        };
      };
      const accessToken = json?.data?.access_token;
      const expiresInSec = Number(json?.data?.expires_in) || 7200;
      if (json?.data?.error_code === 0 && typeof accessToken === 'string' && accessToken.length > 0) {
        this.devClientTokenCache = {
          token: accessToken,
          expiresAt: now + Math.max(60_000, expiresInSec * 1000 - CLIENT_TOKEN_REFRESH_BUFFER_MS),
        };
        return { ...options, delegateToken: accessToken };
      }
      console.error('[content-safety] DEV client_token exchange failed:', {
        error_code: json?.data?.error_code,
        description: json?.data?.description,
      });
    } catch (err) {
      console.error('[content-safety] DEV client_token fetch error:', err);
    }
    return options;
  }

  /**
   * 严格解析 censorText 响应（fail-closed）：
   * - 仅当外层与子任务均明确成功且无任意模型 hit=true 时返回 passed
   * - 任意 hit=true 返回 rejected（明确违规）
   * - 任何协议异常、错误码非 0、data 缺失或空数组均返回 unavailable（审核未完成，阻断流程）
   */
  private evaluateCensorResponse(raw: unknown, cleanName: string): ShopNameCensorResult {
    if (!raw || typeof raw !== 'object') {
      return {
        ok: false,
        status: 'unavailable',
        message: '内容安全审核暂未完成，请稍后重试',
      };
    }

    const envelope = raw as RawCensorEnvelope;
    const nestedDataObj =
      envelope.data && !Array.isArray(envelope.data) && typeof envelope.data === 'object'
        ? envelope.data
        : null;
    const logId =
      typeof envelope.log_id === 'string'
        ? envelope.log_id
        : typeof nestedDataObj?.log_id === 'string'
          ? nestedDataObj.log_id
          : undefined;

    if (
      (typeof envelope.err_no === 'number' && envelope.err_no !== 0) ||
      (typeof envelope.error === 'number' && envelope.error !== 0) ||
      (typeof envelope.code === 'number' && envelope.code !== 0)
    ) {
      console.error('[content-safety] censorText gateway error:', {
        err_no: envelope.err_no,
        err_msg: envelope.err_msg,
        error: envelope.error,
        code: envelope.code,
        message: envelope.message,
        logId,
      });
      return {
        ok: false,
        status: 'unavailable',
        message: '内容安全审核暂未完成，请稍后重试',
        logId,
      };
    }

    const items: CensorTextItem[] | null = Array.isArray(envelope.data)
      ? envelope.data
      : Array.isArray(nestedDataObj?.data)
        ? nestedDataObj.data
        : null;

    if (!items || items.length === 0) {
      console.error('[content-safety] censorText empty data items:', { logId });
      return {
        ok: false,
        status: 'unavailable',
        message: '内容安全审核暂未完成，请稍后重试',
        logId,
      };
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        return {
          ok: false,
          status: 'unavailable',
          message: '内容安全审核暂未完成，请稍后重试',
          logId,
        };
      }
      if (typeof item.code === 'number' && item.code !== 0) {
        console.error('[content-safety] censorText item error:', {
          code: item.code,
          msg: item.msg,
          task_id: item.task_id,
          logId,
        });
        return {
          ok: false,
          status: 'unavailable',
          message: '内容安全审核暂未完成，请稍后重试',
          logId,
        };
      }
      const predicts = Array.isArray(item.predicts) ? item.predicts : [];
      const hitItem = predicts.find((p) => p?.hit === true);
      if (hitItem) {
        return {
          ok: false,
          status: 'rejected',
          message: '店名包含违规或风险内容，暂不支持展示，请修改后重试',
          logId,
        };
      }
    }

    this.markCachedSafe(cleanName);
    return {
      ok: true,
      status: 'passed',
      shopName: cleanName,
      message: '内容安全检测通过',
      logId,
    };
  }

  /**
   * 调用抖音开放域文字内容安全检测接口（censorText）校验自定义店名。
   */
  async censorShopName(
    rawShopName: unknown,
    options?: CallOptions,
    config?: { allowCache?: boolean },
  ): Promise<ShopNameCensorResult> {
    const clean = sanitizeShopName(rawShopName);
    if (!clean) {
      return {
        ok: false,
        status: 'invalid',
        message: '请输入 1~12 个字的店名',
      };
    }

    if (config?.allowCache && (clean === DEFAULT_SHOP_NAME || this.getCachedSafe(clean))) {
      return {
        ok: true,
        status: 'passed',
        shopName: clean,
        message: '内容安全检测通过',
      };
    }

    const appId = this.getAppId();
    if (!appId) {
      console.error('[content-safety] missing APP_ID for censorText');
      return {
        ok: false,
        status: 'unavailable',
        message: '内容安全审核暂未完成，请稍后重试',
      };
    }

    const params: TextCensorParams = {
      app_id: appId,
      content: [clean],
    };
    const resolvedOptions = await this.resolveCallOptions(options);

    try {
      const result = await censorText(params, resolvedOptions);
      console.log('censorText success', result);
      return this.evaluateCensorResponse(result, clean);
    } catch (error) {
      console.error('censorText fail', error);
      return {
        ok: false,
        status: 'unavailable',
        message: '内容安全审核暂未完成，请稍后重试',
      };
    }
  }

  /**
   * 排行榜写入兜底校验：非默认店名必须经过平台审核，未通过或审核异常时降级为默认安全店名。
   */
  async resolveSafeShopNameForRank(
    rawShopName: unknown,
    options?: CallOptions,
  ): Promise<string> {
    const clean = sanitizeShopName(rawShopName);
    if (!clean || clean === DEFAULT_SHOP_NAME) {
      return DEFAULT_SHOP_NAME;
    }
    const res = await this.censorShopName(clean, options, { allowCache: true });
    if (res.ok && res.status === 'passed' && res.shopName) {
      return res.shopName;
    }
    return DEFAULT_SHOP_NAME;
  }
}
