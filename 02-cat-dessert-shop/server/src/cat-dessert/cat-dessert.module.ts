import { Module } from '@nestjs/common';
import { CatDessertController } from './cat-dessert.controller';
import { CatDessertService } from './cat-dessert.service';

@Module({
  controllers: [CatDessertController],
  providers: [CatDessertService],
  exports: [CatDessertService],
})
export class CatDessertModule {}
