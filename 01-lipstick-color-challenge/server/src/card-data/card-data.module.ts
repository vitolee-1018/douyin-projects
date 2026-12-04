import { Module } from '@nestjs/common';
import { ColorChallengeModule } from '../color-challenge/color-challenge.module';
import { CardDataController } from './card-data.controller';
import { CardDataService } from './card-data.service';

@Module({
  imports: [ColorChallengeModule],
  controllers: [CardDataController],
  providers: [CardDataService],
  exports: [CardDataService],
})
export class CardDataModule {}
