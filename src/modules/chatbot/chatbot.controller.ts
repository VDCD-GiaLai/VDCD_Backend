import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AskChatbotDto, UpdateChatbotDto } from './chatbot.dto';
import { ChatbotService, sameSecret } from './chatbot.service';
import { ChatbotSettingsService } from './chatbot-settings.service';
import { ZaloService } from './zalo.service';
import type { OutboundEvent } from './zalo.service';

/** Chatwoot gọi vào đây. Xác thực bằng khóa bí mật trong đường dẫn */
@ApiExcludeController()
@Controller('chatbot')
export class ChatbotWebhookController {
  constructor(
    private readonly service: ChatbotService,
    private readonly settings: ChatbotSettingsService,
    private readonly zalo: ZaloService,
  ) {}

  /** Zalo gọi vào đây, xác thực bằng chữ ký trên nguyên văn body */
  @Post('zalo')
  @HttpCode(200)
  @SkipThrottle()
  async fromZalo(
    @Req() req: RawBodyRequest<Request>,
    @Body() event: Record<string, unknown>,
  ) {
    const valid = await this.zalo.verify(
      req.headers['x-zevent-signature'],
      req.rawBody?.toString('utf8') ?? '',
      event,
    );
    if (!valid) throw new UnauthorizedException();
    void this.zalo.receive(event);
    return { received: true };
  }

  /** Webhook của hộp thư API "Zalo" trong Chatwoot */
  @Post('zalo/outbound')
  @HttpCode(200)
  @SkipThrottle()
  async toZalo(
    @Query('token') token: string,
    @Body() event: Record<string, unknown>,
  ) {
    const { secret } = await this.settings.config();
    if (!sameSecret(token, secret)) throw new UnauthorizedException();
    void this.zalo.send(event as OutboundEvent).catch(() => undefined);
    return { received: true };
  }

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
