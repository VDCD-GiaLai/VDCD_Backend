import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AskChatbotDto, UpdateChatbotDto } from './chatbot.dto';
import { ChatbotService, sameSecret } from './chatbot.service';
import type { ChatwootEvent } from './chatbot.service';
import { ChatbotSettingsService } from './chatbot-settings.service';

/** Chatwoot gọi vào đây. Xác thực bằng khóa bí mật trong đường dẫn */
@ApiExcludeController()
@Controller('chatbot')
export class ChatbotWebhookController {
  constructor(
    private readonly service: ChatbotService,
    private readonly settings: ChatbotSettingsService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  // Mọi tin đến từ một IP của Chatwoot; giới hạn theo cuộc chat nằm trong service
  @SkipThrottle()
  async webhook(
    @Query('token') token: string,
    @Body() event: Record<string, unknown>,
  ) {
    const { secret } = await this.settings.config();
    if (!sameSecret(token, secret)) throw new UnauthorizedException();
    void this.service.accept(event);
    return { received: true };
  }
}

@ApiTags('Admin Chatbot')
@Controller('admin/chatbot')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('superadmin')
@ApiBearerAuth()
export class ChatbotAdminController {
  constructor(
    private readonly service: ChatbotService,
    private readonly settings: ChatbotSettingsService,
  ) {}

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  view() {
    return this.settings.view();
  }

  @Patch('settings')
  @Header('Cache-Control', 'no-store')
  update(@Body() dto: UpdateChatbotDto) {
    return this.settings.update(dto);
  }

  @Post('ask')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  ask(@Body() dto: AskChatbotDto) {
    return this.service.ask(dto.question, dto.history);
  }
}
