import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ColorChallengeService } from '../color-challenge/color-challenge.service';
import type { CardData } from './card-data.types';

@Injectable()
export class CardDataService implements OnModuleInit {
  private cachedResponseKey = '';
  private cachedResponse: { success: boolean; data: string } | null = null;

  constructor(private readonly colorChallengeService: ColorChallengeService) {}

  onModuleInit(): void {
    // 启动时轻量预热当日卡面数据与序列化响应，避免首请求冷启动抖动
    this.buildDyCardResponse();
  }

  /**
   * 组装《30秒口红色感挑战》卡面全态 CardData（3 步极速试炼 + 预览段位）
   */
  buildCardData(_openId?: string, _delegateToken?: string): CardData {
    return this.colorChallengeService.buildDailyCardData();
  }

  buildDyCardResponse(openId?: string, delegateToken?: string): { success: boolean; data: string } {
    try {
      const cacheKey = this.colorChallengeService.getDailyCardCacheKey();
      if (this.cachedResponseKey === cacheKey && this.cachedResponse) {
        return this.cachedResponse;
      }
      const payload = this.buildCardData(openId, delegateToken);
      const response = {
        success: true,
        data: JSON.stringify(payload),
      };
      this.cachedResponseKey = cacheKey;
      this.cachedResponse = response;
      return response;
    } catch (error: unknown) {
      const errName = error instanceof Error ? error.name : 'UnknownError';
      console.error('[CardData] build failed:', errName);
      return {
        success: false,
        data: JSON.stringify({ error: '获取卡片数据失败' }),
      };
    }
  }
}
