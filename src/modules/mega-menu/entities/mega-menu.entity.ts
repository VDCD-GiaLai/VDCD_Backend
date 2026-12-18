import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  UpdateDateColumn,
} from 'typeorm';

export interface MegaMenuActivityItem {
  id: string;
  label: string;
  href: string;
  order: number;
  isActive: boolean;
  programId?: string | null;
}

export interface MegaMenuSectionItem {
  label: string;
  href?: string;
  isActive?: boolean;
  solutionId?: string | null;
}

export interface MegaMenuSolutionSection {
  title: string;
  items: MegaMenuSectionItem[];
}

export interface MegaMenuSolutionCta {
  label: string;
  href: string;
}

export interface MegaMenuSolutionItem {
  id: string;
  name: string;
  slug: string;
  order: number;
  isActive: boolean;
  solutionId?: string | null;
  sections: MegaMenuSolutionSection[];
  cta: MegaMenuSolutionCta;
}

@Entity('mega_menu')
export class MegaMenu {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'jsonb', default: () => `'[]'` })
  activities: MegaMenuActivityItem[];

  @Column({ type: 'jsonb', default: () => `'[]'` })
  solutions: MegaMenuSolutionItem[];

  @Column({
    name: 'default_solution_id',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  defaultSolutionId: string | null;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
