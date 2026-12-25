// Chỉ thêm nguồn đã thử tải được cả feed lẫn bài viết
export const SOURCES = [
  { name: 'Bộ Khoa học và Công nghệ', feed: 'https://mst.gov.vn/rss/home.rss' },
  {
    name: 'Báo Điện tử Chính phủ',
    feed: 'https://baochinhphu.vn/khoa-giao.rss',
  },
  {
    name: 'MIT News',
    feed: 'https://news.mit.edu/rss/topic/artificial-intelligence2',
  },
  {
    name: 'MIT Technology Review',
    feed: 'https://www.technologyreview.com/feed/',
  },
  { name: 'WIPO', feed: 'https://www.wipo.int/pressroom/en/rss.xml' },
];

export const SOURCE_NAMES = SOURCES.map((source) => source.name);
