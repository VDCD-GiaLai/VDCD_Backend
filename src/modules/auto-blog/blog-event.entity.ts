import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const BLOG_EVENT_TYPES = ['view', 'click', 'contact'] as const;
export type BlogEventType = (typeof BLOG_EVENT_TYPES)[number];

/** Chỉ đếm sự kiện, không lưu thông tin người đọc */
@Entity('blog_event')
export class BlogEvent {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Column({ name: 'article_id', type: 'uuid' })
  articleId: string;

  @Column({ type: 'varchar', length: 10 })
  type: BlogEventType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
