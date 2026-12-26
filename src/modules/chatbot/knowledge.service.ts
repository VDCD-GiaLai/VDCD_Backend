import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { IsNull, Not, Repository } from 'typeorm';
import { AiSettingsService } from '../ai-settings/ai-settings.service';
import { Article } from '../article/entities/article.entity';
import { SEO_CATEGORY } from '../article/seo.service';
import { Program } from '../program/entities/program.entity';
import { Project } from '../project/entities/project.entity';
import { RedisService } from '../redis/redis.service';
import { Solution } from '../solution/entities/solution.entity';

const EMBED_MODEL = 'gemini-embedding-001';
const BATCH = 20;
const FRESH_MS = 10 * 60_000;
const RETRY_MS = 70_000;
const CACHE_TTL = 30 * 24 * 3600;

export type DocKind = 'solution' | 'project' | 'program' | 'article';

export interface Doc {
  kind: DocKind;
  title: string;
  url: string;
  text: string;
  vector?: number[];
}

/** Gom mọi đoạn chữ trong khối nội dung, bỏ thẻ HTML và đường dẫn */
export function textOf(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') {
    const text = node
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.includes(' ') && !/^https?:/.test(text)) out.push(text);
  } else if (node && typeof node === 'object') {
    Object.values(node).forEach((value) => textOf(value, out));
  }
  return out;
}

export function cosine(a: number[], b: number[]): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return ab / (Math.sqrt(aa * bb) || 1);
}

/** Kho tri thức của bot: CHỈ nội dung đã đăng công khai */
@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);
  private docs: Doc[] = [];
  private expiresAt = 0;
  private building?: Promise<void>;

  constructor(
    @InjectRepository(Solution)
    private readonly solutions: Repository<Solution>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Program) private readonly programs: Repository<Program>,
    @InjectRepository(Article) private readonly articles: Repository<Article>,
    private readonly ai: AiSettingsService,
    private readonly redis: RedisService,
  ) {}

  /** Có bản cũ thì dùng ngay, làm mới ở nền */
  async all(): Promise<Doc[]> {
    if (Date.now() > this.expiresAt) {
      this.building ??= this.build().finally(() => (this.building = undefined));
      if (!this.docs.length) await this.building;
      else this.building.catch(() => undefined);
    }
    return this.docs;
  }

  async embed(texts: string[], taskType: string): Promise<number[][]> {
    const { apiKey } = await this.ai.config();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model: `models/${EMBED_MODEL}`,
            content: { parts: [{ text }] },
            taskType,
            outputDimensionality: 768,
          })),
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!res.ok) throw new Error(`Gemini embedding ${res.status}`);
    const body = (await res.json()) as { embeddings: { values: number[] }[] };
    return body.embeddings.map((e) => e.values);
  }

  private async build() {
    const docs = await this.load();
    const redis = this.redis.getClient();
    const keys = docs.map(
      (d) =>
        `chatbot:emb:${createHash('sha1').update(`${d.title}\n${d.text}`).digest('hex')}`,
    );
    const cached = keys.length ? await redis.mget(...keys) : [];
    cached.forEach((value, i) => {
      if (value) docs[i].vector = JSON.parse(value) as number[];
    });
    const missing = docs.map((_, i) => i).filter((i) => !docs[i].vector);
    let complete = true;
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      try {
        const vectors = await this.embed(
          batch.map((n) => `${docs[n].title}\n${docs[n].text}`),
          'RETRIEVAL_DOCUMENT',
        );
        for (const [j, n] of batch.entries()) {
          docs[n].vector = vectors[j];
          await redis.set(keys[n], JSON.stringify(vectors[j]), 'EX', CACHE_TTL);
        }
      } catch (error) {
        // Hết hạn mức thì dùng phần đã có, lần sau làm tiếp
        this.logger.warn(`Chưa lập xong kho tri thức: ${String(error)}`);
        complete = false;
        break;
      }
    }
    this.docs = docs;
    this.expiresAt = Date.now() + (complete ? FRESH_MS : RETRY_MS);
  }

  private async load(): Promise<Doc[]> {
    const site = (
      process.env.SITE_URL ?? 'https://www.doimoisangtaogialai.vn'
    ).replace(/\/+$/, '');
    const published = { isPublished: true };
    const [solutions, projects, programs, articles] = await Promise.all([
      this.solutions.find({ where: published }),
      this.projects.find({ where: published, relations: { province: true } }),
      this.programs.find({ where: published }),
      this.articles.find({
        where: [
          { ...published, category: IsNull() },
          { ...published, category: Not(SEO_CATEGORY) },
        ],
      }),
    ]);
    const doc = (
      kind: DocKind,
      path: string,
      item: { title: string; slug: string },
      parts: unknown[],
    ): Doc => ({
      kind,
      title: item.title,
      url: `${site}/${path}/${item.slug.replace(/^\/+|\/+$/g, '')}`,
      text: textOf(parts).join(' ').slice(0, 2500),
    });
    return [
      ...solutions.map((s) =>
        doc('solution', 'solution', s, [s.shortDescription, s.content]),
      ),
      // Gắn tỉnh vào tên để trả lời được "dự án nào ở Gia Lai"
      ...projects.map((p) => {
        const found = doc('project', 'projects', p, [p.overview, p.content]);
        return p.province
          ? { ...found, title: `${p.title} (${p.province.name})` }
          : found;
      }),
      ...programs.map((p) =>
        doc('program', 'programs', p, [
          (p as unknown as Record<string, unknown>).shortDescription,
          (p as unknown as Record<string, unknown>).content,
        ]),
      ),
      ...articles.map((a) =>
        doc('article', a.category === 'Blog' ? 'blog' : 'news', a, [
          a.excerpt,
          a.content,
        ]),
      ),
    ];
  }
}
