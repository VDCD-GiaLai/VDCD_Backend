import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { Article } from '../article/entities/article.entity';
import { BLOG_CATEGORY } from '../article/article.service';
import { SOURCE_NAMES } from './auto-blog.sources';
import { BlogEvent, BlogEventType } from './blog-event.entity';

export const AI_DRAFT_TAG = 'AI soạn';
const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Nguồn được ghi ở đoạn "Nguồn tham khảo" cuối bài AI soạn */
export function sourceOf(content: unknown): string {
  const blocks = (content as { blocks?: { text?: unknown }[] } | null)?.blocks;
  for (const block of [...(blocks ?? [])].reverse()) {
    const text = typeof block.text === 'string' ? block.text : '';
    const name = SOURCE_NAMES.find((n) => text.startsWith(`${n}: "`));
    if (name) return name;
  }
  return 'Khác';
}

@Injectable()
export class BlogStatsService {
  constructor(
    @InjectRepository(Article) private readonly articles: Repository<Article>,
    @InjectRepository(BlogEvent) private readonly events: Repository<BlogEvent>,
  ) {}

  /** Chỉ ghi cho bài blog đã đăng, nên id bịa không tạo được dữ liệu */
  async record(articleId: string, type: BlogEventType) {
    const found = await this.articles.existsBy({
      id: articleId,
      category: BLOG_CATEGORY,
      isPublished: true,
    });
    if (found) await this.events.insert({ articleId, type });
  }

  async stats() {
    const since = new Date(Date.now() - DAYS * DAY_MS);
    // ponytail: gom số ở bộ nhớ, đủ cho vài trăm bài; nhiều hơn thì gom bằng SQL
    const posts = await this.articles.find({
      where: { category: BLOG_CATEGORY },
      select: {
        id: true,
        tags: true,
        content: true,
        isPublished: true,
        rejectedReason: true,
        createdAt: true,
      },
    });
    const ai = posts.filter((p) => p.tags?.includes(AI_DRAFT_TAG));
    const waiting = ai.filter((p) => !p.isPublished && !p.rejectedReason);
    const recent = ai.filter((p) => p.createdAt >= since);
    const events = posts.length
      ? await this.events.find({
          where: {
            articleId: In(posts.map((p) => p.id)),
            createdAt: MoreThanOrEqual(since),
          },
          select: { articleId: true, type: true },
        })
      : [];

    const count = (type: BlogEventType) =>
      events.filter((e) => e.type === type).length;
    const reasons = new Map<string, number>();
    for (const p of recent) {
      if (p.rejectedReason && !p.isPublished) {
        reasons.set(p.rejectedReason, (reasons.get(p.rejectedReason) ?? 0) + 1);
      }
    }

    const sourceByPost = new Map(ai.map((p) => [p.id, sourceOf(p.content)]));
    const sources = new Map<
      string,
      {
        name: string;
        drafted: number;
        published: number;
        rejected: number;
        views: number;
      }
    >();
    const row = (name: string) => {
      const current = sources.get(name) ?? {
        name,
        drafted: 0,
        published: 0,
        rejected: 0,
        views: 0,
      };
      sources.set(name, current);
      return current;
    };
    for (const p of recent) {
      const item = row(sourceByPost.get(p.id)!);
      item.drafted++;
      if (p.isPublished) item.published++;
      else if (p.rejectedReason) item.rejected++;
    }
    for (const e of events) {
      const name = sourceByPost.get(e.articleId);
      if (e.type === 'view' && name) row(name).views++;
    }

    return {
      days: DAYS,
      drafted: recent.length,
      published: recent.filter((p) => p.isPublished).length,
      rejected: recent.filter((p) => !p.isPublished && p.rejectedReason).length,
      waiting: waiting.length,
      oldestWaitingDays: waiting.length
        ? Math.floor(
            (Date.now() -
              Math.min(...waiting.map((p) => p.createdAt.getTime()))) /
              DAY_MS,
          )
        : 0,
      reasons: [...reasons]
        .map(([reason, total]) => ({ reason, total }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5),
      funnel: {
        views: count('view'),
        clicks: count('click'),
        contacts: count('contact'),
      },
      sources: [...sources.values()].sort((a, b) => b.drafted - a.drafted),
    };
  }
}
