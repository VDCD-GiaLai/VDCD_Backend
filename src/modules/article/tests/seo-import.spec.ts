import { SeoService } from '../seo.service';

const page = (body: string) =>
  `<title>T</title><script type="application/ld+json">{}</script><article><h1>H</h1>${body}</article>`;

describe('SeoService.importArticles (dry run)', () => {
  const qb = {
    select: () => qb,
    where: () => qb,
    orderBy: () => qb,
    getRawMany: () => Promise.resolve([]),
  };
  const repo = {
    createQueryBuilder: () => qb,
    count: () => Promise.resolve(0),
    exists: ({ where }: { where: { slug: string } }) =>
      Promise.resolve(where.slug === 'cu'),
    save: jest.fn(),
  };
  const service = new SeoService({ getRepository: () => repo } as never);

  it('bỏ qua script ngoài bài, chặn script trong bài, báo trùng', async () => {
    const out = await service.importArticles({
      tag: 'VR360',
      dryRun: true,
      files: [
        { name: '01-moi.html', html: page('<p>ok</p>') },
        { name: '02-cu.html', html: page('<p>ok</p>') },
        { name: '03-xau.html', html: page('<p><img onerror="x()"></p>') },
      ],
    });
    expect(out.map((r) => r.status)).toEqual(['new', 'exists', 'error']);
    expect(repo.save).not.toHaveBeenCalled();
  });
});
