import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AutoBlogService } from './auto-blog.service';
import { BlogStatsService } from './blog-stats.service';
import { PushSubscriptionDto } from './dto/push-subscription.dto';
import { PushService } from './push.service';

@ApiTags('Admin Articles')
@Controller('admin/articles')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class AutoBlogController {
  constructor(
    private readonly service: AutoBlogService,
    private readonly push: PushService,
    private readonly stats: BlogStatsService,
  ) {}

  @Get('auto-draft/push-key')
  @Roles('superadmin', 'editor')
  pushKey() {
    return { publicKey: this.push.publicKey() };
  }

  @Post('auto-draft/subscribe')
  @Roles('superadmin', 'editor')
  subscribe(@Body() dto: PushSubscriptionDto) {
    return this.push.subscribe(dto);
  }

  @Get('auto-draft/stats')
  @Roles('superadmin', 'editor')
  blogStats() {
    return this.stats.stats();
  }

  @Post('auto-draft')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Generate AI article drafts from official news feeds',
  })
  autoDraft() {
    return this.service.generateDrafts();
  }
}
