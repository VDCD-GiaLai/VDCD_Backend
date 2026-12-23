import { composeSeoBlocks, SeoWidgetConfig } from '../seo-widget';
import type { ContentBlock } from '../../../common/types/document-content.types';

const text = 'x'.repeat(200);
const blocks = [
  { id: 'p1', type: 'paragraph', text },
  { id: 'h1', type: 'heading', level: 2, text: 'A' },
  { id: 'p2', type: 'paragraph', text },
  { id: 'h2', type: 'heading', level: 2, text: 'B' },
  { id: 'p3', type: 'paragraph', text },
  { id: 'seo-related', type: 'widget', variant: 'grid', items: [] },
] as unknown as ContentBlock[];
const config = { enabled: true, position: 30 } as SeoWidgetConfig;
const items = [{ id: 'seo-group-0', title: 'a', url: '/a' }];
const ids = (b: ContentBlock[]) => b.map((x) => x.id);

describe('composeSeoBlocks', () => {
  it('chèn widget nhóm trước mục lớn gần vị trí, đẩy widget liên kết xuống cuối', () => {
    const out = composeSeoBlocks(blocks, config, items);
    expect(ids(out)).toEqual([
      'p1',
      'seo-group',
      'h1',
      'p2',
      'h2',
      'p3',
      'seo-related',
    ]);
    // Ghép lại bài đã ghép (lưu từ editor) không nhân đôi
    expect(ids(composeSeoBlocks(out, config, items))).toEqual(ids(out));
  });

  it('giữ nguyên bài khi nhóm tắt, chưa có mục nào, hoặc bài có widget riêng', () => {
    const off = { ...config, enabled: false };
    expect(ids(composeSeoBlocks(blocks, off, items))).toEqual(ids(blocks));
    expect(ids(composeSeoBlocks(blocks, config, []))).toEqual(ids(blocks));
    const own = [
      ...blocks,
      { id: 'mine', type: 'widget' } as unknown as ContentBlock,
    ];
    expect(ids(composeSeoBlocks(own, config, items))).toEqual(ids(own));
  });
});
