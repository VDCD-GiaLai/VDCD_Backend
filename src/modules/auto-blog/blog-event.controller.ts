import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BlogStatsService } from './blog-stats.service';
import { BlogEventDto } from './dto/blog-event.dto';

@ApiTags('Blog')
@Controller('blog-events')
export class BlogEventController {
  constructor(private readonly stats: BlogStatsService) {}

  @Post()
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Đếm lượt đọc, bấm liên kết, liên hệ từ bài blog' })
  record(@Body() dto: BlogEventDto) {
    return this.stats.record(dto.articleId, dto.type);
  }
}
