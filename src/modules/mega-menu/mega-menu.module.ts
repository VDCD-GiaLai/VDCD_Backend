import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MegaMenu } from './entities/mega-menu.entity';
import { MegaMenuController } from './mega-menu.controller';
import { MegaMenuService } from './mega-menu.service';

@Module({
  imports: [TypeOrmModule.forFeature([MegaMenu])],
  controllers: [MegaMenuController],
  providers: [MegaMenuService],
  exports: [MegaMenuService],
})
export class MegaMenuModule {}
