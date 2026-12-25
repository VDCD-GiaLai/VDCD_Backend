import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { TRACKED } from './tracked-tables';

// Không hoàn tác được, chỉ superadmin hoặc hệ thống đụng tới.
// ai_setting chứa khóa API nên không chép vào lịch sử; blog_event chỉ là số đếm
const UNTRACKED = [
  'admin_user',
  'ai_setting',
  'audit_log',
  'blog_event',
  'upload_temp',
];

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
  );

describe('lịch sử thao tác bao đủ bảng', () => {
  const src = join(__dirname, '..', '..');
  const migration = readFileSync(
    join(src, 'database/migrations/1789600000000-AddRowChangeAudit.ts'),
    'utf8',
  );

  it('entity mới phải khai báo có ghi lịch sử hay không', () => {
    const tables = files(src)
      .filter((f) => f.endsWith('.entity.ts'))
      .flatMap((f) =>
        [...readFileSync(f, 'utf8').matchAll(/@Entity\(\s*'(\w+)'/g)].map(
          (m) => m[1],
        ),
      );
    expect(tables.length).toBeGreaterThan(10);
    expect(tables.filter((t) => !TRACKED[t] && !UNTRACKED.includes(t))).toEqual(
      [],
    );
  });

  it('bảng nào khai báo cũng có trigger trong migration', () => {
    expect(
      Object.keys(TRACKED).filter((t) => !migration.includes(`'${t}'`)),
    ).toEqual([]);
  });
});
