export interface FeedItem {
  title: string;
  link: string;
  summary: string;
  date: Date | null;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const ACCENTS: Record<string, string> = {
  grave: '\u0300',
  acute: '\u0301',
  circ: '\u0302',
  tilde: '\u0303',
};

function decodeEntities(text: string): string {
  return text
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, code) => {
      const n = parseInt(code, hex ? 16 : 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/&([a-z])(grave|acute|circ|tilde);/gi, (_, ch, accent) =>
      (ch + ACCENTS[accent.toLowerCase()]).normalize('NFC'),
    )
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => ENTITIES[name]);
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function parseFeed(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([item]) => {
    const tag = (name: string) => {
      const found = item.match(
        new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`),
      );
      return (found?.[1] ?? '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .trim();
    };
    const date = new Date(tag('pubDate'));
    return {
      title: htmlToText(tag('title')),
      link: decodeEntities(tag('link')),
      summary: htmlToText(tag('description')),
      date: Number.isNaN(date.getTime()) ? null : date,
    };
  });
}

/** Lấy phần chữ trong các thẻ <p> của trang bài gốc */
export function extractArticleText(html: string, maxChars = 8000): string {
  const clean = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  return [...clean.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)]
    .map(([p]) => htmlToText(p))
    .filter((p) => p.length > 40)
    .join('\n')
    .slice(0, maxChars);
}

const KEYWORDS =
  /chuyển đổi số|trí tuệ nhân tạo|đổi mới sáng tạo|khởi nghiệp|công nghệ số|dữ liệu số|gia lai|artificial intelligence|innovation|startup|digital transformation/i;

export function isRelevant(text: string): boolean {
  return KEYWORDS.test(text) || /(^|[^\p{L}])AI($|[^\p{L}])/u.test(text);
}

/** true nếu bản viết lặp nguyên văn một đoạn dài từ bài gốc */
export function copiesSource(
  output: string,
  source: string,
  run = 20,
): boolean {
  const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const haystack = ` ${words(source).join(' ')} `;
  const out = words(output);
  for (let i = 0; i + run <= out.length; i++) {
    if (haystack.includes(` ${out.slice(i, i + run).join(' ')} `)) return true;
  }
  return false;
}
