import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('audit_log')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ name: 'user_email', length: 255 })
  userEmail: string;

  @Column({ length: 20 })
  action: string;

  @Column({ length: 50 })
  resource: string;

  @Column({ name: 'resource_id', type: 'varchar', length: 100, nullable: true })
  resourceId: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  label: string | null;

  @Column({ length: 500 })
  path: string;

  // Bản chụp dữ liệu trước khi xoá, dùng để khôi phục
  @Column({ type: 'jsonb', nullable: true, select: false })
  snapshot: Snapshot | null;

  @Column({ name: 'restored_at', type: 'timestamptz', nullable: true })
  restoredAt: Date | null;

  @Index()
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

export interface SnapshotRows {
  table: string;
  rows: Record<string, unknown>[];
}

export type Snapshot = SnapshotRows[];
