import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Bỏ qua trường không gửi; chuỗi rỗng nghĩa là xóa */
const unlessEmpty = (_: unknown, value: unknown) =>
  value !== undefined && value !== '';

export class UpdateChatbotDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  tone?: string;

  @ValidateIf(unlessEmpty)
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  chatwootUrl?: string;

  @ValidateIf(unlessEmpty)
  @Matches(/^[\w-]{10,200}$/, { message: 'Token bot không hợp lệ' })
  botToken?: string;
}

export class ChatTurnDto {
  @IsIn(['user', 'model'])
  role: 'user' | 'model';

  @IsString()
  @MaxLength(2000)
  text: string;
}

export class AskChatbotDto {
  @IsString()
  @Length(1, 1000)
  question: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  history?: ChatTurnDto[];
}
