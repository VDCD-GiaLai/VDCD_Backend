import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AiSettingsService } from './ai-settings.service';
import { UpdateAiSettingsDto } from './dto/ai-settings.dto';

describe('ai settings', () => {
  const realFetch = global.fetch;
  const rows = new Map<string, string>();
  const service = new AiSettingsService({
    find: async () => [...rows].map(([key, value]) => ({ key, value })),
    save: async ({ key, value }: { key: string; value: string }) =>
      rows.set(key, value),
    delete: async ({ key }: { key: string }) => rows.delete(key),
  } as never);
  const apiKey = 'test-key-0123456789abcdef';

  beforeEach(() => {
    rows.clear();
    process.env.JWT_SECRET = 'unit-test-secret';
    delete process.env.GEMINI_API_KEY;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('stores the key encrypted and never returns it', async () => {
    const view = await service.update({ apiKey });
    expect(rows.get('apiKey')).not.toContain(apiKey);
    expect(JSON.stringify(view)).not.toContain(apiKey);
    expect(view).toMatchObject({ hasApiKey: true, apiKeyHint: '••••cdef' });
    expect((await service.config()).apiKey).toBe(apiKey);
  });

  it('falls back to env when the value is cleared', async () => {
    process.env.GEMINI_API_KEY = 'env-key';
    await service.update({ apiKey });
    await service.update({ apiKey: '' });
    expect((await service.config()).apiKey).toBe('env-key');
  });

  it('switches to the fallback model when the main one is busy', async () => {
    await service.update({
      apiKey,
      model: 'gemini-a',
      fallbackModel: 'gemini-b',
    });
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ status: 200, ok: true });
    global.fetch = fetchMock as never;
    expect((await service.generate({})).ok).toBe(true);
    expect(fetchMock.mock.calls.map(([url]) => url.split('/').pop())).toEqual([
      'gemini-a:generateContent',
      'gemini-a:generateContent',
      'gemini-b:generateContent',
    ]);
  }, 10000);

  it('skips straight to the fallback on quota or timeout', async () => {
    await service.update({
      apiKey,
      model: 'gemini-a',
      fallbackModel: 'gemini-b',
    });
    for (const first of [
      () => Promise.resolve({ status: 429 }),
      () => Promise.reject(new Error('timeout')),
    ]) {
      const fetchMock = jest
        .fn()
        .mockImplementationOnce(first)
        .mockResolvedValueOnce({ status: 200, ok: true });
      global.fetch = fetchMock as never;
      expect((await service.generate({})).ok).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][0]).toContain('gemini-b');
    }
  });

  it('rejects unsafe values', () => {
    const errors = (body: object) =>
      validateSync(plainToInstance(UpdateAiSettingsDto, body)).map(
        (e) => e.property,
      );
    expect(
      errors({
        model: '../x',
        autoBlogCoverUrl: 'https://169.254.169.254/a.jpg',
        autoBlogCount: 9,
      }),
    ).toEqual(['model', 'autoBlogCount', 'autoBlogCoverUrl']);
    expect(errors({ apiKey: '', autoBlogCoverUrl: '' })).toEqual([]);
  });
});
