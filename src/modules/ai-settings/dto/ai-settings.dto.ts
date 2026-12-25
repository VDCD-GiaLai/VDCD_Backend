import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { SOURCE_NAMES } from '../../auto-blog/auto-blog.sources';

const API_KEY = /^[\w.-]+$/;
// Tên model đi vào URL gọi Google nên chỉ nhận ký tự an toàn
const MODEL = /^gemini-[a-z0-9.-]{1,60}$/;
// Ảnh bìa được server tải về nên chỉ cho ImageKit (chống SSRF)
const COVER_URL = /^https:\/\/ik\.imagekit\.io\/[\w\-./%]+$/;

/** Bỏ qua trường không gửi; chuỗi rỗng nghĩa là xóa, quay về mặc định */
const unlessEmpty = (_: unknown, value: unknown) =>
  value !== undefined && value !== '';

export class UpdateAiSettingsDto {
  @ValidateIf(unlessEmpty)
  @IsString()
  @Length(20, 200)
  @Matches(API_KEY, { message: 'API key chứa ký tự không hợp lệ' })
  apiKey?: string;

  @ValidateIf(unlessEmpty)
  @Matches(MODEL, { message: 'Tên model phải có dạng gemini-...' })
  model?: string;

  @ValidateIf(unlessEmpty)
  @Matches(MODEL, { message: 'Tên model dự phòng phải có dạng gemini-...' })
  fallbackModel?: string;

  @IsOptional()
  @IsBoolean()
  autoBlogEnabled?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  autoBlogCount?: number;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty({ message: 'Chọn ít nhất một nguồn tin' })
  @IsIn(SOURCE_NAMES, { each: true })
  autoBlogSources?: string[];

  @ValidateIf(unlessEmpty)
  @MaxLength(500)
  @Matches(COVER_URL, {
    message: 'Ảnh bìa phải là link https://ik.imagekit.io/',
  })
  autoBlogCoverUrl?: string;
}

export class TestAiKeyDto {
  @IsOptional()
  @IsString()
  @Length(20, 200)
  @Matches(API_KEY, { message: 'API key chứa ký tự không hợp lệ' })
  apiKey?: string;
}

export class SmartImportDto {
  @IsString()
  @Length(1, 1_000_000)
  content: string;

  @IsOptional()
  @IsIn(['html', 'text'])
  mode?: 'html' | 'text';
}
