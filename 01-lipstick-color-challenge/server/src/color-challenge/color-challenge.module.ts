import { Module } from '@nestjs/common';
import { AiReviewService } from './ai-review.service';
import { ColorChallengeController } from './color-challenge.controller';
import { ColorChallengeService } from './color-challenge.service';

@Module({
  controllers: [ColorChallengeController],
  providers: [ColorChallengeService, AiReviewService],
  exports: [ColorChallengeService],
})
export class ColorChallengeModule {}
