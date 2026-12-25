import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddArticleRejectedReason1789700000000 implements MigrationInterface {
  name = 'AddArticleRejectedReason1789700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "article" ADD COLUMN IF NOT EXISTS "rejected_reason" character varying(500)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "article" DROP COLUMN IF EXISTS "rejected_reason"`,
    );
  }
}
