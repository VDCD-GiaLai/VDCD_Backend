import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const URL_RULE = /^(https?:\/\/|\/|mailto:|tel:)/;

export class SeoPinnedDto {
  @IsString() @IsNotEmpty() @MaxLength(255) title: string;
  @IsString() @Matches(URL_RULE) url: string;
  @IsOptional() @IsString() @Matches(URL_RULE) imageUrl?: string;
}

export class SeoWidgetConfigDto {
  @IsBoolean() enabled: boolean;
  @IsString() @MaxLength(120) kicker: string;
  @IsString() @MaxLength(200) title: string;
  @IsIn([
    'list',
    'grid',
    'spot',
    'steps',
    'cover',
    'slide',
    'compact',
    'zigzag',
  ])
  variant: 'grid';
  @IsInt() @Min(1) @Max(5) columns: number;
  @IsBoolean() showImage: boolean;
  @IsInt() @Min(5) @Max(90) position: number;
  @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) solutionSlugs: string[];
  @IsInt() @Min(0) @Max(6) programCount: number;
  @IsInt() @Min(0) @Max(9) newsCount: number;
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => SeoPinnedDto)
  pinned: SeoPinnedDto[];
}

export class SeoHtmlFileDto {
  @IsString() @IsNotEmpty() @MaxLength(255) name: string;
  @IsString() @MaxLength(90000) html: string;
}

export class ImportSeoDto {
  @IsString() @IsNotEmpty() @MaxLength(100) tag: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SeoHtmlFileDto)
  files: SeoHtmlFileDto[];
}
