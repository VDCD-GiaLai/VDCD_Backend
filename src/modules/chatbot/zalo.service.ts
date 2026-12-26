import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { RedisService } from '../redis/redis.service';
import { sameSecret } from './chatbot.service';
import {
  ChatbotConfig,
  ChatbotSettingsService,
} from './chatbot-settings.service';

export interface ZaloEvent {
  app_id?: string;
  event_name?: string;
  timestamp?: string;
  sender?: { id?: string };
  message?: {
    msg_id?: string;
    text?: string;
    attachments?: { payload?: { url?: string } }[];
  };
}

export interface OutboundEvent {
  id?: number;
  event?: string;
  private?: boolean;
  message_type?: string;
  content?: string;
  attachments?: { data_url?: string }[];
  account?: { id?: number };
  conversation?: {
    id?: number;
    contact_inbox?: { source_id?: string };
  };
}

interface Conversation {
  id: number;
}

/** Chữ ký của Zalo: sha256(appId + nguyên văn body + timestamp + OA secret) */
export const zaloSignature = (
  appId: string,
  rawBody: string,
  timestamp: string,
  oaSecret: string,
) =>
  `mac=${createHash('sha256')
    .update(appId + rawBody + timestamp + oaSecret)
    .digest('hex')}`;

/**
 * Cầu nối Zalo OA với hộp thư kiểu "API" của Chatwoot (Chatwoot không có kênh
 * Zalo). Tin khách vào qua API công khai, tin trả lời ra qua webhook của hộp thư
 */
@Injectable()
export class ZaloService {
  private readonly logger = new Logger(ZaloService.name);
  private readonly queues = new Map<string, Promise<void>>();
  private refreshing?: Promise<string>;

  constructor(
    private readonly settings: ChatbotSettingsService,
    private readonly redis: RedisService,
  ) {}

  async verify(
    header: unknown,
    rawBody: string,
    event: ZaloEvent,
  ): Promise<boolean> {
    const { zaloAppId, zaloOaSecret } = await this.settings.config();
    if (!zaloAppId || !zaloOaSecret) return false;
    return sameSecret(
      header,
      zaloSignature(zaloAppId, rawBody, String(event.timestamp), zaloOaSecret),
    );
  }

  /** Tin khách nhắn. Trả lời Zalo ngay, xử lý ở nền theo thứ tự từng khách */
  receive(event: ZaloEvent): Promise<void> {
    const user = event.sender?.id;
    if (
      !event.event_name?.startsWith('user_send_') ||
      !/^\d+$/.test(user ?? '')
    )
      return Promise.resolve();
    const id = user as string;
    const next = (this.queues.get(id) ?? Promise.resolve())
      .then(() => this.toChatwoot(id, event))
      .catch((error) => this.logger.error(`Tin Zalo vào: ${String(error)}`))
      .finally(() => {
        if (this.queues.get(id) === next) this.queues.delete(id);
      });
    this.queues.set(id, next);
    return next;
  }

  /** Tin nhân viên hoặc bot trả lời trong Chatwoot, gửi ra Zalo */
  async send(event: OutboundEvent): Promise<void> {
    const user = event.conversation?.contact_inbox?.source_id;
    if (
      event.event !== 'message_created' ||
      event.message_type !== 'outgoing' ||
      event.private ||
      !user
    )
      return;
    const text = [
      event.content,
      ...(event.attachments ?? []).map((file) => file.data_url),
    ]
      .filter(Boolean)
      .join('\n');
    if (!text || !(await this.once(`out:${event.id}`))) return;

    try {
      await this.deliver(user, text.slice(0, 2000));
    } catch (error) {
      this.logger.error(`Gửi Zalo lỗi: ${String(error)}`);
      // Báo cho nhân viên, nếu không họ tưởng khách đã nhận
      await this.note(
        event,
        `CHƯA gửi được tin này sang Zalo (${String(error)}). Zalo chỉ cho trả lời trong thời gian giới hạn sau tin cuối của khách.`,
      );
    }
  }

  private async toChatwoot(user: string, event: ZaloEvent) {
    const config = await this.settings.config();
    const message = event.message;
    if (!config.zaloInbox || !message) return;
    if (!(await this.once(`in:${message.msg_id}`))) return;

    const content =
      message.text ||
      [
        '[Khách gửi nội dung không phải chữ]',
        ...(message.attachments ?? []).map((file) => file.payload?.url),
      ]
        .filter(Boolean)
        .join('\n');
    const base = `/contacts/${user}`;
    // Tạo lại cùng source_id thì Chatwoot trả về liên hệ cũ
    await this.inbox(config, '/contacts', {
      source_id: user,
      name: `Khách Zalo ${user.slice(-4)}`,
    });
    const open = await this.inbox<Conversation[]>(
      config,
      `${base}/conversations`,
    );
    const conversation =
      open.sort((a, b) => b.id - a.id)[0] ??
      (await this.inbox<Conversation>(config, `${base}/conversations`, {}));
    await this.inbox(
      config,
      `${base}/conversations/${conversation.id}/messages`,
      {
        content: content.slice(0, 4000),
      },
    );
  }

  private async inbox<T>(
    config: ChatbotConfig,
    path: string,
    body?: object,
  ): Promise<T> {
    const res = await fetch(
      `${config.chatwootUrl}/public/api/v1/inboxes/${config.zaloInbox}${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`Chatwoot ${res.status}`);
    return (await res.json()) as T;
  }

  private async deliver(user: string, text: string) {
    const res = await fetch('https://openapi.zalo.me/v3.0/oa/message/cs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        access_token: await this.accessToken(),
      },
      body: JSON.stringify({
        recipient: { user_id: user },
        message: { text },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { error?: number; message?: string };
    // Zalo trả HTTP 200 cả khi lỗi, mã nằm trong body
    if (!res.ok || data.error !== 0) {
      throw new Error(
        `Zalo ${data.error ?? res.status}: ${data.message ?? ''}`,
      );
    }
  }

  private async accessToken(): Promise<string> {
    const cached = await this.settings.zaloAccessToken();
    if (cached) return cached;
    // Refresh token chỉ dùng được một lần, không được gọi song song
    this.refreshing ??= this.refresh().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async refresh(): Promise<string> {
    const config = await this.settings.config();
    const res = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        secret_key: config.zaloAppSecret,
      },
      body: new URLSearchParams({
        app_id: config.zaloAppId,
        refresh_token: config.zaloRefreshToken,
        grant_type: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: string;
      error_name?: string;
    };
    if (!data.access_token || !data.refresh_token) {
      throw new Error(
        `Không lấy được access token Zalo: ${data.error_name ?? res.status}`,
      );
    }
    await this.settings.saveZaloTokens(
      data.refresh_token,
      data.access_token,
      Number(data.expires_in) || 3600,
    );
    return data.access_token;
  }

  private async note(event: OutboundEvent, content: string) {
    const { chatwootUrl, botToken } = await this.settings.config();
    await fetch(
      `${chatwootUrl}/api/v1/accounts/${Number(event.account?.id)}/conversations/${Number(event.conversation?.id)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          api_access_token: botToken,
        },
        body: JSON.stringify({ content, private: true }),
        signal: AbortSignal.timeout(10_000),
      },
    ).catch((error) =>
      this.logger.error(`Không ghi chú được: ${String(error)}`),
    );
  }

  /** Zalo và Chatwoot đều có thể gửi lại cùng một tin */
  private async once(key: string): Promise<boolean> {
    return !!(await this.redis
      .getClient()
      .set(`chatbot:zalo:${key}`, '1', 'EX', 86400, 'NX'));
  }
}
