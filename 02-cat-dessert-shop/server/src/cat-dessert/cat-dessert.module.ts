import { Module } from '@nestjs/common';
import { CatDessertController } from './cat-dessert.controller';
import { CatDessertService } from './cat-dessert.service';
import { ContentSafetyService } from './content-safety.service';

@Module({
  controllers: [CatDessertController],
  providers: [CatDessertService, ContentSafetyService],
  exports: [CatDessertService, ContentSafetyService],
})
export class CatDessertModule {}
