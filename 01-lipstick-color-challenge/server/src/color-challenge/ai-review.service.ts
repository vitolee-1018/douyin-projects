/**
 * 抖音内置 AI 平台文本大模型服务（时尚主编毒舌色感诊断）
 * 安全与稳定性加固：
 * - 全部入参纳入 try/catch，空 Body 静默回退不抛 500
 * - 严格防 Prompt 注入：段位与失误色名全部由服务端从合法白名单反查重构，严禁拼接原始用户输入字符串
 * - 显式 timeoutMs: 8000，仅 DEV 透传 delegateToken，单用户每分钟限流 6 次
 * - 错误日志脱敏，仅打印 name/code/message，严禁输出完整错误对象与凭证头
 */
import { Injectable } from '@nestjs/common';
import {
  AIPlatformLLMClient,
  type GenerateRequest,
  type GenerateResponseData,
  type AIPlatformOpenAPIResponse,
} from '@open-dy/ai_coding_sdk/ai_platform_llm';
import { getRankTier, getShadeById, type MistakeItem } from './core';

const FALLBACK_MODEL_TENANT = 'all';
const FALLBACK_MODEL_KEY = 'doubao-seed-2.0-lite-260215';
const ALLOWED_MODE_LABELS = new Set<string>([
  '无尽试炼',
  '今日同题赛',
  '同题PK',
  '番茄橘棕专场',
  '复古正红专场',
  '玫瑰豆沙专场',
  '乌龙奶茶专场',
  '浆果梅子专场',
  '樱花西柚专场',
]);
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_CALLS = 6;
const RATE_LIMIT_ANON_MAX_CALLS = 30;
const MAX_RATE_BUCKETS = 1000;
const SAFE_LOGID_RE = /^[a-zA-Z0-9._-]{1,128}$/;

