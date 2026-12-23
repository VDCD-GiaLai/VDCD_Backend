/**
 * Chuyển một bài HTML SEO thành dữ liệu article.
 * Chỉ nhận các thẻ mà bộ bài này dùng; gặp thẻ lạ thì báo lỗi thay vì lặng lẽ bỏ.
 */
import { randomUUID } from 'crypto';
import type {
  ContentBlock,
  DocumentContent,
  TableCell,
} from '../../common/types/document-content.types';

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

const plain = (s: string) => decode(s.replace(/<[^>]+>/g, '')).trim();
const inline = (s: string) => s.replace(/\s+/g, ' ').trim();

export function htmlToSeoArticle(html: string, fileName: string) {
  const title = plain(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '');
  const description = decode(
    /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '',
  );
  const body = /<article[^>]*>([\s\S]*)<\/article>/.exec(html)?.[1];
  const h1 = plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body ?? '')?.[1] ?? '');
  if (!body || !title || !h1) {
    throw new Error(`${fileName}: thiếu <title>, <article> hoặc <h1>`);
  }

  const blocks: ContentBlock[] = [];
  const element = /<(h1|h2|h3|p|ul|ol|table|address)\b[^>]*>([\s\S]*?)<\/\1>/g;
  const leftover = body.replace(
    element,
    (_match, tag: string, inner: string) => {
      const id = randomUUID();
      if (tag === 'h2' || tag === 'h3') {
        blocks.push({
          id,
          type: 'heading',
          level: tag === 'h2' ? 2 : 3,
          text: plain(inner),
        });
      } else if (tag === 'p' || tag === 'address') {
        blocks.push({ id, type: 'paragraph', text: inline(inner) });
      } else if (tag === 'ul' || tag === 'ol') {
        const items = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(
          (li) => {
            const text = inline(li[1]);
            return { id: randomUUID(), content: text, text, children: [] };
          },
        );
        blocks.push({
          id,
          type: 'list',
          listType: tag === 'ol' ? 'ordered' : 'bullet',
          items,
        } as ContentBlock);
      } else if (tag === 'table') {
        const rows: TableCell[][] = [
          ...inner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g),
        ].map((tr) =>
          [...tr[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((c) => ({
            text: inline(c[2]),
            header: c[1] === 'th',
          })),
        );
        blocks.push({ id, type: 'table', rows });
      }
      return '';
    },
  );
  if (leftover.trim()) {
    throw new Error(
      `${fileName}: còn nội dung chưa chuyển: ${leftover.trim().slice(0, 120)}`,
    );
  }

  const content: DocumentContent = { version: 1, blocks };
  return {
    slug: fileName.replace(/\.html$/, '').replace(/^\d+-/, ''),
    title: h1.slice(0, 255),
    metaTitle: title.slice(0, 255),
    metaDescription: description.slice(0, 500),
    excerpt: description,
    content,
  };
}
