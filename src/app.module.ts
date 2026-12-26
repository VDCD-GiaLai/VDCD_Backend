// src/app.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { WinstonModule } from 'nest-winston';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { validateEnv } from './config/validation';
import { loggerConfig } from './config/logger.config';
import appConfig from './config/app.config';
import dbConfig from './config/database.config';
import jwtConfig from './config/jwt.config';
import redisConfig from './config/redis.config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { RedisModule } from './modules/redis/redis.module';
import { AdminUserModule } from './modules/admin-user/admin-user.module';
import { ProjectModule } from './modules/project/project.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { SlideModule } from './modules/slide/slide.module';
import { ProvinceModule } from './modules/province/province.module';
import { PartnerModule } from './modules/partner/partner.module';
import { OperationFieldModule } from './modules/operation-field/operation-field.module';
import { ProgramModule } from './modules/program/program.module';
import { SolutionModule } from './modules/solution/solution.module';
import { ArticleModule } from './modules/article/article.module';
import { JobModule } from './modules/job/job.module';
import { MailModule } from './modules/mail/mail.module';
import { LeadModule } from './modules/lead/lead.module';
import { ContactModule } from './modules/contact/contact.module';
import { HealthModule } from './modules/health/health.module';
import imagekitConfig from './config/imagekit.config';
import googleDriveConfig from './config/google-drive.config';
import { UploadModule } from './modules/upload/upload.module';
import { CronjobModule } from './modules/cronjob/cronjob.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { SearchModule } from './modules/search/search.module';
import { PageBannerModule } from './modules/page-banner/page-banner.module';
import { SlideDetailBlogModule } from './modules/slide-detail-blog/slide-detail-blog.module';
import { MegaMenuModule } from './modules/mega-menu/mega-menu.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { AiSettingsModule } from './modules/ai-settings/ai-settings.module';
import { AutoBlogModule } from './modules/auto-blog/auto-blog.module';
import { ChatbotModule } from './modules/chatbot/chatbot.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      load: [
        appConfig,
        dbConfig,
        jwtConfig,
        redisConfig,
        imagekitConfig,
        googleDriveConfig,
      ],
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
    }),
    WinstonModule.forRoot(loggerConfig),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),
    ScheduleModule.forRoot(),
    DatabaseModule,
    RedisModule,
    AuthModule,
    AdminUserModule,
    ProjectModule,
    OrganizationModule,
    SlideModule,
    SlideDetailBlogModule,
    MegaMenuModule,
    PageBannerModule,
    ProvinceModule,
    PartnerModule,
    OperationFieldModule,
    ProgramModule,
    SolutionModule,
    ArticleModule,
    JobModule,
    MailModule,
    LeadModule,
    ContactModule,
    HealthModule,
    UploadModule,
    CronjobModule,
    DashboardModule,
    SearchModule,
    AuditLogModule,
    AutoBlogModule,
    AiSettingsModule,
    ChatbotModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
