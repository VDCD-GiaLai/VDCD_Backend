import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Article } from '../article/entities/article.entity';
import { BlogEvent } from './blog-event.entity';
import { BlogEventController } from './blog-event.controller';
import { BlogStatsService } from './blog-stats.service';
import { AiSettingsModule } from '../ai-settings/ai-settings.module';
import { ArticleModule } from '../article/article.module';
import { UploadModule } from '../upload/upload.module';
import { ProjectModule } from '../project/project.module';
import { SolutionModule } from '../solution/solution.module';
import { AutoBlogController } from './auto-blog.controller';
import { AutoBlogService } from './auto-blog.service';
import { PushService } from './push.service';
import { RelatedService } from './related.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Article, BlogEvent]),
    AiSettingsModule,
    ArticleModule,
    ProjectModule,
    SolutionModule,
    UploadModule,
  ],
  providers: [AutoBlogService, BlogStatsService, PushService, RelatedService],
  controllers: [AutoBlogController, BlogEventController],
})
export class AutoBlogModule {}
