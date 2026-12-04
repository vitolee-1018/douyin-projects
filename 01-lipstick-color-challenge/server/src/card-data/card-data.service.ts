import { Injectable } from '@nestjs/common';
import { ColorChallengeService } from '../color-challenge/color-challenge.service';
import type { CardData } from './card-data.types';

@Injectable()
export class CardDataService {
  constructor(private readonly colorChallengeService: ColorChallengeService) {}

  /**
   * 组装《30秒口红色感挑战》卡面全态 CardData（3 步极速试炼 + 预览段位）
   */
  buildCardData(_openId?: string, _delegateToken?: string): CardData {
    return this.colorChallengeService.buildDailyCardData();
  }

  buildDyCardResponse(openId?: string, delegateToken?: string): { success: boolean; data: string } {
    try {
      const payload = this.buildCardData(openId, delegateToken);
      return {
        success: true,
        data: JSON.stringify(payload),
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '获取卡片数据失败';
      console.error('[CardData] build failed:', error);
      return {
        success: false,
        data: JSON.stringify({ error: message }),
      };
    }
  }
}
