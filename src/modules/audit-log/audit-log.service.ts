import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { diffRows } from './audit-diff';
import { netChanges, undoOrder } from './audit-undo';
import { TRACKED } from './tracked-tables';
import { EntityManager, Repository } from 'typeorm';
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

const SKIPPED = [
  'auth/login',
  'auth/refresh',
  'auth/logout',
  // Chỉ gọi AI, không đổi dữ liệu
  'admin/chatbot/ask',
  'admin/ai/test',
  'admin/ai/smart-import',
  // Lượt đọc blog công khai
  'blog-events',
];

interface Change {
  action_id: string;
  table_name: string;
  row_id: string;
  op: 'insert' | 'update' | 'delete';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface AuditEntry {
  id: string;
  userId: string;
  userEmail: string;
  action: 'create' | 'update' | 'delete' | 'undo';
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
    if (SKIPPED.includes(path)) return null;
    const undo = /^admin\/audit-logs\/([^/]+)\/(undo|restore)$/.exec(path);
    if (undo) {
      return {
        id: randomUUID(),
        userId: user.id,
        userEmail: user.email,
        action: 'undo',
        resource: 'history',
        resourceId: undo[1],
        path: `${method} ${path}`,
      };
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
      id: randomUUID(),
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

    if (entry.action === 'undo' && entry.resourceId) {
      const original = await this.repo.findOneBy({ id: entry.resourceId });
      data.resource = original?.resource ?? data.resource;
    }
    // Trigger có thể đã tạo dòng cùng id, save sẽ cập nhật lại cho đầy đủ
    await this.repo.save({
      ...data,
      resourceId:
        data.resourceId ?? (typeof body?.id === 'string' ? body.id : null),
      label:
        entry.resource === 'auth' ? ownAccount : (label?.slice(0, 500) ?? null),
      snapshot,
    } as AuditLog);
  }

  private changesOf(ids: string[]): Promise<Change[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.repo.query(
      `SELECT * FROM audit_change WHERE action_id = ANY($1::uuid[]) ORDER BY id`,
      [ids],
    );
  }

  private canUndo(log: AuditLog, changes: Change[]) {
    return (
      !log.restoredAt &&
      // Đổi tên file trên ImageKit thì không lùi lại được bằng dữ liệu
      !log.path.endsWith('/rename') &&
      changes.length > 0 &&
      changes.every((c) => c.table_name in TRACKED)
    );
  }

  private describeChange(change: Change) {
    const row = change.after ?? change.before;
    const title = ['title', 'name', 'full_name', 'page_key', 'caption', 'tag']
      .map((key) => row?.[key])
      .find((v): v is string => typeof v === 'string' && !!v);
    // Thêm vào thùng rác ảnh nghĩa là xoá ảnh
    const trashed =
      change.table_name === 'media_trash' && change.op !== 'delete';
    return {
      op: trashed ? ('delete' as const) : change.op,
      table: change.table_name,
      title: title ?? change.row_id,
      fields: trashed ? [] : diffRows(change.before, change.after),
    };
  }

  // Dòng đại diện cho thao tác, bỏ qua các dòng liên quan bị đổi theo
  private mainChange(log: { resource: string }, changes: Change[]) {
    const table = TABLES[log.resource]?.table ?? log.resource;
    return changes.find((c) => c.table_name === table) ?? changes[0];
  }

  async findAll({ page = 1, limit = 10 }: PaginationDto) {
    const [rows, total] = await this.repo
      .createQueryBuilder('a')
      .addSelect('a.snapshot')
      .orderBy('a.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const changes = await this.changesOf(rows.map((r) => r.id));
    const data = rows.map(({ snapshot, ...row }) => {
      const own = changes.filter((c) => c.action_id === row.id);
      const fields = own
        .filter((c) => c.op === 'update')
        .flatMap((c) => this.describeChange(c).fields.map((f) => f.label));
      const found = this.mainChange(row, own);
      // Loại và tên lấy theo dữ liệu thật, vì POST publish không phải là "tạo"
      const main = found && this.describeChange(found);
      return {
        ...row,
        action:
          !main || row.action === 'undo'
            ? row.action
            : (
                {
                  insert: 'create',
                  update: 'update',
                  delete: 'delete',
                } as const
              )[main.op],
        label: main?.title ?? row.label,
        summary: [...new Set(fields)].join(', '),
        changeCount: own.length,
        canUndo: this.canUndo(row as AuditLog, own),
        canRestore: !own.length && !!snapshot && !row.restoredAt,
      };
    });
    return { data, total, page, limit };
  }

  async findOne(id: string) {
    const log = await this.repo.findOneBy({ id });
    if (!log) throw new NotFoundException('Không tìm thấy bản ghi lịch sử');
    const changes = await this.changesOf([id]);
    return { ...log, changes: changes.map((c) => this.describeChange(c)) };
  }

  async undo(id: string, force = false) {
    const log = await this.repo.findOneBy({ id });
    if (!log) throw new NotFoundException('Không tìm thấy bản ghi lịch sử');
    const changes = await this.changesOf([id]);
    if (!this.canUndo(log, changes)) {
      throw new BadRequestException('Thao tác này không hoàn tác được');
    }

    await this.apply(async (manager) => {
      const steps = undoOrder(netChanges(changes));
      // Kiểm tra hết rồi mới sửa, vì xoá dòng cha làm database tự đổi dòng con
      const exists = new Set<(typeof steps)[number]>();
      for (const change of steps) {
        const { table_name: table, row_id: rowId, before, after } = change;
        // Tên bảng và khoá lấy từ TRACKED
        const found: { same: boolean }[] = await manager.query(
          `SELECT to_jsonb(t) - 'updated_at' = $2::jsonb - 'updated_at' AS same
             FROM "${table}" t WHERE t."${TRACKED[table]}"::text = $1 FOR UPDATE`,
          [rowId, JSON.stringify(after ?? before)],
        );
        if (found[0]) exists.add(change);
        const changedSince =
          change.op === 'delete' ? !!found[0] : !found[0]?.same;
        if (changedSince && !force) {
          throw new ConflictException(
            'Dữ liệu đã được sửa sau thao tác này. Hoàn tác sẽ ghi đè các thay đổi mới hơn',
          );
        }
      }

      for (const change of steps) {
        const { table_name: table, row_id: rowId, before } = change;
        const key = TRACKED[table];
        // Tên cột do trigger ghi
        if (change.op === 'insert') {
          await manager.query(
            `DELETE FROM "${table}" WHERE "${key}"::text = $1`,
            [rowId],
          );
        } else if (exists.has(change)) {
          const columns = Object.keys(before!)
            .map((c) => `"${c}"`)
            .join(', ');
          await manager.query(
            `UPDATE "${table}" SET (${columns}) =
               (SELECT ${columns} FROM jsonb_populate_record(NULL::"${table}", $1::jsonb))
             WHERE "${key}"::text = $2`,
            [JSON.stringify(before), rowId],
          );
        } else {
          await manager.query(
            `INSERT INTO "${table}" SELECT * FROM jsonb_populate_record(NULL::"${table}", $1::jsonb)`,
            [JSON.stringify(before)],
          );
        }
      }
      await manager.update(AuditLog, id, { restoredAt: new Date() });
    });
    return { message: 'Đã hoàn tác' };
  }

  // Chạy trong transaction và đổi lỗi ràng buộc thành thông báo dễ hiểu
  private async apply(work: (manager: EntityManager) => Promise<void>) {
    try {
      await this.repo.manager.transaction(work);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === '23505') {
        throw new ConflictException(
          'Đã có dữ liệu trùng (đường dẫn hoặc mã). Đổi tên bản mới rồi thử lại',
        );
      }
      if (code === '23503') {
        throw new ConflictException(
          'Dữ liệu liên kết đã bị xoá. Khôi phục dữ liệu đó trước',
        );
      }
      throw err;
    }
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

    await this.apply(async (manager) => {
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
    return { message: 'Đã khôi phục' };
  }
}
