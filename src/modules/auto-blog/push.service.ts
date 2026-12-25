import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { RedisService } from '../redis/redis.service';
import { PushSubscriptionDto } from './dto/push-subscription.dto';

const KEY = 'autoblog:push';
// Server sẽ gửi request tới endpoint này nên chỉ nhận dịch vụ push của trình duyệt
const PUSH_HOSTS =
  /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly redis: RedisService) {}

  publicKey(): string | null {
    return process.env.VAPID_PRIVATE_KEY
      ? (process.env.VAPID_PUBLIC_KEY ?? null)
      : null;
  }

  async subscribe(subscription: PushSubscriptionDto) {
    const { protocol, hostname } = new URL(subscription.endpoint);
    if (protocol !== 'https:' || !PUSH_HOSTS.test(hostname)) {
      throw new BadRequestException('Dịch vụ thông báo không được hỗ trợ');
    }
    await this.redis
      .getClient()
      .hset(KEY, subscription.endpoint, JSON.stringify(subscription));
    return { subscribed: true };
  }

  /** Lỗi gửi thông báo không được làm hỏng việc tạo nháp */
  async notify(title: string, body: string): Promise<void> {
    const publicKey = this.publicKey();
    if (!publicKey) return;
    try {
      const all = await this.redis.getClient().hgetall(KEY);
      const options = {
        vapidDetails: {
          subject: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
          publicKey,
          privateKey: process.env.VAPID_PRIVATE_KEY!,
        },
        timeout: 10000,
      };
      await Promise.all(
        Object.entries(all).map(async ([endpoint, raw]) => {
          try {
            await webpush.sendNotification(
              JSON.parse(raw) as webpush.PushSubscription,
              JSON.stringify({ title, body, url: '/blog' }),
              options,
            );
          } catch (err) {
            const status = (err as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await this.redis.getClient().hdel(KEY, endpoint);
            } else {
              this.logger.warn(`Gửi thông báo lỗi ${status ?? ''}`);
            }
          }
        }),
      );
    } catch (err) {
      this.logger.warn(`Không gửi được thông báo: ${(err as Error).message}`);
    }
  }
}
