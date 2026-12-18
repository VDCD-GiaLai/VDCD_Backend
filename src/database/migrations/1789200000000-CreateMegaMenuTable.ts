import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMegaMenuTable1789200000000 implements MigrationInterface {
  name = 'CreateMegaMenuTable1789200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "mega_menu" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "activities" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "solutions" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "default_solution_id" character varying(120),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mega_menu" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "mega_menu"`);
  }
}
