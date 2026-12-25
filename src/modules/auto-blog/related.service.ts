import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ArticleService } from '../article/article.service';
import { ProjectService } from '../project/project.service';
import { SolutionService } from '../solution/solution.service';

export interface RelatedCandidate {
  code: string;
  type: 'Bài viết' | 'Giải pháp' | 'Dự án';
  title: string;
  url: string;
  imageUrl?: string;
}

const PER_TYPE = 30;

/** Nội dung đã đăng trên website chính để bài blog dẫn về */
@Injectable()
export class RelatedService {
  constructor(
    private readonly articles: ArticleService,
    private readonly solutions: SolutionService,
    private readonly projects: ProjectService,
  ) {}

  async catalog(): Promise<RelatedCandidate[]> {
    // Danh sách công khai nên đã loại bản nháp, bài SEO và bài Blog
    const [news, solutions, projects] = await Promise.all([
      this.articles.findAll({ page: 1, limit: PER_TYPE }),
      this.solutions.findAll({ page: 1, limit: PER_TYPE }),
      this.projects.findAll({ page: 1, limit: PER_TYPE }),
    ]);
    const map = (
      prefix: string,
      type: RelatedCandidate['type'],
      path: string,
      rows: { title: string; slug: string; thumbnail?: string | null }[],
    ) =>
      rows.map((row, i) => ({
        code: `${prefix}${i + 1}`,
        type,
        title: row.title,
        url: `/${path}/${row.slug.replace(/^\/+|\/+$/g, '')}`,
        imageUrl: row.thumbnail || undefined,
      }));
    return [
      ...map('B', 'Bài viết', 'news', news.data),
      ...map('G', 'Giải pháp', 'solution', solutions.items),
      ...map('D', 'Dự án', 'projects', projects.data),
    ];
  }

  toPrompt(catalog: RelatedCandidate[]): string {
    return catalog.map((c) => `${c.code}: ${c.title}`).join('\n');
  }

  /** Chỉ nhận mã có trong danh mục nên AI không thể bịa liên kết */
  toBlock(catalog: RelatedCandidate[], codes: unknown) {
    const picked = (Array.isArray(codes) ? [...new Set(codes)] : [])
      .map((code) => catalog.find((c) => c.code === code))
      .filter((c): c is RelatedCandidate => !!c)
      .slice(0, 3);
    if (!picked.length) return null;
    return {
      id: randomUUID(),
      type: 'widget',
      kicker: 'Khám phá thêm',
      title: 'Từ Trung tâm Đổi mới sáng tạo Gia Lai',
      variant: 'list',
      background: 'white',
      tone: 'light',
      accent: 'red',
      radius: 'soft',
      showImage: true,
      columns: 3,
      items: picked.map((c) => ({
        id: randomUUID(),
        title: c.title,
        description: c.type,
        url: c.url,
        imageUrl: c.imageUrl,
      })),
    };
  }
}
