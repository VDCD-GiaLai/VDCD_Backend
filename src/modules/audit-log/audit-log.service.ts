import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog, Snapshot } from './audit-log.entity';
import { PaginationDto } from '../../common/dto/pagination.dto';

// Đường dẫn API -> bảng chính và các bảng con bị xoá theo (ON DELETE CASCADE)
const TABLES: Record<
  string,
  { table: string; children?: { table: string; fk: string }[] }
> = {
  articles: { table: 'article' },
  programs: { table: 'program' },
  solutions: { table: 'solution' },
  projects: {
    table: 'project',
    children: [{ table: 'project_image', fk: 'project_id' }],
  },
  slides: {
    table: 'slide',
    children: [{ table: 'slide_detail_blog', fk: 'slide_id' }],
  },
  'slide-detail-blogs': { table: 'slide_detail_blog' },
  partners: { table: 'partner' },
  'page-banners': { table: 'page_banner' },
  provinces: { table: 'province' },
  'operation-fields': { table: 'operation_field' },
  jobs: { table: 'job' },
  leads: { table: 'lead' },
  contacts: { table: 'contact' },
};

const SKIPPED = ['auth/login', 'auth/refresh', 'auth/logout'];

export interface AuditEntry {
  userId: string;
  userEmail: string;
  action: 'create' | 'update' | 'delete';
  resource: string;
  resourceId: string | null;
  path: string;
  target?: {
    table: string;
    id: string;
    children?: { table: string; fk: string }[];
  };
}

interface AuditRequest {
  method: string;
  originalUrl: string;
  user?: { id: string; email: string };
}

@Injectable()
export class AuditLogService {
  constructor(
    @InjectRepository(AuditLog)
    private repo: Repository<AuditLog>,
  ) {}

  describe({ method, originalUrl, user }: AuditRequest): AuditEntry | null {
    if (!user || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return null;
    }
    const path = originalUrl.split('?')[0].replace(/^\/api\/v1\//, '');
    if (SKIPPED.includes(path) || path.startsWith('admin/audit-logs')) {
      return null;
    }
    const parts = path.replace(/^admin\//, '').split('/');
    const [resource, id] = parts;
    // Tải ảnh lên diễn ra liên tục, chỉ ghi thao tác xoá và đổi tên
    if (resource === 'upload' && method === 'POST') return null;

    const isImage = parts[2] === 'images' && !!parts[3];
    const action =
      method === 'DELETE' ? 'delete' : method === 'POST' ? 'create' : 'update';

    let target: AuditEntry['target'];
    if (action === 'delete') {
      if (isImage) target = { table: 'project_image', id: parts[3] };
      else if (parts.length === 2 && TABLES[resource]) {
        target = { id, ...TABLES[resource] };
      }
    }

    return {
      userId: user.id,
      userEmail: user.email,
      action,
      resource: isImage ? 'project-images' : resource,
      resourceId: (isImage ? parts[3] : id) ?? null,
      path: `${method} ${path}`,
      target,
    };
  }

  async snapshot({ target }: AuditEntry): Promise<Snapshot | null> {
    if (!target) return null;
    // Tên bảng và cột lấy từ hằng số ở trên, chỉ id đến từ request
    const read = async (table: string, column: string) => {
      const found: { row: Record<string, unknown> }[] = await this.repo.query(
        `SELECT to_jsonb(t) AS row FROM "${table}" t WHERE t."${column}"::text = $1`,
        [target.id],
      );
      return { table, rows: found.map((f) => f.row) };
    };
    const main = await read(target.table, 'id');
    if (!main.rows.length) return null;
    const children = await Promise.all(
      (target.children ?? []).map((c) => read(c.table, c.fk)),
    );
    return [main, ...children.filter((c) => c.rows.length)];
  }

  async record(
    entry: AuditEntry,
    snapshot: Snapshot | null,
    response: unknown,
  ) {
    const body = ((response as { data?: unknown })?.data ?? response) as
      Record<string, unknown> | undefined;
    const source = snapshot?.[0].rows[0] ?? body;
    const label = [
      'title',
      'name',
      'full_name',
      'fullName',
      'username',
      'email',
    ]
      .map((key) => source?.[key])
      .find((v): v is string => typeof v === 'string' && !!v);
    const ownAccount = entry.path.includes('password')
      ? 'Đổi mật khẩu'
      : 'Đổi thông tin';
    const data: AuditEntry = { ...entry };
    delete data.target;

    await this.repo.save({
      ...data,
      resourceId:
        data.resourceId ?? (typeof body?.id === 'string' ? body.id : null),
      label:
        entry.resource === 'auth' ? ownAccount : (label?.slice(0, 500) ?? null),
      snapshot,
    } as AuditLog);
  }

  async findAll({ page = 1, limit = 10 }: PaginationDto) {
    const [rows, total] = await this.repo
      .createQueryBuilder('a')
      .addSelect('a.snapshot')
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const data = rows.map(({ snapshot, ...row }) => ({
      ...row,
      canRestore: !!snapshot && !row.restoredAt,
    }));
    return { data, total, page, limit };
  }

  async restore(id: string) {
    const log = await this.repo
      .createQueryBuilder('a')
      .addSelect('a.snapshot')
      .where('a.id = :id', { id })
      .getOne();
    if (!log) throw new NotFoundException('Không tìm thấy bản ghi lịch sử');
    if (!log.snapshot || log.restoredAt) {
      throw new BadRequestException('Bản ghi này không khôi phục được');
    }

    try {
      await this.repo.manager.transaction(async (manager) => {
        for (const { table, rows } of log.snapshot!) {
          for (const row of rows) {
            await manager.query(
              `INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}", $1::jsonb)`,
              [JSON.stringify(row)],
            );
          }
        }
        await manager.update(AuditLog, id, { restoredAt: new Date() });
      });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === '23505') {
        throw new ConflictException(
          'Đã có dữ liệu trùng (đường dẫn hoặc mã). Đổi tên bản mới rồi khôi phục lại',
        );
      }
      if (code === '23503') {
        throw new ConflictException(
          'Dữ liệu liên kết đã bị xoá. Khôi phục dữ liệu đó trước',
        );
      }
      throw err;
    }
    return { message: 'Đã khôi phục' };
  }
}
