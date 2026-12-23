// src/modules/article/article.service.ts
import {
  Injectable,
  OnModuleInit,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import slugify from 'slugify';
import { Article } from './entities/article.entity';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { ArticleFilterDto } from './dto/article-filter.dto';
import { UploadService } from '../upload/upload.service';
import {
  validateDocumentContent,
  extractImageFileIds,
} from '../../common/validators/document-content.validator';
import { DocumentContent } from '../../common/types/document-content.types';
import { SeoService, SEO_CATEGORY } from './seo.service';

function extractSidebarConfig(
  content: any,
): Record<string, unknown> | undefined {
  if (!content) return undefined;
  if (typeof content === 'string') {
    try {
      const parsed = JSON.parse(content);
      return parsed?.sidebarConfig;
    } catch {
      return undefined;
    }
  }
  return content?.sidebarConfig;
}

export { SEO_CATEGORY };

@Injectable()
export class ArticleService implements OnModuleInit {
  private readonly logger = new Logger(ArticleService.name);
  private orderColumnEnsured = false;

  constructor(
    @InjectRepository(Article) private repo: Repository<Article>,
    private readonly uploadService: UploadService,
    private readonly dataSource: DataSource,
    private readonly seo: SeoService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureOrderColumn();
  }

  /**
   * Self-healing schema check: ensures `"article"."order"` column exists in PostgreSQL
   * even when TypeORM `synchronize: false` is used and manual migrations haven't been triggered.
   * Also initializes default chronological order and strips trailing slashes from legacy slugs.
   */
  private async ensureOrderColumn(): Promise<void> {
    if (this.orderColumnEnsured || !this.dataSource?.query) return;
    try {
      await this.dataSource.query(
        `ALTER TABLE "article" ADD COLUMN IF NOT EXISTS "order" integer NOT NULL DEFAULT 0`,
      );
      await this.dataSource.query(`
        WITH ranked AS (
          SELECT id, ROW_NUMBER() OVER (ORDER BY COALESCE("published_at", "created_at") DESC) as rn
          FROM "article"
        )
        UPDATE "article" a
        SET "order" = ranked.rn
        FROM ranked
        WHERE a.id = ranked.id AND a."order" = 0
      `);
      await this.dataSource.query(`
        UPDATE "article"
        SET "slug" = TRIM(BOTH '/' FROM TRIM("slug"))
        WHERE "slug" LIKE '/%' OR "slug" LIKE '%/'
      `);
      await this.dataSource.query(
        `CREATE INDEX IF NOT EXISTS "idx_article_order" ON "article" ("order" ASC, "created_at" DESC)`,
      );
      this.orderColumnEnsured = true;
      this.logger.log('Verified article.order column and slug normalization');
    } catch (err) {
      this.logger.warn('Could not auto-ensure article.order column', err);
    }
  }

  private sanitizeSlug(raw?: string | null): string {
    if (!raw) return '';
    return raw.trim().replace(/^\/+|\/+$/g, '');
  }

  private async makeSlug(title: string, excludeId?: string): Promise<string> {
    let slug = slugify(title, { lower: true, locale: 'vi', strict: true });
    const existing = await this.repo.findOne({ where: { slug } });
    if (existing && existing.id !== excludeId) {
      slug = `${slug}-${Date.now()}`;
    }
    return slug;
  }

  /**
   * Delete a list of image fileIds from ImageKit (fire-and-forget).
   */
  private cleanupImages(fileIds: string[]): void {
    for (const fileId of fileIds) {
      this.uploadService
        .deleteFile(fileId)
        .catch((err) =>
          this.logger.warn(`Failed to delete article image: ${fileId}`, err),
        );
    }
  }

  /**
   * Public list — paginated, filtered, excludes heavy `content` jsonb for performance.
   */
  async findAll(dto: ArticleFilterDto) {
    if (!this.orderColumnEnsured) {
      await this.ensureOrderColumn();
    }
    const { page = 1, limit = 10, category, tags, search } = dto;
    const buildQb = (includeOrder: boolean) => {
      const selectFields = [
        'a.id',
        'a.title',
        'a.subtitle',
        'a.slug',
        'a.excerpt',
        'a.thumbnail',
        'a.category',
        'a.tags',
        ...(includeOrder ? ['a.order'] : []),
        'a.isPublished',
        'a.publishedAt',
        'a.createdAt',
        'a.updatedAt',
      ];
      const qb = this.repo
        .createQueryBuilder('a')
        .select(selectFields)
        .where('a.is_published = true')
        .andWhere('a.category IS DISTINCT FROM :seo', { seo: SEO_CATEGORY });

      if (category) {
        qb.andWhere('a.category ILIKE :category', {
          category: `%${category}%`,
        });
      }
      if (tags) {
        qb.andWhere('a.tags ILIKE :tags', { tags: `%${tags}%` });
      }
      if (search) {
        qb.andWhere(
          '(a.title ILIKE :search OR a.category ILIKE :search OR a.tags ILIKE :search OR a.content::text ILIKE :search)',
          { search: `%${search}%` },
        );
      }

      if (includeOrder) {
        qb.orderBy('a.order', 'ASC');
        if (typeof qb.addOrderBy === 'function') {
          qb.addOrderBy('a.published_at', 'DESC');
        }
      } else {
        qb.orderBy('a.published_at', 'DESC');
      }
      qb.skip((page - 1) * limit).take(limit);
      return qb;
    };

    let rawData: Article[];
    let total: number;
    try {
      [rawData, total] = await buildQb(true).getManyAndCount();
    } catch (err: any) {
      if (String(err?.message || '').includes('order')) {
        await this.ensureOrderColumn();
        try {
          [rawData, total] = await buildQb(true).getManyAndCount();
        } catch {
          [rawData, total] = await buildQb(false).getManyAndCount();
        }
      } else {
        throw err;
      }
    }

    const data = rawData.map((item) => {
      if (item.slug) {
        item.slug = this.sanitizeSlug(item.slug) || item.slug;
      }
      return item;
    });
    return {
      data,
      items: data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Link của toàn bộ bài SEO đã xuất bản (dùng cho sitemap và trang admin).
   */
  findSeoLinks() {
    return this.repo.find({
      where: { category: SEO_CATEGORY, isPublished: true },
      select: {
        id: true,
        title: true,
        slug: true,
        tags: true,
        updatedAt: true,
      },
      order: { tags: 'ASC', slug: 'ASC' },
    });
  }

  /**
   * Admin list — paginated, filtered, includes relations, and includes full `content` jsonb for editor.
   */
  async findAllAdmin(dto: ArticleFilterDto) {
    if (!this.orderColumnEnsured) {
      await this.ensureOrderColumn();
    }
    const { page = 1, limit = 10, category, tags, isPublished, search } = dto;
    const buildQb = (includeOrder: boolean) => {
      const selectFields = [
        'a.id',
        'a.title',
        'a.subtitle',
        'a.slug',
        'a.excerpt',
        'a.thumbnail',
        'a.thumbnailFileId',
        'a.category',
        'a.tags',
        'a.content',
        'a.metaTitle',
        'a.metaDescription',
        ...(includeOrder ? ['a.order'] : []),
        'a.isPublished',
        'a.publishedAt',
        'a.createdAt',
        'a.updatedAt',
      ];
      const qb = this.repo
        .createQueryBuilder('a')
        .select(selectFields)
        .leftJoinAndSelect('a.project', 'project')
        .leftJoinAndSelect('a.program', 'program')
        .leftJoinAndSelect('a.solution', 'solution');

      if (category) {
        qb.andWhere('a.category ILIKE :category', {
          category: `%${category}%`,
        });
      }
      if (tags) {
        qb.andWhere('a.tags ILIKE :tags', { tags: `%${tags}%` });
      }
      if (isPublished !== undefined) {
        qb.andWhere('a.is_published = :isPublished', { isPublished });
      }
      if (search) {
        qb.andWhere(
          '(a.title ILIKE :search OR a.category ILIKE :search OR a.tags ILIKE :search OR a.content::text ILIKE :search)',
          { search: `%${search}%` },
        );
      }

      if (includeOrder) {
        qb.orderBy('a.order', 'ASC');
        if (typeof qb.addOrderBy === 'function') {
          qb.addOrderBy('a.created_at', 'DESC');
        }
      } else {
        qb.orderBy('a.created_at', 'DESC');
      }
      qb.skip((page - 1) * limit).take(limit);
      return qb;
    };

    let data: Article[];
    let total: number;
    try {
      [data, total] = await buildQb(true).getManyAndCount();
    } catch (err: any) {
      if (String(err?.message || '').includes('order')) {
        await this.ensureOrderColumn();
        try {
          [data, total] = await buildQb(true).getManyAndCount();
        } catch {
          [data, total] = await buildQb(false).getManyAndCount();
        }
      } else {
        throw err;
      }
    }

    const items = data.map((item) => {
      if (item.slug) {
        item.slug = this.sanitizeSlug(item.slug) || item.slug;
      }
      if (!item.content || typeof item.content !== 'object') {
        item.content = { version: 1, blocks: [] };
      }
      return item;
    });

    return {
      data: items,
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get single article by slug or ID (public read — published only unless adminMode is true).
   */
  async findOneBySlug(slug: string, adminMode = false) {
    if (!this.orderColumnEnsured) {
      await this.ensureOrderColumn();
    }
    const cleanSlug = this.sanitizeSlug(slug) || slug;
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        cleanSlug,
      );

    let article: Article | null = null;
    if (isUuid) {
      const where: any = adminMode
        ? [{ id: cleanSlug }, { slug: cleanSlug }]
        : [
            { id: cleanSlug, isPublished: true },
            { slug: cleanSlug, isPublished: true },
          ];
      article = await this.repo.findOne({
        where,
        relations: {
          project: true,
          program: true,
          solution: true,
        },
      });
    } else {
      const where: any = { slug: cleanSlug };
      if (!adminMode) where.isPublished = true;
      article = await this.repo.findOne({
        where,
        relations: {
          project: true,
          program: true,
          solution: true,
        },
      });

      // Fallback if the database record has a trailing or leading slash in `slug`
      if (!article) {
        const trailingSlashWhere: any = { slug: `${cleanSlug}/` };
        if (!adminMode) trailingSlashWhere.isPublished = true;
        article = await this.repo.findOne({
          where: trailingSlashWhere,
          relations: {
            project: true,
            program: true,
            solution: true,
          },
        });
      }
      if (!article) {
        const leadingSlashWhere: any = { slug: `/${cleanSlug}` };
        if (!adminMode) leadingSlashWhere.isPublished = true;
        article = await this.repo.findOne({
          where: leadingSlashWhere,
          relations: {
            project: true,
            program: true,
            solution: true,
          },
        });
      }
    }

    if (!article) {
      throw new NotFoundException(`Không tìm thấy bài viết '${slug}'`);
    }

    if (article.slug) {
      article.slug = this.sanitizeSlug(article.slug) || article.slug;
    }

    if (!article.content || typeof article.content !== 'object') {
      article.content = { version: 1, blocks: [] };
    }

    const relatedArticles =
      article.category && article.category !== SEO_CATEGORY
        ? await this.repo.find({
            where: { category: article.category, isPublished: true },
            select: {
              id: true,
              title: true,
              subtitle: true,
              slug: true,
              excerpt: true,
              thumbnail: true,
              publishedAt: true,
            },
            order: { publishedAt: 'DESC' },
            take: 4,
          })
        : [];

    const sidebarConfig = extractSidebarConfig(article.content);
    return {
      ...(await this.seo.compose(article)),
      ...(sidebarConfig !== undefined ? { sidebarConfig } : {}),
      relatedArticles: (relatedArticles || []).filter(
        (a) => a.id !== article.id,
      ),
    };
  }

  /**
   * Get article by ID (admin read — returns drafts or published).
   */
  async findById(id: string): Promise<Article> {
    if (!this.orderColumnEnsured) {
      await this.ensureOrderColumn();
    }
    const article = await this.repo.findOne({
      where: { id },
      relations: {
        project: true,
        program: true,
        solution: true,
      },
    });
    if (!article) {
      throw new NotFoundException(`Không tìm thấy bài viết ID '${id}'`);
    }
    if (!article.content || typeof article.content !== 'object') {
      article.content = { version: 1, blocks: [] };
    }
    const sidebarConfig = extractSidebarConfig(article.content);
    if (sidebarConfig !== undefined) {
      return { ...(await this.seo.compose(article)), sidebarConfig } as Article;
    }
    return this.seo.compose(article);
  }

  private async randomCover(tag: string): Promise<string | null> {
    const covers = await this.seo.coverPool(tag);
    return covers[Math.floor(Math.random() * covers.length)] ?? null;
  }

  /**
   * Create new article with validated block document and ImageKit tracking.
   */
  async create(dto: CreateArticleDto): Promise<Article> {
    const cleanInputSlug = this.sanitizeSlug(dto.slug);
    const slug = cleanInputSlug || (await this.makeSlug(dto.title));
    const exists = await this.repo.findOne({ where: { slug } });
    if (exists) {
      throw new ConflictException('Slug đã tồn tại');
    }

    // Validate block-based content
    let content: DocumentContent = { version: 1, blocks: [] };
    if (dto.content) {
      content = validateDocumentContent(dto.content);
    }
    const resolvedSidebarConfig =
      dto.sidebarConfig ??
      (content as unknown as Record<string, unknown>).sidebarConfig;
    if (resolvedSidebarConfig !== undefined) {
      (content as unknown as Record<string, unknown>).sidebarConfig =
        resolvedSidebarConfig;
    }

    const article = this.repo.create({
      title: dto.title,
      subtitle: dto.subtitle || null,
      slug,
      excerpt: dto.excerpt || null,
      content,
      thumbnail:
        dto.thumbnail ||
        (dto.category === SEO_CATEGORY && dto.tags
          ? await this.randomCover(dto.tags)
          : null),
      thumbnailFileId: dto.thumbnailFileId ?? null,
      category: dto.category ?? null,
      tags: dto.tags ?? null,
      metaTitle: dto.metaTitle ?? null,
      metaDescription: dto.metaDescription ?? null,
      order: dto.order ?? 0,
      isPublished: dto.isPublished ?? false,
      publishedAt:
        dto.publishedAt instanceof Date &&
        !Number.isNaN(dto.publishedAt.getTime())
          ? dto.publishedAt
          : dto.isPublished
            ? new Date()
            : null,
      ...(dto.projectId ? { project: { id: dto.projectId } } : {}),
      ...(dto.programId ? { program: { id: dto.programId } } : {}),
      ...(dto.solutionId ? { solution: { id: dto.solutionId } } : {}),
    });

    const saved = await this.repo.save(article);

    // Confirm thumbnail upload in ImageKit
    if (dto.thumbnailFileId) {
      this.uploadService
        .confirmUpload(dto.thumbnailFileId)
        .catch((err) =>
          this.logger.warn(
            `Failed to confirm thumbnail upload: ${dto.thumbnailFileId}`,
            err,
          ),
        );
    }

    // Confirm all inline images inside content blocks
    const contentImageIds = extractImageFileIds(
      saved.content as DocumentContent,
    );
    for (const fileId of contentImageIds) {
      this.uploadService
        .confirmUpload(fileId)
        .catch((err) =>
          this.logger.warn(`Failed to confirm content image: ${fileId}`, err),
        );
    }

    return saved;
  }

  /**
   * Update article with atomic transaction, block document diffing, orphan cleanup, and relation handling.
   */
  async update(id: string, dto: UpdateArticleDto): Promise<Article> {
    return await this.dataSource.transaction(async (manager) => {
      const article = await manager.findOne(Article, { where: { id } });
      if (!article) {
        throw new NotFoundException(`Không tìm thấy bài viết ID '${id}'`);
      }

      const cleanInputSlug =
        dto.slug !== undefined ? this.sanitizeSlug(dto.slug) : undefined;
      if (cleanInputSlug && cleanInputSlug !== article.slug) {
        const exists = await manager.findOne(Article, {
          where: { slug: cleanInputSlug },
        });
        if (exists && exists.id !== id) {
          throw new ConflictException('Slug đã tồn tại');
        }
      }

      let oldThumbnailToDelete: string | null = null;
      if (
        dto.thumbnail &&
        dto.thumbnail !== article.thumbnail &&
        article.thumbnailFileId
      ) {
        oldThumbnailToDelete = article.thumbnailFileId;
      }

      let orphanIds: string[] = [];
      if (dto.content !== undefined) {
        const newContent = validateDocumentContent(dto.content);
        const oldContent = article.content as DocumentContent;

        const oldImageIds = extractImageFileIds(oldContent);
        const newImageIds = new Set(extractImageFileIds(newContent));
        orphanIds = oldImageIds.filter((fid) => !newImageIds.has(fid));

        const rawContent = newContent as unknown as Record<string, unknown>;
        const rawOldContent = (article.content || {}) as Record<
          string,
          unknown
        >;
        const sidebarConfig =
          dto.sidebarConfig !== undefined
            ? dto.sidebarConfig
            : rawContent.sidebarConfig !== undefined
              ? rawContent.sidebarConfig
              : rawOldContent.sidebarConfig;

        article.content = {
          version: newContent.version || 1,
          blocks: [...newContent.blocks],
          ...(rawContent.heroMeta
            ? {
                heroMeta: rawContent.heroMeta as any,
              }
            : {}),
          ...(sidebarConfig !== undefined ? { sidebarConfig } : {}),
        };
      } else if (dto.sidebarConfig !== undefined) {
        article.content = {
          ...(article.content || { version: 1, blocks: [] }),
          sidebarConfig: dto.sidebarConfig,
        };
      }

      const oldThumbnailFileId = article.thumbnailFileId;

      // Apply metadata fields
      if (dto.title !== undefined) article.title = dto.title;
      if (dto.subtitle !== undefined) article.subtitle = dto.subtitle || null;
      if (cleanInputSlug !== undefined && cleanInputSlug !== '')
        article.slug = cleanInputSlug;
      if (dto.excerpt !== undefined) article.excerpt = dto.excerpt || null;
      if (dto.thumbnail !== undefined)
        article.thumbnail = dto.thumbnail ?? null;
      if (dto.thumbnailFileId !== undefined)
        article.thumbnailFileId = dto.thumbnailFileId ?? null;
      if (dto.category !== undefined) article.category = dto.category ?? null;
      if (dto.tags !== undefined) article.tags = dto.tags ?? null;
      if (dto.metaTitle !== undefined)
        article.metaTitle = dto.metaTitle ?? null;
      if (dto.metaDescription !== undefined)
        article.metaDescription = dto.metaDescription ?? null;
      if (dto.order !== undefined) article.order = dto.order;
      if (dto.isPublished !== undefined) article.isPublished = dto.isPublished;
      if (dto.publishedAt !== undefined) {
        const parsedPublishedAt =
          dto.publishedAt instanceof Date &&
          !Number.isNaN(dto.publishedAt.getTime())
            ? dto.publishedAt
            : null;
        article.publishedAt =
          parsedPublishedAt ?? (article.isPublished ? new Date() : null);
      } else if (article.isPublished && !article.publishedAt) {
        article.publishedAt = new Date();
      }

      if (dto.projectId !== undefined)
        article.project = dto.projectId ? ({ id: dto.projectId } as any) : null;
      if (dto.programId !== undefined)
        article.program = dto.programId ? ({ id: dto.programId } as any) : null;
      if (dto.solutionId !== undefined)
        article.solution = dto.solutionId
          ? ({ id: dto.solutionId } as any)
          : null;

      const saved = await manager.save(article);

      // Post-commit side effects:
      if (oldThumbnailToDelete) {
        this.uploadService
          .deleteFile(oldThumbnailToDelete)
          .catch((err) =>
            this.logger.warn(
              `Failed to delete old thumbnail: ${oldThumbnailToDelete}`,
              err,
            ),
          );
      }
      if (orphanIds.length > 0) {
        this.cleanupImages(orphanIds);
      }
      if (dto.thumbnailFileId && dto.thumbnailFileId !== oldThumbnailFileId) {
        this.uploadService
          .confirmUpload(dto.thumbnailFileId)
          .catch((err) =>
            this.logger.warn(
              `Failed to confirm upload: ${dto.thumbnailFileId}`,
              err,
            ),
          );
      }
      const newContentImageIds = extractImageFileIds(
        saved.content as DocumentContent,
      );
      for (const fileId of newContentImageIds) {
        this.uploadService
          .confirmUpload(fileId)
          .catch((err) =>
            this.logger.warn(`Failed to confirm content image: ${fileId}`, err),
          );
      }

      const sidebarConfig = extractSidebarConfig(saved.content);
      if (sidebarConfig !== undefined) {
        return { ...saved, sidebarConfig } as Article;
      }
      return saved;
    });
  }

  /**
   * Publish article: validates title & non-empty blocks, sets is_published = true, published_at = now().
   */
  async publish(id: string) {
    const article = await this.findById(id);

    if (!article.title || article.title.trim() === '') {
      throw new BadRequestException(
        'Không thể xuất bản bài viết chưa có tiêu đề',
      );
    }
    const content = article.content as DocumentContent;
    if (!content || !content.blocks || content.blocks.length === 0) {
      throw new BadRequestException(
        'Không thể xuất bản bài viết chưa có nội dung',
      );
    }

    const publishedAt = article.publishedAt ?? new Date();
    await this.repo.update(id, { isPublished: true, publishedAt });
    return { id, isPublished: true, publishedAt };
  }

  /**
   * Unpublish article: sets is_published = false, preserves existing published_at.
   */
  async unpublish(id: string) {
    const article = await this.findById(id);

    await this.repo.update(id, { isPublished: false });
    return { id, isPublished: false, publishedAt: article.publishedAt };
  }

  /**
   * Toggle publish status (delegates cleanly to publish/unpublish).
   */
  async togglePublish(id: string, isPublished: boolean) {
    if (isPublished) {
      return this.publish(id);
    } else {
      return this.unpublish(id);
    }
  }

  /**
   * Reorder display positions of articles with atomic transaction safety.
   */
  async reorder(items: { id: string; order: number }[]) {
    await this.dataSource.transaction(async (manager) => {
      for (const item of items) {
        await manager.update(Article, item.id, { order: item.order });
      }
    });
    return { message: 'Reordered articles successfully' };
  }

  /**
   * Hard delete article and clean up all associated images from ImageKit.
   */
  async remove(id: string) {
    const article = await this.repo.findOne({ where: { id } });
    if (!article) {
      throw new NotFoundException(`Không tìm thấy bài viết ID '${id}'`);
    }

    const fileIdsToDelete: string[] = [];
    if (article.thumbnailFileId) {
      fileIdsToDelete.push(article.thumbnailFileId);
    }

    const contentImages = extractImageFileIds(
      article.content as DocumentContent,
    );
    fileIdsToDelete.push(...contentImages);

    await this.repo.remove(article);

    if (fileIdsToDelete.length > 0) {
      this.cleanupImages(fileIdsToDelete);
    }

    return { message: 'Deleted successfully' };
  }
}
