import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { SeoWidgetConfig } from '../seo-widget';

@Entity('seo_widget')
export class SeoWidget {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  tag: string;

  @Column({ type: 'jsonb' })
  config: SeoWidgetConfig;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
