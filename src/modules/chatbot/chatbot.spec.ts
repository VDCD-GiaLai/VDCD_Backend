import {
  ChatbotService,
  sameSecret,
  typedPhone,
  withoutPromise,
} from './chatbot.service';
import { cosine, textOf } from './knowledge.service';

const redis = () => {
  const kv = new Map<string, unknown>();
  const list: string[] = [];
  return {
    set: jest.fn((key: string) => {
      if (kv.has(key)) return Promise.resolve(null);
      kv.set(key, 1);
      return Promise.resolve('OK');
    }),
    incr: jest.fn((key: string) => {
      kv.set(key, ((kv.get(key) as number) ?? 0) + 1);
      return Promise.resolve(kv.get(key));
    }),
    expire: jest.fn(),
    lrange: jest.fn(() => Promise.resolve([...list])),
    rpush: jest.fn((_: string, ...v: string[]) => list.push(...v)),
    ltrim: jest.fn(),
    kv,
  };
};

const reply = (body: object) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }],
    }),
  );

function setup(answer: object = { reply: 'Chào', handoff: false, phone: '' }) {
  const client = redis();
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  global.fetch = jest.fn((url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return Promise.resolve(new Response('{}'));
  });
  const config = {
    enabled: true,
    tone: 'ngắn gọn',
    chatwootUrl: 'http://chat.test',
    botToken: 'bot-token',
    secret: 's',
  };
  const generate = jest.fn(() => Promise.resolve(reply(answer)));
  const createFromChat = jest.fn(() => Promise.resolve({}));
  const service = new ChatbotService(
    { config: () => Promise.resolve(config) } as never,
    {
      all: () => Promise.resolve([]),
      embed: () => Promise.resolve([[1]]),
    } as never,
    { generate } as never,
    { createFromChat } as never,
    { getClient: () => client } as never,
  );
  const actions = () =>
    calls.map((c) => c.url.split('/').pop() + (c.body.private ? ':note' : ''));
  return { service, config, generate, createFromChat, actions, calls, client };
}

const incoming = (content: string, id = 1) => ({
  id,
  event: 'message_created',
  message_type: 'incoming',
  content,
  account: { id: 1 },
  conversation: { id: 7, status: 'pending' },
});

describe('chatbot', () => {
  it('trả lời khi cuộc chat đang chờ', async () => {
    const t = setup();
    await t.service.accept(incoming('xin chào'));
    expect(t.actions()).toEqual(['messages']);
    expect(t.calls[0].url).toBe(
      'http://chat.test/api/v1/accounts/1/conversations/7/messages',
    );
  });

  it('im khi người trực đang tiếp, và chuyển khi nhân viên chen vào', async () => {
    const t = setup();
    await t.service.accept({
      ...incoming('hỏi'),
      conversation: { id: 7, status: 'open' },
    });
    expect(t.generate).not.toHaveBeenCalled();
    await t.service.accept({
      ...incoming('em đây'),
      message_type: 'outgoing',
      sender: { type: 'user' },
    });
    expect(t.actions()).toEqual(['toggle_status']);
  });

  it('khách để lại số: ghi lead, ghi chú nội bộ, chuyển người', async () => {
    const t = setup({ reply: 'Dạ', handoff: false, phone: '0905 000 111' });
    await t.service.accept(incoming('số mình 0905.000.111'));
    expect(t.createFromChat).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '0905000111' }),
    );
    expect(t.actions()).toEqual(['messages', 'messages:note', 'toggle_status']);
  });

  it('không xử lý lại cùng một tin', async () => {
    const t = setup();
    await t.service.accept(incoming('a b', 5));
    await t.service.accept(incoming('a b', 5));
    expect(t.generate).toHaveBeenCalledTimes(1);
  });

  it('tắt bot hoặc nhắn quá nhiều thì chuyển người, không gọi AI', async () => {
    const off = setup();
    off.config.enabled = false;
    await off.service.accept(incoming('hỏi'));
    expect(off.actions()).toEqual(['toggle_status']);
    const flood = setup();
    flood.client.kv.set('chatbot:chat:7', 20);
    await flood.service.accept(incoming('hỏi'));
    expect(flood.generate).not.toHaveBeenCalled();
    expect(flood.actions()).toEqual(['toggle_status']);
  });

  it('AI lỗi thì xin lỗi và chuyển người', async () => {
    const t = setup();
    t.generate.mockRejectedValueOnce(new Error('503'));
    await t.service.accept(incoming('hỏi'));
    expect(t.actions()).toEqual(['messages', 'toggle_status']);
  });

  it('chỉ nhận số khách thực sự gõ và so khóa đúng', () => {
    expect(typedPhone('0905000111', 'gọi 0905 000 111')).toBe('0905000111');
    expect(typedPhone('0999999999', 'gọi 0905 000 111')).toBe('');
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abd', 'abc')).toBe(false);
    expect(sameSecret(undefined, '')).toBe(false);
    expect(sameSecret(['abc'], 'abc')).toBe(false);
  });

  it('cắt lời hứa thời điểm gọi lại', () => {
    expect(
      withoutPromise('Nhân viên sẽ liên hệ lại trong thời gian sớm nhất ạ.'),
    ).toBe('Nhân viên sẽ liên hệ lại ạ.');
    expect(withoutPromise('Bên em sẽ gọi lại ngay.')).toBe(
      'Bên em sẽ gọi lại.',
    );
    expect(withoutPromise('Nhà số ngay đầu ngõ.')).toBe('Nhà số ngay đầu ngõ.');
  });

  it('lấy chữ từ khối nội dung và so độ giống', () => {
    expect(
      textOf({ blocks: [{ text: '<b>Xin</b> chào', url: 'http://a b' }] }),
    ).toEqual(['Xin chào']);
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
  });
});