function sanitizeAiReviewText(raw: string): string {
  const cleaned = raw
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[「"“'《\s]+|[」"”'》\s]+$/g, '')
    .trim();
  if (cleaned.length <= 120) return cleaned;
  const sliced = cleaned.slice(0, 120);
  const lastStop = Math.max(sliced.lastIndexOf('。'), sliced.lastIndexOf('！'), sliced.lastIndexOf('？'));
  return lastStop >= 24 ? sliced.slice(0, lastStop + 1) : sliced;
}

function extractGeneratedText(response: AIPlatformOpenAPIResponse<GenerateResponseData>): string {
  if (!response || response.err_no !== 0 || !response.data) {
    throw new Error(response?.err_msg || 'ai_platform_gateway_error');
  }
  const msg = response.data.Message;
  if (!msg) return '';
  if (typeof msg.Content === 'string' && msg.Content.trim()) {
    return msg.Content.trim();
  }
  if (Array.isArray(msg.Parts)) {
    const joined = msg.Parts.map((part) => (typeof part?.Text === 'string' ? part.Text : '')).join('');
    if (joined.trim()) return joined.trim();
  }
  return '';
}

export interface AiReviewInput {
  score?: number;
  correctCount?: number;
  maxCombo?: number;
  avgReact?: string;
  modeLabel?: string;
  mistakes?: MistakeItem[];
}

@Injectable()
export class AiReviewService {
  private readonly rateBuckets = new Map<string, number[]>();

  private checkRateLimit(callerKey: string, maxCalls: number): boolean {
    const now = Date.now();
    if (this.rateBuckets.size >= MAX_RATE_BUCKETS && !this.rateBuckets.has(callerKey)) {
      for (const [key, stamps] of this.rateBuckets.entries()) {
        if (stamps.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
          this.rateBuckets.delete(key);
        }
      }
      if (this.rateBuckets.size >= MAX_RATE_BUCKETS) {
        const oldestKey = this.rateBuckets.keys().next().value;
        if (oldestKey) this.rateBuckets.delete(oldestKey);
      }
    }
    const prev = this.rateBuckets.get(callerKey) || [];
    const recent = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (recent.length >= maxCalls) {
      this.rateBuckets.set(callerKey, recent);
      return false;
    }
    recent.push(now);
    this.rateBuckets.set(callerKey, recent);
    return true;
  }

  async generateEditorReview(
    input: AiReviewInput | undefined,
    openId?: string,
    delegateToken?: string,
    logid?: string,
    clientIp?: string,
  ): Promise<{ ok: boolean; review?: string; source: 'ai' | 'fallback' }> {
    try {
      if (!input || typeof input !== 'object') {
        return { ok: false, source: 'fallback' };
      }

      const callerKey = String(openId || clientIp || 'anon').slice(0, 64);
      const maxCalls = callerKey === 'anon' ? RATE_LIMIT_ANON_MAX_CALLS : RATE_LIMIT_MAX_CALLS;
      if (!this.checkRateLimit(callerKey, maxCalls)) {
        return { ok: false, source: 'fallback' };
      }

      const score = Math.max(0, Math.min(60000, Math.round(Number(input.score) || 0)));
      const correctCount = Math.max(0, Math.min(120, Math.round(Number(input.correctCount) || 0)));
      const maxCombo = Math.max(0, Math.min(120, Math.round(Number(input.maxCombo) || 0)));
      const reactNum = Math.max(0, Math.min(30, Number(input.avgReact) || 0));
      const avgReact = reactNum.toFixed(2);
      const tierName = getRankTier(score).name;
      const modeLabel =
        typeof input.modeLabel === 'string' && ALLOWED_MODE_LABELS.has(input.modeLabel)
          ? input.modeLabel
          : '30s 试炼';

      // 仅通过合法 shadeId 反查色名重构失误描述，彻底阻断 Prompt 注入
      const safeMistakeParts: string[] = [];
      if (Array.isArray(input.mistakes)) {
        for (const m of input.mistakes.slice(0, 3)) {
          const targetShade = m?.shadeId ? getShadeById(String(m.shadeId)) : undefined;
          if (!targetShade) continue;
          const pickedShade = m?.pickedShadeId ? getShadeById(String(m.pickedShadeId)) : undefined;
          if (pickedShade) {
            safeMistakeParts.push(`把「${targetShade.name}」误认成「${pickedShade.name}」`);
          } else {
            safeMistakeParts.push(`在「${targetShade.name}」姐妹色矩阵失误`);
          }
        }
      }
      const mistakesSummary = safeMistakeParts.length > 0 ? safeMistakeParts.join('；') : '本局零失误';

      const prompt = [
        '你是一位幽默犀利但不冒犯人的时尚杂志美妆主编，正在点评玩家刚结束的《30秒口红色感挑战》战绩。',
        `玩家数据：模式=${modeLabel}，得分=${score}分，段位=${tierName}，答对=${correctCount}题，最高连击=${maxCombo}x，平均反应=${avgReact}秒，失误记录=${mistakesSummary}。`,
        '要求：',
        '1. 输出 1 段 45~65 字中文点评，结合玩家具体的失误色号或连击表现给出既扎心又好玩的评价，并附一句口红审美小建议；',
        '2. 禁止出现任何具体商业品牌名、价格、购买引导或外部链接；',
        '3. 直接输出纯文本点评，不要加引号、标题或列表符号。',
      ].join('\n');

      const isDev = process.env.APP_ENV === 'DEV';
      const safeLogid = typeof logid === 'string' && SAFE_LOGID_RE.test(logid) ? logid : undefined;
      const client = new AIPlatformLLMClient({
        accessToken: isDev ? delegateToken : undefined,
        timeoutMs: 8000,
        defaultHeaders: safeLogid ? { 'x-tt-logid': safeLogid } : undefined,
      });

      const req: GenerateRequest = {
        ModelTenant: FALLBACK_MODEL_TENANT,
        ModelKey: FALLBACK_MODEL_KEY,
        Source: 1,
        Messages: [{ Role: 'user', Content: prompt }],
        Params: {
          Temperature: 0.8,
          MaxTokens: 140,
        },
      };

      const response = await client.generate(req);
      const text = sanitizeAiReviewText(extractGeneratedText(response));
      if (text) {
        return { ok: true, review: text, source: 'ai' };
      }
      return { ok: false, source: 'fallback' };
    } catch (err: unknown) {
      const safeErr =
        err instanceof Error
          ? { name: err.name, message: err.message.slice(0, 120) }
          : { name: 'UnknownError' };
      console.error('[AiReviewService] generate failed (fallback):', JSON.stringify(safeErr));
      return { ok: false, source: 'fallback' };
    }
  }
}
