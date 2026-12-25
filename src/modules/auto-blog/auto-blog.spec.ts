import { AiSettingsService } from '../ai-settings/ai-settings.service';
import { AutoBlogService } from './auto-blog.service';
import { PushService } from './push.service';
import { RelatedService } from './related.service';
import { copiesSource, isRelevant, parseFeed } from './auto-blog.util';
import { validateDocumentContent } from '../../common/validators/document-content.validator';

const link = 'https://mst.gov.vn/bai-1.htm';
const feed = `<rss><item><title><![CDATA[Chuy&#7875;n đổi số tại địa phương]]></title>
<link><![CDATA[${link}]]></link><description>Tin mới</description></item></rss>`;
const page = `<html><p>${'Nội dung gốc của cơ quan nhà nước về chương trình hỗ trợ. '.repeat(20)}</p></html>`;
const draft = {
  related: ['G1', 'X9'],
  title: 'Doanh nghiệp Gia Lai cần chuẩn bị gì',
  excerpt: 'Tóm tắt',
  metaDescription: 'Mô tả',
  sections: [
    {
      heading: 'Bối cảnh',
      paragraphs: ['<img src=x> a & b'],
      bullets: ['một'],
    },
  ],
};

const reply = (body: string) => ({ ok: true, url: '', text: async () => body });
const gemini = (value: unknown) => ({
  ok: true,
  json: async () => ({
    candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }],
  }),
});

describe('auto blog', () => {
  const realFetch = global.fetch;
  const create = jest.fn(async (dto) => ({ id: '1', title: dto.title }));
  const findAllAdmin = jest.fn(async () => ({ total: 0 }));
  const set = jest.fn(async () => 'OK');
  const del = jest.fn();
  const notify = jest.fn();
  const service = new AutoBlogService(
    { create, findAllAdmin } as never,
    {
      getClient: () => ({ set }),
      del,
    } as never,
    {} as never,
    { notify } as never,
    new AiSettingsService({ find: async () => [] } as never),
    new RelatedService(
      { findAll: async () => ({ data: [] }) } as never,
      {
        findAll: async () => ({ items: [{ title: 'Drone', slug: 'drone' }] }),
      } as never,
      { findAll: async () => ({ data: [] }) } as never,
    ),
  );

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GEMINI_API_KEY = 'test';
    delete process.env.AUTO_BLOG_COVER_URL;
    delete process.env.AUTO_BLOG_COUNT;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('home.rss')) return reply(feed);
      if (url.endsWith('.rss')) return reply('<rss/>');
      if (url === link) return reply(page);
      return (init?.body as string).includes('facts\\"')
        ? gemini({ facts: ['Có chương trình hỗ trợ'] })
        : gemini(draft);
    }) as never;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('saves an escaped, unpublished draft with the source link', async () => {
    const result = await service.generateDrafts();
    expect(result.created).toHaveLength(1);
    const dto = create.mock.calls[0][0];
    expect(dto.isPublished).toBe(false);
    expect(dto.category).toBe('Blog');
    validateDocumentContent(dto.content);
    const json = JSON.stringify(dto.content);
    expect(json).not.toContain('<img');
    expect(json).toContain(link);
    // Chỉ mã có thật trong danh mục mới thành liên kết
    expect(json).toContain('"url":"/solution/drone"');
    expect(json).toContain('Bộ Khoa học và Công nghệ');
    expect(notify).toHaveBeenCalled();
  });

  it('skips a link that was already used', async () => {
    set.mockResolvedValueOnce(null);
    expect((await service.generateDrafts()).created).toHaveLength(0);
    expect(create).not.toHaveBeenCalled();
  });

  it('releases the link when generation fails', async () => {
    create.mockRejectedValueOnce(new Error('db'));
    expect((await service.generateDrafts()).message).toContain('db');
    expect(del).toHaveBeenCalled();
  });

  it('parses feeds, filters topics and detects copying', () => {
    expect(parseFeed(feed)[0]).toMatchObject({
      title: 'Chuyển đổi số tại địa phương',
      link,
    });
    expect(isRelevant('Ứng dụng AI mới')).toBe(true);
    expect(isRelevant('Giá rau hôm nay')).toBe(false);
    const text = Array.from({ length: 25 }, (_, i) => `từ${i}`).join(' ');
    expect(copiesSource(text, text)).toBe(true);
    expect(copiesSource('viết hoàn toàn khác', text)).toBe(false);
  });

  it('only accepts browser push services', async () => {
    const hset = jest.fn();
    const push = new PushService({ getClient: () => ({ hset }) } as never);
    const keys = { p256dh: 'a', auth: 'b' };
    await expect(
      push.subscribe({ endpoint: 'https://169.254.169.254/x', keys }),
    ).rejects.toThrow();
    await push.subscribe({ endpoint: 'https://fcm.googleapis.com/x', keys });
    expect(hset).toHaveBeenCalledTimes(1);
  });
});
