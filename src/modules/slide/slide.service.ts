// src/modules/slide/slide.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Slide } from './entities/slide.entity';
import { SlideDetailBlog } from '../slide-detail-blog/entities/slide-detail-blog.entity';
import { CreateSlideDto } from './dto/create-slide.dto';
import { UpdateSlideDto } from './dto/update-slide.dto';
import { UploadService } from '../upload/upload.service';

function normalizeCustomCtaUrl(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(
    /^https?:\/\/(www\.)?doimoisangtaogialai\.vn(?=\/|$)/i,
    '',
  ) || '/';
}

function isBlogCtaMarker(ctaUrl?: string | null): boolean {
  if (!ctaUrl) return false;
  const clean = normalizeCustomCtaUrl(ctaUrl);
  return clean === '__blog__' || clean.startsWith('/slides/');
}

@Injectable()
export class SlideService implements OnModuleInit {
  private readonly logger = new Logger(SlideService.name);

  constructor(
    @InjectRepository(Slide) private repo: Repository<Slide>,
    @InjectRepository(SlideDetailBlog)
    private blogRepo: Repository<SlideDetailBlog>,
    private readonly uploadService: UploadService,
  ) {}

  async onModuleInit() {
    try {
      await this.autoHealMismatchedBlogLinks();
    } catch (err) {
      this.logger.warn('Auto-heal slide blog links skipped:', err);
    }
  }

  /**
   * Auto-heals historical mismatches where a Slide's ctaUrl points to `/slides/<slug>`
   * while that SlideDetailBlog was accidentally attached to a different Slide.
   */
  private async autoHealMismatchedBlogLinks() {
    const [slides, blogs] = await Promise.all([
      this.repo.find(),
      this.blogRepo.find(),
    ]);
    if (slides.length === 0 || blogs.length === 0) return;

    const slideById = new Map(slides.map((s) => [s.id, s]));
    const ownerSlideIds = new Set(blogs.map((b) => b.slideId));

    for (const blog of blogs) {
      const expectedPath = `/slides/${blog.slug}`;
      const currentOwner = slideById.get(blog.slideId);
      const currentOwnerPath = currentOwner?.ctaUrl
        ? normalizeCustomCtaUrl(currentOwner.ctaUrl)
        : '';

      if (currentOwnerPath === expectedPath) continue;

      const matchingSlide = slides.find(
        (s) =>
          s.id !== blog.slideId &&
          !ownerSlideIds.has(s.id) &&
          s.ctaUrl &&
          normalizeCustomCtaUrl(s.ctaUrl) === expectedPath,
      );

      if (matchingSlide) {
        ownerSlideIds.delete(blog.slideId);
        ownerSlideIds.add(matchingSlide.id);
        await this.blogRepo.update(blog.id, { slideId: matchingSlide.id });
        this.logger.log(
          `Auto-healed SlideDetailBlog "${blog.slug}" -> Slide "${matchingSlide.title}" (${matchingSlide.id})`,
        );
      }
    }
  }

  async findActive() {
    const slides = await this.repo.find({
      where: { isActive: true },
      relations: { detailBlog: true },
      order: { order: 'ASC' },
    });

    return slides.map((slide) => {
      const rawUrl = slide.ctaUrl?.trim() ?? '';
      let resolvedCtaUrl: string | null = null;

      if (!rawUrl || rawUrl === '__none__') {
        resolvedCtaUrl = null;
      } else if (isBlogCtaMarker(rawUrl)) {
        resolvedCtaUrl =
          slide.detailBlog && slide.detailBlog.isPublished
            ? `/slides/${slide.detailBlog.slug}`
            : null;
      } else {
        resolvedCtaUrl = normalizeCustomCtaUrl(rawUrl);
      }

      const { detailBlog, ...rest } = slide;
      return {
        ...rest,
        ctaUrl: resolvedCtaUrl,
        detailBlogSlug:
          detailBlog && detailBlog.isPublished ? detailBlog.slug : null,
      };
    });
  }

  async findAll() {
    const slides = await this.repo.find({
      relations: { detailBlog: true },
      order: { order: 'ASC' },
    });

    return slides.map((slide) => {
      const { detailBlog, ...rest } = slide;
      return {
        ...rest,
        detailBlog: detailBlog
          ? {
              id: detailBlog.id,
              slug: detailBlog.slug,
              title: detailBlog.title,
              isPublished: detailBlog.isPublished,
              heroImageUrl: detailBlog.heroImageUrl,
            }
          : null,
      };
    });
  }

  async create(dto: CreateSlideDto) {
    const slide = this.repo.create(dto);
    const saved = await this.repo.save(slide);
    if (dto.imageFileId) {
      this.uploadService
        .confirmUpload(dto.imageFileId)
        .catch((err) =>
          this.logger.warn(`Failed to confirm upload: ${dto.imageFileId}`, err),
        );
    }
    return saved;
  }

  async update(id: string, dto: UpdateSlideDto) {
    const slide = await this.repo.findOne({
      where: { id },
      relations: { detailBlog: true },
    });
    if (!slide) throw new NotFoundException();

    if (dto.imageUrl && dto.imageUrl !== slide.imageUrl && slide.imageFileId) {
      this.uploadService
        .deleteFile(slide.imageFileId)
        .catch((err) =>
          this.logger.warn(
            `Failed to delete old slide image: ${slide.imageFileId}`,
            err,
          ),
        );
    }

    // If switching/saving in blog CTA mode and slide already has a detailBlog, sync exact slug
    const normalizedDto = { ...dto };
    if (
      normalizedDto.ctaUrl &&
      isBlogCtaMarker(normalizedDto.ctaUrl) &&
      slide.detailBlog?.slug
    ) {
      normalizedDto.ctaUrl = `/slides/${slide.detailBlog.slug}`;
    }

    Object.assign(slide, normalizedDto);
    const saved = await this.repo.save(slide);
    if (dto.imageFileId && dto.imageFileId !== slide.imageFileId) {
      this.uploadService
        .confirmUpload(dto.imageFileId)
        .catch((err) =>
          this.logger.warn(`Failed to confirm upload: ${dto.imageFileId}`, err),
        );
    }

    const { detailBlog, ...rest } = saved;
    return {
      ...rest,
      detailBlog: detailBlog
        ? {
            id: detailBlog.id,
            slug: detailBlog.slug,
            title: detailBlog.title,
            isPublished: detailBlog.isPublished,
            heroImageUrl: detailBlog.heroImageUrl,
          }
        : null,
    };
  }

  async toggle(id: string, isActive: boolean) {
    const slide = await this.repo.findOne({ where: { id } });
    if (!slide) throw new NotFoundException();
    await this.repo.update(id, { isActive });
    return { id, isActive };
  }

  async reorder(items: { id: string; order: number }[]) {
    await Promise.all(
      items.map(({ id, order }) => this.repo.update(id, { order })),
    );
    return { message: 'Reordered successfully' };
  }

  async remove(id: string) {
    const slide = await this.repo.findOne({ where: { id } });
    if (!slide) throw new NotFoundException();

    if (slide.imageFileId) {
      this.uploadService
        .deleteFile(slide.imageFileId)
        .catch((err) =>
          this.logger.warn(`Failed to delete slide image from ImageKit`, err),
        );
    }

    await this.repo.remove(slide);
    return { message: 'Deleted successfully' };
  }
}
