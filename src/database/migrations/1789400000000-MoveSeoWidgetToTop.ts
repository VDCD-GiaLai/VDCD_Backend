import { MigrationInterface, QueryRunner } from 'typeorm';

const PINNED = [
  {
    title:
      'Giải pháp Đánh số nhà Tự động và Xây dựng Dữ liệu Địa chỉ số Cấp xã bằng GIS, UAV, AI',
    url: '/solution/danh-so-nha-tu-dong',
    // Ảnh đại diện của trang giải pháp đang lỗi 404, dùng ảnh trong bài của trang đó
    imageUrl:
      'https://ik.imagekit.io/eo8dcxsjx8/vdcd/solutions/danh-so-nha-tu-dong/1797560364431-9079c4a0b9c8.png',
  },
];

export class MoveSeoWidgetToTop1789400000000 implements MigrationInterface {
  name = 'MoveSeoWidgetToTop1789400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 5% = ngay trước mục lớn đầu tiên, tức là sau đoạn mở đầu
    await queryRunner.query(
      `UPDATE "seo_widget" SET "config" = jsonb_set("config", '{position}', '5'), "updated_at" = now()`,
    );
    await queryRunner.query(
      `UPDATE "seo_widget" SET "config" = "config" || jsonb_build_object('solutionSlugs', '[]'::jsonb, 'pinned', $1::jsonb) WHERE "tag" = $2`,
      [JSON.stringify(PINNED), 'Đánh số nhà'],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "seo_widget" SET "config" = jsonb_set("config", '{position}', '30')`,
    );
    await queryRunner.query(
      `UPDATE "seo_widget" SET "config" = "config" || jsonb_build_object('solutionSlugs', '["danh-so-nha-tu-dong"]'::jsonb, 'pinned', '[]'::jsonb) WHERE "tag" = $1`,
      ['Đánh số nhà'],
    );
  }
}
