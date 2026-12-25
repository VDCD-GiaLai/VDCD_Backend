import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AiSettingsService } from './ai-settings.service';
import {
  SmartImportDto,
  TestAiKeyDto,
  UpdateAiSettingsDto,
} from './dto/ai-settings.dto';

@ApiTags('Admin AI')
@Controller('admin/ai')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class AiSettingsController {
  constructor(private readonly service: AiSettingsService) {}

  @Get('settings')
  @Roles('superadmin')
  @Header('Cache-Control', 'no-store')
  view() {
    return this.service.view();
  }

  @Patch('settings')
  @Roles('superadmin')
  @Header('Cache-Control', 'no-store')
  update(@Body() dto: UpdateAiSettingsDto) {
    return this.service.update(dto);
  }

  @Post('test')
  @HttpCode(200)
  @Roles('superadmin')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  test(@Body() dto: TestAiKeyDto) {
    return this.service.test(dto.apiKey);
  }

  @Post('smart-import')
  @HttpCode(200)
  @Roles('superadmin', 'editor')
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  smartImport(@Body() dto: SmartImportDto) {
    return this.service.smartImport(dto);
  }
}
