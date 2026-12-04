import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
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
  submitRun(@Body() body: SubmitRunInput) {
    return this.challengeService.submitRun(body);
  }

  @Get('leaderboard')
  @HttpCode(200)
  getLeaderboard(
    @Query('boardKey') boardKey = 'daily',
    @Query('dateKey') dateKey = '',
    @Query('playerId') playerId = '',
  ) {
    return this.challengeService.getLeaderboard(boardKey, dateKey, playerId);
  }

  @Get('pk/:code')
  @HttpCode(200)
  getPkChallenge(@Param('code') code: string) {
    return this.challengeService.getPkChallenge(code);
  }

  @Post('ai-review')
  @HttpCode(200)
  async generateAiReview(
    @Body() body: AiReviewInput,
    @Headers('x-dy-delegatetoken') delegateToken?: string,
    @Headers('x-tt-logid') logid?: string,
  ) {
    return this.aiReviewService.generateEditorReview(body, delegateToken, logid);
  }
}
