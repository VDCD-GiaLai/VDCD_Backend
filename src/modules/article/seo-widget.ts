/**
 * Widget dùng chung cho từng nhóm bài SEO. Ghép vào lúc đọc bài nên sửa cấu hình một lần là cả nhóm đổi theo.
 */
import type {
  ContentBlock,
  WidgetBlock,
  WidgetItem,
} from '../../common/types/document-content.types';

export const SEO_GROUP_BLOCK = 'seo-group';
/** Widget liên kết giữa các bài SEO cùng địa bàn, đã lưu sẵn trong bài */
export const SEO_RELATED_BLOCK = 'seo-related';

export interface SeoWidgetConfig {
  enabled: boolean;
  kicker: string;
  title: string;
  variant: WidgetBlock['variant'];
  columns: number;
  showImage: boolean;
  /** Vị trí chèn, tính theo % độ dài bài */
  position: number;
  solutionSlugs: string[];
  programCount: number;
  newsCount: number;
  pinned: { title: string; url: string; imageUrl?: string }[];
}

const size = (block: ContentBlock) =>
  JSON.stringify(block).replace(/<[^>]+>/g, '').length;

/** Ngay trước mục lớn (H2) gần tỉ lệ nhất; bài không có H2 thì giữa hai khối bất kỳ */
function insertIndex(blocks: ContentBlock[], percent: number): number {
  const total = blocks.reduce((sum, b) => sum + size(b), 0);
  let before = 0;
  const points = blocks.map((block, index) => {
    const point = {
      index,
      at: before / total,
      h2: block.type === 'heading' && block.level === 2,
    };
    before += size(block);
    return point;
  });
  const inner = points.filter((p) => p.index > 0);
  const headings = inner.filter((p) => p.h2);
  const target = percent / 100;
  const best = (headings.length ? headings : inner).sort(
    (a, b) => Math.abs(a.at - target) - Math.abs(b.at - target),
  )[0];
  return best ? best.index : blocks.length;
}

export function composeSeoBlocks(
  blocks: ContentBlock[],
  config: SeoWidgetConfig | undefined,
  items: WidgetItem[],
): ContentBlock[] {
  const stored = blocks.filter((b) => b.id !== SEO_GROUP_BLOCK);
  const ownWidget = stored.some(
    (b) => b.type === 'widget' && b.id !== SEO_RELATED_BLOCK,
  );
  // Bài tự đặt widget riêng thì giữ nguyên
  if (ownWidget || !config?.enabled || items.length === 0) return stored;

  const rest = stored.filter((b) => b.id !== SEO_RELATED_BLOCK);
  const group: WidgetBlock = {
    id: SEO_GROUP_BLOCK,
    type: 'widget',
    kicker: config.kicker,
    title: config.title,
    variant: config.variant,
    background: 'white',
    tone: 'light',
    accent: 'red',
    radius: 'soft',
    showImage: config.showImage,
    columns: config.columns,
    items,
  };
  const at = insertIndex(rest, config.position);
  const related = stored
    .filter((b): b is WidgetBlock => b.id === SEO_RELATED_BLOCK)
    .map((b) => ({ ...b, variant: 'compact' as const }));
  return [...rest.slice(0, at), group, ...rest.slice(at), ...related];
}
