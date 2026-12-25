import { netChanges, undoOrder } from './audit-undo';

const change = (
  table_name: string,
  row_id: string,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
) => ({ table_name, row_id, op: 'update' as const, before, after });

describe('thứ tự hoàn tác', () => {
  it('chèn lại cha trước con, sau đó mới trả liên kết', () => {
    const steps = undoOrder(
      netChanges([
        change('project_image', 'i', { id: 'i' }, null),
        change('article', 'a', { project_id: 'p' }, { project_id: null }),
        change('project', 'p', { id: 'p' }, null),
      ]),
    );
    expect(steps.map((s) => `${s.op} ${s.table_name}`)).toEqual([
      'delete project',
      'delete project_image',
      'update article',
    ]);
  });

  it('gộp nhiều lần đổi trên một dòng', () => {
    expect(
      netChanges([
        change('slide', 's', null, { title: 'a' }),
        change('slide', 's', { title: 'a' }, { title: 'b' }),
      ]),
    ).toEqual([
      { ...change('slide', 's', null, { title: 'b' }), op: 'insert' },
    ]);
    expect(
      netChanges([
        change('slide', 's', null, {}),
        change('slide', 's', {}, null),
      ]),
    ).toEqual([]);
  });
});
