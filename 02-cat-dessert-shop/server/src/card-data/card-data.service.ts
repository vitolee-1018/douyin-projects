import { Injectable } from '@nestjs/common';
import { CatDessertService } from '../cat-dessert/cat-dessert.service';
import type { CardData } from './card-data.types';

@Injectable()
export class CardDataService {
  constructor(private readonly catDessertService: CatDessertService) {}

  buildCardData(_openId?: string, _delegateToken?: string): CardData {
    return this.catDessertService.buildDailyCardData();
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
