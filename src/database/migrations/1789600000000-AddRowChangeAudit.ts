import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Database tự ghi dữ liệu trước/sau của từng dòng trên mọi bảng nội dung.
 * Người thực hiện được backend gắn vào biến phiên app.audit (JSON).
 */
// Tài khoản, lịch sử và file tạm không nằm trong danh sách
const TABLES = [
  'article',
  'program',
  'solution',
  'project',
  'project_image',
  'slide',
  'slide_detail_blog',
  'partner',
  'page_banner',
  'province',
  'operation_field',
  'job',
  'organization',
  'mega_menu',
  'seo_widget',
  'media_trash',
];
// Khách tự gửi trên website, không ghi lúc khách tạo
const INBOX = ['lead', 'contact'];

export class AddRowChangeAudit1789600000000 implements MigrationInterface {
  name = 'AddRowChangeAudit1789600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "audit_log" ALTER COLUMN "user_id" DROP NOT NULL`,
    );
    await queryRunner.query(`
      CREATE TABLE "audit_change" (
        "id" BIGSERIAL PRIMARY KEY,
        "action_id" uuid NOT NULL,
        "table_name" text NOT NULL,
        "row_id" text NOT NULL,
        "op" text NOT NULL,
        "before" jsonb,
        "after" jsonb,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_change_action" ON "audit_change" ("action_id")`,
    );
    // Ảnh bị xoá trong thư viện chỉ được ẩn, file vẫn còn trên ImageKit
    await queryRunner.query(`
      CREATE TABLE "media_trash" (
        "file_id" text PRIMARY KEY,
        "name" text NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE FUNCTION audit_row_change() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE
        ctx jsonb := nullif(current_setting('app.audit', true), '')::jsonb;
        old_row jsonb;
        new_row jsonb;
        row_data jsonb;
        action uuid;
        row_key text;
      BEGIN
        IF TG_OP = 'INSERT' AND ctx IS NULL AND TG_TABLE_NAME IN ('lead', 'contact') THEN
          RETURN NULL;
        END IF;
        IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(OLD) - 'password_hash'; END IF;
        IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(NEW) - 'password_hash'; END IF;
        IF TG_OP = 'UPDATE' AND old_row - 'updated_at' = new_row - 'updated_at' THEN
          RETURN NULL;
        END IF;
        row_data := coalesce(new_row, old_row);
        row_key := coalesce(row_data ->> 'id', row_data ->> 'tag', row_data ->> 'file_id');
        -- Sửa ngoài ứng dụng (script, psql): gom theo transaction, vẫn được ghi
        action := coalesce(
          (ctx ->> 'actionId')::uuid,
          md5(txid_current()::text || now()::text)::uuid
        );
        INSERT INTO audit_log (id, user_id, user_email, action, resource, resource_id, label, path)
        VALUES (
          action,
          (ctx ->> 'userId')::uuid,
          coalesce(ctx ->> 'email', 'Hệ thống hoặc sửa trực tiếp'),
          CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'DELETE' THEN 'delete' ELSE 'update' END,
          TG_TABLE_NAME,
          row_key,
          left(coalesce(row_data ->> 'title', row_data ->> 'name', row_data ->> 'full_name'), 500),
          coalesce(ctx ->> 'path', 'Sửa trực tiếp trên database')
        )
        ON CONFLICT (id) DO NOTHING;
        INSERT INTO audit_change (action_id, table_name, row_id, op, before, after)
        VALUES (action, TG_TABLE_NAME, row_key, lower(TG_OP), old_row, new_row);
        RETURN NULL;
      END $$
    `);
    for (const table of [...TABLES, ...INBOX]) {
      await queryRunner.query(`
        CREATE TRIGGER "audit_${table}" AFTER INSERT OR UPDATE OR DELETE ON "${table}"
        FOR EACH ROW EXECUTE FUNCTION audit_row_change()
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [...TABLES, ...INBOX]) {
      await queryRunner.query(`DROP TRIGGER "audit_${table}" ON "${table}"`);
    }
    await queryRunner.query(`DROP FUNCTION audit_row_change`);
    await queryRunner.query(`DROP TABLE "media_trash"`);
    await queryRunner.query(`DROP TABLE "audit_change"`);
  }
}
