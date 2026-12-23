/**
 * Nhập bài SEO từ thư mục HTML đã giải nén vào bảng article (danh mục "SEO").
 * Chạy: pnpm import:seo -- "<Nhãn>=<thư mục>" ["<Nhãn>=<thư mục>" ...]
 * Chạy lại an toàn: slug đã có thì bỏ qua.
 */
import { readdirSync, readFileSync } from 'fs';
import { basename, join } from 'path';
import dataSource from '../data-source';
import { Article } from '../../modules/article/entities/article.entity';
import { SEO_CATEGORY } from '../../modules/article/article.service';
import { validateDocumentContent } from '../../common/validators/document-content.validator';
import { htmlToSeoArticle } from './seo-html.util';

// Đẩy bài SEO xuống cuối danh sách admin, không chen vào thứ tự bài tin tức
const SEO_ORDER = 100000;

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.html') && !basename(f).startsWith('00-'))
    .sort()
    .map((f) => join(dir, f));
}

async function main() {
  const groups = process.argv
    .slice(2)
    .filter((arg) => arg.includes('='))
    .map((arg) => {
      const at = arg.indexOf('=');
      return { tag: arg.slice(0, at), dir: arg.slice(at + 1) };
    });
  if (groups.length === 0) {
    throw new Error('Cách dùng: pnpm import:seo -- "<Nhãn>=<thư mục>" ...');
  }

  // Đọc và kiểm tra toàn bộ trước, lỗi một bài thì không ghi gì
  const parsed = groups.flatMap(({ tag, dir }) =>
    htmlFiles(dir).map((file) => {
      const article = htmlToSeoArticle(
        readFileSync(file, 'utf8'),
        basename(file),
      );
      validateDocumentContent(article.content);
      return { ...article, tags: tag };
    }),
  );
  const slugs = new Set(parsed.map((a) => a.slug));
  if (slugs.size !== parsed.length) throw new Error('Có slug bị trùng');

  await dataSource.initialize();
  try {
    const repo = dataSource.getRepository(Article);
    let created = 0;
    for (const item of parsed) {
      if (await repo.exists({ where: { slug: item.slug } })) continue;
      await repo.save(
        repo.create({
          ...item,
          category: SEO_CATEGORY,
          isPublished: true,
          publishedAt: new Date(),
          order: SEO_ORDER,
        }),
      );
      created++;
    }
    console.log(
      `Đọc ${parsed.length} bài, thêm mới ${created}, bỏ qua ${parsed.length - created}.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
