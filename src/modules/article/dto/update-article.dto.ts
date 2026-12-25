import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CreateArticleDto } from './create-article.dto';

export class UpdateArticleDto extends PartialType(CreateArticleDto) {
  @ApiPropertyOptional({ description: 'Lý do từ chối; null để khôi phục' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectedReason?: string | null;
}
