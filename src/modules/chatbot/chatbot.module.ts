import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiSetting } from '../ai-settings/ai-setting.entity';
import { AiSettingsModule } from '../ai-settings/ai-settings.module';
import { Article } from '../article/entities/article.entity';
import { LeadModule } from '../lead/lead.module';
import { Program } from '../program/entities/program.entity';
import { Project } from '../project/entities/project.entity';
import { Solution } from '../solution/entities/solution.entity';
import {
  ChatbotAdminController,
  ChatbotWebhookController,
} from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { ChatbotSettingsService } from './chatbot-settings.service';
import { KnowledgeService } from './knowledge.service';
import { ZaloService } from './zalo.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AiSetting, Solution, Project, Program, Article]),
    AiSettingsModule,
    LeadModule,
  ],
  controllers: [ChatbotWebhookController, ChatbotAdminController],
  providers: [
    ChatbotService,
    ChatbotSettingsService,
    KnowledgeService,
    ZaloService,
  ],
})
export class ChatbotModule {}
