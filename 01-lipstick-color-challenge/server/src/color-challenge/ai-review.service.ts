/**
 * 抖音内置 AI 平台文本大模型服务（时尚主编毒舌色感诊断）
 * 遵循 douyin-interest-card-llm 官方规范：
 * - 使用 @open-dy/ai_coding_sdk/ai_platform_llm 的 AIPlatformLLMClient
 * - 固定文本兜底模型：model_tenant="all", model_key="doubao-seed-2.0-lite-260215"
 * - API 鉴权由抖音平台托管注入（DEV 透传 x-dy-delegatetoken，线上云调用自动注入，严禁硬编码 Key）
 */
import { Injectable } from '@nestjs/common';
import {
  AIPlatformLLMClient,
  type GenerateRequest,
  type GenerateResponseData,
  type AIPlatformOpenAPIResponse,
} from '@open-dy/ai_coding_sdk/ai_platform_llm';
import type { MistakeItem } from './core/types';

const FALLBACK_MODEL_TENANT = 'all';
const FALLBACK_MODEL_KEY = 'doubao-seed-2.0-lite-260215';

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
  score: number;
  tierName: string;
  correctCount: number;
  maxCombo: number;
  avgReact: string;
  modeLabel: string;
  mistakes: MistakeItem[];
}

@Injectable()
export class AiReviewService {
  async generateEditorReview(
    input: AiReviewInput,
    delegateToken?: string,
    logid?: string,
  ): Promise<{ ok: boolean; review?: string; source: 'ai' | 'fallback' }> {
    const mistakesSummary =
      Array.isArray(input.mistakes) && input.mistakes.length > 0
        ? input.mistakes
            .slice(0, 3)
            .map((m) => m.label)
            .join('；')
        : '本局零失误';

    const prompt = [
      '你是一位幽默犀利但不冒犯人的时尚杂志美妆主编，正在点评玩家刚结束的《30秒口红色感挑战》战绩。',
      `玩家数据：模式=${input.modeLabel}，得分=${input.score}分，段位=${input.tierName}，答对=${input.correctCount}题，最高连击=${input.maxCombo}x，平均反应=${input.avgReact}秒，失误记录=${mistakesSummary}。`,
      '要求：',
      '1. 输出 1 段 45~65 字中文点评，结合玩家具体的失误色号或连击表现给出既扎心又好玩的评价，并附一句口红审美小建议；',
      '2. 禁止出现任何具体商业品牌名、价格、购买引导或外部链接；',
      '3. 直接输出纯文本点评，不要加引号、标题或列表符号。',
    ].join('\n');

    try {
      const client = new AIPlatformLLMClient({
        accessToken: delegateToken,
        defaultHeaders: logid ? { 'x-tt-logid': logid } : undefined,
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
      const text = extractGeneratedText(response);
      if (text) {
        return { ok: true, review: text.slice(0, 120), source: 'ai' };
      }
      return { ok: false, source: 'fallback' };
    } catch (err) {
      console.error('[AiReviewService] generate failed (fallback to static quote):', err);
      return { ok: false, source: 'fallback' };
    }
  }
}
