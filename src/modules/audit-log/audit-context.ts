import { AsyncLocalStorage } from 'async_hooks';
import { DataSource } from 'typeorm';

export interface AuditContext {
  actionId: string;
  userId: string;
  email: string;
  path: string;
}

export const auditContext = new AsyncLocalStorage<AuditContext>();

type Connection = {
  auditValue?: string;
  query: (sql: string, params: unknown[]) => Promise<unknown>;
};

/**
 * Mọi truy vấn TypeORM đều đi qua createQueryRunner, nên gắn người thực hiện
 * tại đây là đủ cho cả save, query builder, transaction và SQL thuần.
 * Kết nối trong pool được dùng lại nên luôn đặt lại, kể cả khi không có ai.
 */
export function bindAuditContext(dataSource: DataSource) {
  const createQueryRunner = dataSource.createQueryRunner.bind(dataSource);
  dataSource.createQueryRunner = (mode) => {
    const runner = createQueryRunner(mode);
    const connect = runner.connect.bind(runner);
    runner.connect = async () => {
      const connection = (await connect()) as Connection;
      const context = auditContext.getStore();
      const value = context ? JSON.stringify(context) : '';
      if ((connection.auditValue ?? '') !== value) {
        connection.auditValue = value;
        await connection.query("SELECT set_config('app.audit', $1, false)", [
          value,
        ]);
      }
      return connection;
    };
    return runner;
  };
}
