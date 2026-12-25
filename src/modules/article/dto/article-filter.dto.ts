import { IsOptional, IsString, IsBoolean } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { Transform } from 'class-transformer';

export class ArticleFilterDto extends PaginationDto {
  @ApiPropertyOptional({
    example: 'chuyển đổi số',
    description:
      'Search articles by keyword (case-insensitive match on title, content, category, tags)',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: 'Tin tức',
    description: 'Filter articles by category name',
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    example: 'Blog',
    description: 'Admin list only: hide articles of this category',
  })
  @IsOptional()
  @IsString()
  excludeCategory?: string;

  @ApiPropertyOptional({
    example: 'vdcd',
    description: 'Filter articles by tag (case-insensitive substring match)',
  })
  @IsOptional()
  @IsString()
  tags?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Filter articles by publication status',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  isPublished?: boolean;
}
