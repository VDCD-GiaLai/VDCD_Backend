import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiSetting1789600000000 implements MigrationInterface {
  name = 'CreateAiSetting1789600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ai_setting" (
        "key" character varying(50) NOT NULL,
        "value" text NOT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ai_setting" PRIMARY KEY ("key")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "ai_setting"`);
  }
}
