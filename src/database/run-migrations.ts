import dataSource from './data-source';

/**
 * Production-safe TypeORM migration runner (`node dist/database/run-migrations.js`).
 *
 * - On a fresh database (CI / new environment): runs all migrations from scratch.
 * - On an existing seeded production database (`admin_user` & `article.order` already present
 *   prior to automated migration tracking): safely baselines historical migrations
 *   (`<= 1789100000000`) so existing data/ordering is never overwritten, then executes
 *   all newer pending migrations inside per-migration transactions.
 */
const BASELINE_CUTOFF_TIMESTAMP = 1789100000000;

function extractTimestamp(migrationName: string): number | null {
  const match = /(\d{13})$/.exec(migrationName);
  return match ? Number(match[1]) : null;
}

async function runMigrations(): Promise<void> {
  console.log('[MIGRATE] Initializing PostgreSQL connection...');
  await dataSource.initialize();

  try {
    await dataSource.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await dataSource.query(`
      CREATE TABLE IF NOT EXISTS "migrations" (
        "id" SERIAL NOT NULL,
        "timestamp" bigint NOT NULL,
        "name" character varying NOT NULL,
        CONSTRAINT "PK_8c82d7f526340ab734260ea46be" PRIMARY KEY ("id")
      )
    `);

    const schemaCheck: Array<{
      has_admin: string | null;
      has_article_order: number | null;
    }> = await dataSource.query(`
      SELECT
        to_regclass('public.admin_user')::text AS has_admin,
        (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'article'
            AND column_name = 'order'
          LIMIT 1
        ) AS has_article_order
    `);

    const isPreSeededDatabase = Boolean(
      schemaCheck[0]?.has_admin && schemaCheck[0]?.has_article_order,
    );

    if (isPreSeededDatabase) {
      let baselinedCount = 0;
      for (const migration of dataSource.migrations) {
        const migrationName = migration.name ?? migration.constructor.name;
        const ts = extractTimestamp(migrationName);
        if (ts !== null && ts <= BASELINE_CUTOFF_TIMESTAMP) {
          const inserted: Array<{ id: number }> = await dataSource.query(
            `
              INSERT INTO "migrations" ("timestamp", "name")
              SELECT $1::bigint, $2::varchar
              WHERE NOT EXISTS (
                SELECT 1 FROM "migrations" WHERE "name" = $2::varchar
              )
              RETURNING "id"
            `,
            [String(ts), migrationName],
          );
          if (inserted.length > 0) {
            baselinedCount += 1;
          }
        }
      }

      if (baselinedCount > 0) {
        console.log(
          `[MIGRATE] Baselined ${baselinedCount} pre-existing schema migration(s).`,
        );
      }
    }

    const executed = await dataSource.runMigrations({ transaction: 'each' });
    if (executed.length === 0) {
      console.log('[MIGRATE] Database schema is already up to date.');
    } else {
      console.log(
        `[MIGRATE] Applied ${executed.length} migration(s): ${executed
          .map((m) => m.name)
          .join(', ')}`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

runMigrations().catch((err: unknown) => {
  console.error('[MIGRATE] Migration failed:', err);
  process.exit(1);
});
