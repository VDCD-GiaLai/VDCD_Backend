import { PARENTS_FIRST } from './tracked-tables';

interface RowChange {
  table_name: string;
  row_id: string;
  op: 'insert' | 'update' | 'delete';
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

// Một dòng bị đổi nhiều lần trong cùng thao tác chỉ cần lùi một lần
export function netChanges<T extends RowChange>(changes: T[]): T[] {
  const rows = new Map<string, T>();
  for (const change of changes) {
    const key = `${change.table_name}:${change.row_id}`;
    const first = rows.get(key);
    rows.set(key, first ? { ...change, before: first.before } : change);
  }
  return [...rows.values()].flatMap((c) => {
    if (!c.before && !c.after) return [];
    const op = !c.before ? 'insert' : !c.after ? 'delete' : 'update';
    return [{ ...c, op }];
  });
}

/**
 * Gỡ dòng mới thêm, rồi chèn lại dòng đã xoá (cha trước), cuối cùng trả dữ liệu
 * cũ cho dòng bị sửa (gồm liên kết bị database tự đặt về trống khi xoá cha).
 */
export function undoOrder<T extends RowChange>(changes: T[]): T[] {
  const rank = (c: T) => {
    const i = PARENTS_FIRST.indexOf(c.table_name);
    return i < 0 ? PARENTS_FIRST.length : i;
  };
  const of = (op: RowChange['op']) => changes.filter((c) => c.op === op);
  return [
    ...of('insert').reverse(),
    ...of('delete').sort((a, b) => rank(a) - rank(b)),
    ...of('update').reverse(),
  ];
}
