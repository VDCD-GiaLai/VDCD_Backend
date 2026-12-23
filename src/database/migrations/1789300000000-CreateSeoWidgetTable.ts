import { MigrationInterface, QueryRunner } from 'typeorm';

const GROUPS: [string, string][] = [
  ['Đánh số nhà', 'danh-so-nha-tu-dong'],
  ['Camera AI', 'ai'],
  ['Data Center', 'data-center'],
  ['VR360', 'vr360'],
  ['Trạm cân điện tử', 'smartscale'],
  ['Khảo sát địa hình', 'uav'],
];

export class CreateSeoWidgetTable1789300000000 implements MigrationInterface {
  name = 'CreateSeoWidgetTable1789300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "seo_widget" (
        "tag" character varying(255) NOT NULL,
        "config" jsonb NOT NULL,
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_seo_widget" PRIMARY KEY ("tag")
      )
    `);
    for (const [tag, solution] of GROUPS) {
      const config = {
        enabled: true,
        kicker: 'Khám phá thêm',
        title: 'Giải pháp, hoạt động và tin tức',
        variant: 'grid',
        columns: 3,
        showImage: true,
        position: 30,
        solutionSlugs: [solution],
        programCount: 2,
        newsCount: 3,
        pinned: [],
      };
      await queryRunner.query(
        `INSERT INTO "seo_widget" ("tag", "config") VALUES ($1, $2) ON CONFLICT ("tag") DO NOTHING`,
        [tag, JSON.stringify(config)],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "seo_widget"`);
  }
}
