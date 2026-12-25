import { diffRows } from './audit-diff';

const content = (...texts: string[]) => ({
  blocks: texts.map((text) => ({ type: 'paragraph', text })),
});

describe('diffRows', () => {
  it('chỉ liệt kê trường đã đổi, bỏ updated_at', () => {
    expect(
      diffRows(
        { title: 'A', slug: 's', updated_at: 1 },
        { title: 'B', slug: 's', updated_at: 2 },
      ),
    ).toEqual([
      { field: 'title', label: 'Tiêu đề', before: ['A'], after: ['B'] },
    ]);
  });

  it('nội dung: chỉ ra đoạn bị bỏ và đoạn được thêm', () => {
    const [change] = diffRows(
      { content: content('giữ', '<b>cũ</b>') },
      { content: content('giữ', 'mới') },
    );
    expect(change.before).toEqual(['Đoạn văn: cũ']);
    expect(change.after).toEqual(['Đoạn văn: mới']);
  });
});
