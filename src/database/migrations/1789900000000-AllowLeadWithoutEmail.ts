import { MigrationInterface, QueryRunner } from 'typeorm';

/** Khách để lại số điện thoại trong khung chat không có email */
export class AllowLeadWithoutEmail1789900000000 implements MigrationInterface {
  name = 'AllowLeadWithoutEmail1789900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "lead" ALTER COLUMN "email" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Giữ lại lead từ chat: email rỗng thay vì xóa dòng
    await queryRunner.query(
      `UPDATE "lead" SET "email" = '' WHERE "email" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "lead" ALTER COLUMN "email" SET NOT NULL`,
    );
  }
}
