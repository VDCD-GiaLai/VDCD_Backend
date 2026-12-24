import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLog1789500000000 implements MigrationInterface {
  name = 'CreateAuditLog1789500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "user_email" character varying(255) NOT NULL,
        "action" character varying(20) NOT NULL,
        "resource" character varying(50) NOT NULL,
        "resource_id" character varying(100),
        "label" character varying(500),
        "path" character varying(500) NOT NULL,
        "snapshot" jsonb,
        "restored_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_log" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_created_at" ON "audit_log" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_log"`);
  }
}
