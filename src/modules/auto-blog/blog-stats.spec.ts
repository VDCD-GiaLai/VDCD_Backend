import { BlogStatsService, sourceOf } from './blog-stats.service';

const post = (over: object) => ({
  id: 'a',
  tags: 'AI soạn',
  isPublished: false,
  rejectedReason: null,
  createdAt: new Date(),
  content: { blocks: [{ text: 'WIPO: "Report". <a href="#">link</a>' }] },
  ...over,
});

describe('BlogStatsService', () => {
  it('đọc nguồn từ đoạn cuối bài', () => {
    expect(sourceOf(post({}).content)).toBe('WIPO');
    expect(sourceOf({ blocks: [{ text: 'Nội dung' }] })).toBe('Khác');
  });

  it('gom trạng thái, lý do và lượt đọc theo nguồn', async () => {
    const service = new BlogStatsService(
      {
        find: async () => [
          post({ id: 'a', isPublished: true }),
          post({ id: 'b', rejectedReason: 'Trùng chủ đề' }),
          post({ id: 'c' }),
        ],
      } as never,
      {
        find: async () => [
          { articleId: 'a', type: 'view' },
          { articleId: 'a', type: 'click' },
        ],
      } as never,
    );

    const stats = await service.stats();

    expect(stats).toMatchObject({
      drafted: 3,
      published: 1,
      rejected: 1,
      waiting: 1,
      reasons: [{ reason: 'Trùng chủ đề', total: 1 }],
      funnel: { views: 1, clicks: 1, contacts: 0 },
      sources: [
        { name: 'WIPO', drafted: 3, published: 1, rejected: 1, views: 1 },
      ],
    });
  });

  it('không ghi sự kiện cho bài không phải blog đã đăng', async () => {
    const insert = jest.fn();
    const service = new BlogStatsService(
      { existsBy: async () => false } as never,
      { insert } as never,
    );

    await service.record('x', 'view');

    expect(insert).not.toHaveBeenCalled();
  });
});
