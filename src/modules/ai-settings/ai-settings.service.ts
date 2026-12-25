import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SOURCE_NAMES } from '../auto-blog/auto-blog.sources';
import { AiSetting } from './ai-setting.entity';
import { UpdateAiSettingsDto, SmartImportDto } from './dto/ai-settings.dto';
import { decrypt, encrypt } from './secret.util';
import { SYSTEM_PROMPT } from './smart-import.prompt';

const RETRYABLE = [429, 500, 503];
const TIMEOUT_MS = 60000;
export const MISSING_KEY =
  'Chưa có API key Gemini. Vào Cấu hình hệ thống để nhập và lưu khóa.';

export interface AiConfig {
  apiKey: string;
  model: string;
  fallbackModel: string;
  autoBlogEnabled: boolean;
  autoBlogCount: number;
  autoBlogCoverUrl: string;
  autoBlogSources: string[];
}

@Injectable()
export class AiSettingsService {
  private readonly logger = new Logger(AiSettingsService.name);

  constructor(
    @InjectRepository(AiSetting)
    private readonly repo: Repository<AiSetting>,
  ) {}

  /** Giá trị trong DB, chưa có thì lấy env rồi mặc định. Chỉ dùng nội bộ */
  async config(): Promise<AiConfig> {
    const rows = await this.repo.find();
    const db = new Map(rows.map((row) => [row.key, row.value]));
    const pick = (key: keyof AiConfig, env: string, fallback = '') =>
      db.get(key) || process.env[env] || fallback;
    const count = Number(pick('autoBlogCount', 'AUTO_BLOG_COUNT')) || 1;
    return {
      apiKey:
        this.readKey(db.get('apiKey')) || process.env.GEMINI_API_KEY || '',
      model: pick('model', 'GEMINI_MODEL', 'gemini-3.8-flash'),
      fallbackModel: pick(
        'fallbackModel',
        'GEMINI_FALLBACK_MODEL',
        'gemini-3.5-flash-lite',
      ),
      autoBlogEnabled: pick('autoBlogEnabled', 'AUTO_BLOG_ENABLED') === 'true',
      autoBlogCount: Math.min(Math.max(Math.trunc(count), 1), 3),
      autoBlogCoverUrl: pick('autoBlogCoverUrl', 'AUTO_BLOG_COVER_URL'),
      autoBlogSources: db.get('autoBlogSources')?.split(',') ?? SOURCE_NAMES,
    };
  }

  /** Bản trả về trình duyệt: không bao giờ chứa khóa */
  async view() {
    const { apiKey, ...rest } = await this.config();
    return {
      ...rest,
      hasApiKey: !!apiKey,
      apiKeyHint: apiKey ? `••••${apiKey.slice(-4)}` : '',
      availableSources: SOURCE_NAMES,
    };
  }

  async update(dto: UpdateAiSettingsDto) {
    for (const [key, value] of Object.entries(dto)) {
      if (value === undefined || value === null) continue;
      if (value === '') {
        await this.repo.delete({ key });
        continue;
      }
      await this.repo.save({
        key,
        value: key === 'apiKey' ? encrypt(String(value)) : String(value),
      });
    }
    return this.view();
  }

  async test(typedKey?: string) {
    const res = await this.generate(
      {
        contents: [{ parts: [{ text: 'ping' }] }],
        generationConfig: { maxOutputTokens: 5 },
      },
      typedKey,
    );
    if (res.ok) return { success: true };
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return {
      success: false,
      error: `Google API báo lỗi: ${body?.error?.message ?? res.status}`,
    };
  }

  /**
   * Quá tải thì thử lại một lần. Hết hạn mức (429) hoặc không phản hồi thì
   * chuyển ngay sang model dự phòng
   */
  async generate(body: object, typedKey?: string): Promise<Response> {
    const config = await this.config();
    const apiKey = typedKey || config.apiKey;
    if (!apiKey) throw new ServiceUnavailableException(MISSING_KEY);
    let res: Response | undefined;
    for (const model of [config.model, config.fallbackModel]) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(TIMEOUT_MS),
            },
          );
        } catch {
          this.logger.warn(`Gemini ${model} không phản hồi`);
          break;
        }
        if (!RETRYABLE.includes(res.status)) return res;
        this.logger.warn(`Gemini ${model} trả ${res.status}`);
        if (res.status === 429 || attempt === 2) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    if (!res) {
      throw new ServiceUnavailableException(
        'Gemini không phản hồi. Vui lòng thử lại sau.',
      );
    }
    return res;
  }

  async smartImport({ content, mode }: SmartImportDto) {
    const source =
      mode === 'html'
        ? 'Chuyển đổi nội dung HTML sau thành JSON array các blocks. Đây là nội dung paste từ Word/Google Docs:'
        : 'Chuyển đổi nội dung văn bản sau thành JSON array các blocks. Phân tích cấu trúc tự động:';
    const res = await this.generate({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ parts: [{ text: `${source}\n\n${content}` }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
      },
    });
    if (!res.ok) {
      this.logger.warn(`Smart Import: Gemini ${res.status}`);
      throw new BadGatewayException(`Gemini API lỗi: ${res.status}`);
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    let blocks: unknown;
    try {
      blocks = JSON.parse(
        text
          .replace(/^```json?\s*/i, '')
          .replace(/```\s*$/, '')
          .trim(),
      );
    } catch {
      throw new BadGatewayException('Không đọc được kết quả từ AI. Thử lại.');
    }
    return { blocks: Array.isArray(blocks) ? blocks : [blocks] };
  }

  private readKey(stored?: string): string {
    if (!stored) return '';
    try {
      return decrypt(stored);
    } catch {
      this.logger.warn('Không giải mã được API key đã lưu, cần nhập lại');
      return '';
    }
  }
}
