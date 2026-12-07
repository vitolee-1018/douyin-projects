import { Module } from '@nestjs/common';
import { CatDessertModule } from '../cat-dessert/cat-dessert.module';
import { CardDataController } from './card-data.controller';
import { CardDataService } from './card-data.service';

@Module({
  imports: [CatDessertModule],
  controllers: [CardDataController],
  providers: [CardDataService],
  exports: [CardDataService],
})
export class CardDataModule {}
