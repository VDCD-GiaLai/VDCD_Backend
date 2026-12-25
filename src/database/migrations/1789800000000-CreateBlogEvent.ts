import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBlogEvent1789800000000 implements MigrationInterface {
  name = 'CreateBlogEvent1789800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "blog_event" (
        "id" BIGSERIAL PRIMARY KEY,
        "article_id" uuid NOT NULL REFERENCES "article"("id") ON DELETE CASCADE,
        "type" character varying(10) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_blog_event_created" ON "blog_event" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "blog_event"`);
  }
}
