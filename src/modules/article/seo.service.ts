import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { Article } from './entities/article.entity';
import { SeoWidget } from './entities/seo-widget.entity';
import { composeSeoBlocks, SeoWidgetConfig } from './seo-widget';
import { ImportSeoDto } from './dto/seo.dto';
import { Solution } from '../solution/entities/solution.entity';
import { Program } from '../program/entities/program.entity';
import type {
  DocumentContent,
  WidgetItem,
} from '../../common/types/document-content.types';
import { validateDocumentContent } from '../../common/validators/document-content.validator';
import { htmlToSeoArticle } from '../../database/seeds/seo-html.util';

/** Bài SEO: chỉ vào được bằng link trực tiếp, không hiện trong danh sách công khai */
export const SEO_CATEGORY = 'SEO';
// Đẩy bài SEO xuống cuối danh sách admin, không chen vào thứ tự bài tin tức
const SEO_ORDER = 100000;
const UNSAFE_HTML =
  /<(script|iframe|object|embed)\b|<[^>]+\son\w+\s*=|javascript:/i;

const withImage = (url?: string | null) =>
  url && /^(https?:\/\/|\/)/.test(url) ? { imageUrl: url } : {};

@Injectable()
export class SeoService {
  constructor(private readonly dataSource: DataSource) {}

  /** Ghép widget của nhóm vào bài SEO; lỗi ở đây không được làm hỏng trang đọc bài */
  async compose<T extends Article>(article: T): Promise<T> {
    if (article.category !== SEO_CATEGORY || !article.tags) return article;
    const row = await this.dataSource
      .getRepository(SeoWidget)
      .findOne({ where: { tag: article.tags } });
    const content = article.content as DocumentContent;
    const items = row?.config.enabled
      ? await this.resolveItems(row.config)
      : [];
    return {
      ...article,
      content: {
        ...content,
        blocks: composeSeoBlocks(content.blocks, row?.config, items),
      },
    };
  }

  /** Lấy giải pháp, hoạt động và tin tức đang đăng theo cấu hình */
  async resolveItems(config: SeoWidgetConfig): Promise<WidgetItem[]> {
    const solutions = config.solutionSlugs.length
      ? await this.dataSource.getRepository(Solution).find({
          where: { slug: In(config.solutionSlugs), isPublished: true },
          select: { id: true, title: true, slug: true, thumbnail: true },
        })
      : [];
    const programs = config.programCount
      ? await this.dataSource.getRepository(Program).find({
          where: { isPublished: true },
          select: { id: true, title: true, slug: true, thumbnail: true },
          order: { publishedAt: 'DESC' },
          take: config.programCount,
        })
      : [];
    const news = config.newsCount
      ? await this.dataSource
          .getRepository(Article)
          .createQueryBuilder('a')
          .select(['a.id', 'a.title', 'a.slug', 'a.thumbnail', 'a.publishedAt'])
          .where('a.isPublished = true')
          .andWhere('a.category IS DISTINCT FROM :seo', { seo: SEO_CATEGORY })
          .orderBy('a.publishedAt', 'DESC', 'NULLS LAST')
          .take(config.newsCount)
          .getMany()
      : [];

    const link = (
      prefix: string,
      row: { title: string; slug: string; thumbnail?: string | null },
    ) => ({
      title: row.title,
      url: `${prefix}/${row.slug}`,
      ...withImage(row.thumbnail),
    });
    return [
      ...config.pinned.map((p) => ({
        title: p.title,
        url: p.url,
        ...withImage(p.imageUrl),
      })),
      ...solutions.map((s) => link('/solution', s)),
      ...programs.map((p) => link('/programs', p)),
      ...news.map((n) => link('/news', n)),
    ]
      .slice(0, 20)
      .map((item, i) => ({ id: `seo-group-${i}`, ...item }));
  }

  async listWidgets() {
    const rows = await this.dataSource.getRepository(SeoWidget).find();
    const counts: { tag: string; count: string }[] = await this.dataSource
      .getRepository(Article)
      .createQueryBuilder('a')
      .select('a.tags', 'tag')
      .addSelect('COUNT(*)', 'count')
      .where('a.category = :seo AND a.tags IS NOT NULL', { seo: SEO_CATEGORY })
      .groupBy('a.tags')
      .getRawMany();
    const tags = new Set([
      ...counts.map((c) => c.tag),
      ...rows.map((r) => r.tag),
    ]);
    return [...tags].sort().map((tag) => ({
      tag,
      articles: Number(counts.find((c) => c.tag === tag)?.count ?? 0),
      config: rows.find((r) => r.tag === tag)?.config ?? null,
    }));
  }

  async saveWidget(tag: string, config: SeoWidgetConfig) {
    await this.dataSource.getRepository(SeoWidget).save({ tag, config });
    return { tag, config };
  }

  /** Ảnh bìa đang dùng trong cùng nhóm, để bài mới luân phiên lại */
  async coverPool(tag: string): Promise<string[]> {
    const rows: { url: string }[] = await this.dataSource
      .getRepository(Article)
      .createQueryBuilder('a')
      .select('DISTINCT a.thumbnail', 'url')
      .where(
        'a.category = :seo AND a.tags = :tag AND a.thumbnail IS NOT NULL',
        {
          seo: SEO_CATEGORY,
          tag,
        },
      )
      .orderBy('url')
      .getRawMany();
    return rows.map((r) => r.url);
  }

  async importArticles({ tag, files, dryRun }: ImportSeoDto) {
    const repo = this.dataSource.getRepository(Article);
    const covers = await this.coverPool(tag);
    let next = await repo.count({
      where: { category: SEO_CATEGORY, tags: tag },
    });
    const seen = new Set<string>();
    const results: {
      name: string;
      slug?: string;
      title?: string;
      status: 'new' | 'exists' | 'error';
      message?: string;
    }[] = [];

    for (const { name, html } of files) {
      try {
        const parsed = htmlToSeoArticle(html, name);
        validateDocumentContent(parsed.content);
        // Chỉ xét phần được nhập; <script> dữ liệu cấu trúc ở ngoài <article> bị bỏ
        if (UNSAFE_HTML.test(JSON.stringify(parsed.content))) {
          throw new Error('Nội dung bài có mã script');
        }
        const found = { name, slug: parsed.slug, title: parsed.title };
        if (
          seen.has(parsed.slug) ||
          (await repo.exists({ where: { slug: parsed.slug } }))
        ) {
          results.push({ ...found, status: 'exists' });
          continue;
        }
        seen.add(parsed.slug);
        if (!dryRun) {
          await repo.save(
            repo.create({
              ...parsed,
              tags: tag,
              category: SEO_CATEGORY,
              thumbnail: covers.length ? covers[next % covers.length] : null,
              isPublished: true,
              publishedAt: new Date(),
              order: SEO_ORDER,
            }),
          );
          next++;
        }
        results.push({ ...found, status: 'new' });
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        results.push({
          name,
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  }
}
