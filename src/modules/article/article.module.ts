// src/modules/article/article.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Article } from './entities/article.entity';
import { ArticleService } from './article.service';
import { ArticleController } from './article.controller';
import { AdminArticleController } from './admin-article.controller';
import { SeoService } from './seo.service';
import { SeoWidget } from './entities/seo-widget.entity';
import { UploadModule } from '../upload/upload.module';

@Module({
  imports: [TypeOrmModule.forFeature([Article, SeoWidget]), UploadModule],
  providers: [ArticleService, SeoService],
  controllers: [ArticleController, AdminArticleController],
  exports: [ArticleService],
})
export class ArticleModule {}
