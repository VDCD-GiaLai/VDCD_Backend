import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { In, Repository } from 'typeorm';
import { AiSetting } from '../ai-settings/ai-setting.entity';
import { decrypt, encrypt } from '../ai-settings/secret.util';
import { UpdateChatbotDto } from './chatbot.dto';

export const DEFAULT_TONE = `Xưng "em", gọi khách là "anh/chị". Thân thiện, lịch sự, như một nhân viên tư vấn thật.
Trả lời ngắn: tối đa 3 câu, không gạch đầu dòng dài.
Câu hỏi còn mơ hồ thì hỏi lại đúng 1 ý (khu vực, quy mô, mục đích).
Khi khách quan tâm một giải pháp, mời để lại số điện thoại để được gọi lại.`;

const KEYS = {
  enabled: 'chatbotEnabled',
  tone: 'chatbotTone',
  chatwootUrl: 'chatwootUrl',
  botToken: 'chatwootBotToken',
  secret: 'chatbotWebhookSecret',
} as const;
const ENCRYPTED: string[] = [KEYS.botToken, KEYS.secret];

export interface ChatbotConfig {
  enabled: boolean;
  tone: string;
  chatwootUrl: string;
  botToken: string;
  secret: string;
}

/** Lưu chung bảng ai_setting, token được mã hóa */
@Injectable()
export class ChatbotSettingsService {
  private readonly logger = new Logger(ChatbotSettingsService.name);

  constructor(
    @InjectRepository(AiSetting)
    private readonly repo: Repository<AiSetting>,
  ) {}

  async config(): Promise<ChatbotConfig> {
    const rows = await this.repo.findBy({ key: In(Object.values(KEYS)) });
    const db = new Map(rows.map((row) => [row.key, row.value]));
    const read = (key: string) => {
      const value = db.get(key);
      if (!value || !ENCRYPTED.includes(key)) return value ?? '';
      try {
        return decrypt(value);
      } catch {
        this.logger.warn(`Không giải mã được ${key}, cần nhập lại`);
        return '';
      }
    };
    return {
      enabled: read(KEYS.enabled) === 'true',
      tone: read(KEYS.tone) || DEFAULT_TONE,
      chatwootUrl: read(KEYS.chatwootUrl).replace(/\/+$/, ''),
      botToken: read(KEYS.botToken),
      secret: read(KEYS.secret),
    };
  }

  /** Bản cho superadmin: không trả token bot; khóa webhook cần để dán vào Chatwoot */
  async view() {
    let config = await this.config();
    if (!config.secret) {
      await this.save(KEYS.secret, randomBytes(24).toString('hex'));
      config = await this.config();
    }
    return {
      enabled: config.enabled,
      tone: config.tone,
      chatwootUrl: config.chatwootUrl,
      hasBotToken: !!config.botToken,
      webhookPath: `/api/v1/chatbot/webhook?token=${config.secret}`,
    };
  }

  async update(dto: UpdateChatbotDto) {
    for (const [field, value] of Object.entries(dto)) {
      if (value === undefined || value === null) continue;
      const key = KEYS[field as keyof UpdateChatbotDto];
      if (value === '') await this.repo.delete({ key });
      else await this.save(key, String(value));
    }
    return this.view();
  }

  private async save(key: string, value: string) {
    await this.repo.save({
      key,
      value: ENCRYPTED.includes(key) ? encrypt(value) : value,
    });
  }
}
