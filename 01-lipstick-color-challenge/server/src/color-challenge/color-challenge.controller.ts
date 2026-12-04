import { Body, Controller, Get, Headers, HttpCode, Post, Query } from '@nestjs/common';
import { AiReviewService, type AiReviewInput } from './ai-review.service';
import { ColorChallengeService, type SubmitRunInput } from './color-challenge.service';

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
  ) {
    return this.challengeService.submitRun(body, openId);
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
  ) {
    return this.aiReviewService.generateEditorReview(body, openId, delegateToken, logid);
  }
}
