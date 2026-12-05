import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { AiReviewService, type AiReviewInput } from './ai-review.service';
import { ColorChallengeService, type SubmitRunInput } from './color-challenge.service';

interface RequestWithIp {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

function extractClientIp(req?: RequestWithIp): string | undefined {
  const xff = req?.headers?.['x-forwarded-for'];
  const rawXff = Array.isArray(xff) ? xff[0] : xff;
  const candidate = (rawXff ? rawXff.split(',')[0] : req?.ip || req?.socket?.remoteAddress || '').trim();
  const sanitized = candidate.replace(/[^a-zA-Z0-9.:_-]/g, '').slice(0, 64);
  return sanitized || undefined;
}

@Controller('api/color-challenge')
export class ColorChallengeController {
  constructor(
    private readonly challengeService: ColorChallengeService,
    private readonly aiReviewService: AiReviewService,
  ) {}

  @Post('run-submit')
  @HttpCode(200)
  submitRun(
    @Body() body: SubmitRunInput,
    @Headers('x-tt-openid') openId?: string,
    @Req() req?: RequestWithIp,
  ) {
    return this.challengeService.submitRun(body, openId, extractClientIp(req));
  }

  @Get('leaderboard')
  @HttpCode(200)
  getLeaderboard(
    @Query('boardKey') boardKey = 'daily',
    @Query('playerId') playerId = '',
    @Headers('x-tt-openid') openId?: string,
  ) {
    return this.challengeService.getLeaderboard(boardKey, openId || playerId);
  }

  @Post('ai-review')
  @HttpCode(200)
  async generateAiReview(
    @Body() body: AiReviewInput,
    @Headers('x-tt-openid') openId?: string,
    @Headers('x-dy-delegatetoken') delegateToken?: string,
    @Headers('x-tt-logid') logid?: string,
    @Req() req?: RequestWithIp,
  ) {
    return this.aiReviewService.generateEditorReview(
      body,
      openId,
      delegateToken,
      logid,
      extractClientIp(req),
    );
  }
}
