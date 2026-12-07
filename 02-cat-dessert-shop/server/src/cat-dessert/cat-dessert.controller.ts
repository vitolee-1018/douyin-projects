import { Body, Controller, Get, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { CatDessertService } from './cat-dessert.service';

interface SubmitRankBody {
  board?: number;
  score?: number;
  shopName?: string;
  shopTitle?: string;
  cats?: number;
  dex?: number;
  clientId?: string;
}

@Controller('api/cat-dessert')
export class CatDessertController {
  constructor(private readonly catDessertService: CatDessertService) {}

  @Get('rank/list')
  @HttpCode(200)
  async getRankList(
    @Query('board') boardRaw?: string,
    @Query('clientId') clientId?: string,
    @Headers('x-tt-openid') openId?: string,
  ) {
    const board = Number(boardRaw) === 2 ? 2 : 1;
    const playerId = openId || clientId || undefined;
    return this.catDessertService.getLeaderboard(board, playerId);
  }

  @Post('rank/submit')
  @HttpCode(200)
  async submitRank(
    @Body() body: SubmitRankBody,
    @Headers('x-tt-openid') openId?: string,
  ) {
    const playerId = openId || body?.clientId || 'guest-bakery';
    return this.catDessertService.submitRank({
      playerId,
      board: Number(body?.board) === 2 ? 2 : 1,
      score: Number(body?.score) || 0,
      shopName: String(body?.shopName || '我的猫猫甜品屋'),
      shopTitle: String(body?.shopTitle || '见习烘焙师'),
      cats: Number(body?.cats) || 1,
      dex: Number(body?.dex) || 1,
    });
  }
}
