import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  MegaMenu,
  type MegaMenuActivityItem,
  type MegaMenuSolutionItem,
} from './entities/mega-menu.entity';
import {
  UpdateMegaMenuActivitiesDto,
  UpdateMegaMenuDetailsDto,
  UpdateMegaMenuDto,
  UpdateMegaMenuSolutionsDto,
} from './dto/update-mega-menu.dto';

const DEFAULT_ACTIVITIES: MegaMenuActivityItem[] = [
  {
    id: 'act-1',
    label: 'Ươm tạo khởi nghiệp sáng tạo',
    href: '/programs',
    order: 1,
    isActive: true,
  },
  {
    id: 'act-2',
    label: 'Đào tạo và phát triển nguồn nhân lực',
    href: '/programs',
    order: 2,
    isActive: true,
  },
  {
    id: 'act-3',
    label: 'Kết nối chuyên gia – doanh nghiệp – nhà đầu tư',
    href: '/programs',
    order: 3,
    isActive: true,
  },
  {
    id: 'act-4',
    label: 'Tư vấn và chuyển đổi số',
    href: '/programs',
    order: 4,
    isActive: true,
  },
  {
    id: 'act-5',
    label: 'Hội thảo, sự kiện',
    href: '/programs',
    order: 5,
    isActive: true,
  },
];

const DEFAULT_SOLUTIONS: MegaMenuSolutionItem[] = [
  {
    id: 'uav',
    name: 'UAV',
    slug: 'uav',
    order: 1,
    isActive: true,
    sections: [
      {
        title: 'Ứng dụng nổi bật',
        items: [
          { label: 'Bay quét 3D, trắc địa số và thành lập bản đồ' },
          { label: 'Scan vật thể' },
          { label: 'Tài nguyên và khoáng sản' },
          { label: 'Lâm nghiệp và nông nghiệp' },
          { label: 'Công trình và hạ tầng' },
          { label: 'Điện và năng lượng' },
          { label: 'Phòng, chống thiên tai' },
        ],
      },
    ],
    cta: { label: 'Xem giải pháp UAV', href: '/solution' },
  },
  {
    id: 'ai',
    name: 'AI',
    slug: 'ai',
    order: 2,
    isActive: true,
    sections: [
      {
        title: 'Trí tuệ nhân tạo',
        items: [
          { label: 'Nhận diện hình ảnh' },
          { label: 'Phân tích dữ liệu' },
        ],
      },
    ],
    cta: { label: 'Xem giải pháp AI', href: '/solution' },
  },
  {
    id: 'autotimelapse',
    name: 'Autotimelapse',
    slug: 'autotimelapse',
    order: 3,
    isActive: true,
    sections: [
      {
        title: 'Giám sát tự động',
        items: [
          { label: 'Camera thông minh' },
          { label: 'Timelapse tiến độ' },
        ],
      },
    ],
    cta: { label: 'Xem giải pháp Autotimelapse', href: '/solution' },
  },
  {
    id: 'vr360',
    name: 'VR360',
    slug: 'vr360',
    order: 4,
    isActive: true,
    sections: [
      {
        title: 'Thực tế ảo',
        items: [{ label: 'Tour 360°' }, { label: 'Mô hình 3D' }],
      },
    ],
    cta: { label: 'Xem giải pháp VR360', href: '/solution' },
  },
  {
    id: 'smartscale',
    name: 'SmartScale',
    slug: 'smartscale',
    order: 5,
    isActive: true,
    sections: [
      {
        title: 'Trạm cân thông minh',
        items: [{ label: 'Quản lý từ xa' }, { label: 'Chống gian lận' }],
      },
    ],
    cta: { label: 'Xem giải pháp SmartScale', href: '/solution' },
  },
  {
    id: 'data-center',
    name: 'Data Center',
    slug: 'data-center',
    order: 6,
    isActive: true,
    sections: [
      {
        title: 'Trung tâm dữ liệu',
        items: [{ label: 'Hạ tầng HPC' }, { label: 'Đào tạo AI' }],
      },
    ],
    cta: { label: 'Xem giải pháp Data Center', href: '/solution' },
  },
];

@Injectable()
export class MegaMenuService {
  constructor(
    @InjectRepository(MegaMenu)
    private readonly repo: Repository<MegaMenu>,
  ) {}

  private async getOrCreate(): Promise<MegaMenu> {
    let record = await this.repo.findOne({ where: {} });
    if (!record) {
      record = this.repo.create({
        activities: DEFAULT_ACTIVITIES,
        solutions: DEFAULT_SOLUTIONS,
        defaultSolutionId: 'uav',
      });
      record = await this.repo.save(record);
    }
    return record;
  }

  private sortItems(record: MegaMenu): MegaMenu {
    return {
      ...record,
      activities: [...(record.activities ?? [])].sort(
        (a, b) => a.order - b.order,
      ),
      solutions: [...(record.solutions ?? [])].sort(
        (a, b) => a.order - b.order,
      ),
    };
  }

  async getAdmin(): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    return this.sortItems(record);
  }

  async getPublic(): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    const sorted = this.sortItems(record);
    const activeSolutions = sorted.solutions
      .filter((s) => s.isActive !== false)
      .map((s) => ({
        ...s,
        sections: (s.sections ?? []).map((sec) => ({
          ...sec,
          items: (sec.items ?? []).filter((it) => it.isActive !== false),
        })),
      }));
    const activeDefaultId = activeSolutions.some(
      (s) => s.id === sorted.defaultSolutionId,
    )
      ? sorted.defaultSolutionId
      : (activeSolutions[0]?.id ?? null);

    return {
      ...sorted,
      activities: sorted.activities.filter((a) => a.isActive !== false),
      solutions: activeSolutions,
      defaultSolutionId: activeDefaultId,
    };
  }

  async updateActivities(dto: UpdateMegaMenuActivitiesDto): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    record.activities = dto.activities.map((item, idx) => ({
      ...item,
      order: item.order ?? idx + 1,
    }));
    const saved = await this.repo.save(record);
    return this.sortItems(saved);
  }

  async updateSolutions(dto: UpdateMegaMenuSolutionsDto): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    const existingById = new Map(
      (record.solutions ?? []).map((s) => [s.id, s]),
    );

    record.solutions = dto.solutions.map((item, idx) => {
      const existing = existingById.get(item.id);
      return {
        ...item,
        order: item.order ?? idx + 1,
        sections: item.sections ?? existing?.sections ?? [],
      };
    });

    if (dto.defaultSolutionId !== undefined) {
      record.defaultSolutionId = dto.defaultSolutionId;
    }

    const saved = await this.repo.save(record);
    return this.sortItems(saved);
  }

  async updateSolutionDetails(dto: UpdateMegaMenuDetailsDto): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    const index = (record.solutions ?? []).findIndex(
      (s) => s.id === dto.solutionId,
    );
    if (index === -1) {
      throw new NotFoundException(
        `Solution "${dto.solutionId}" not found in mega menu`,
      );
    }

    const target = record.solutions[index];
    record.solutions[index] = {
      ...target,
      sections: dto.sections,
      cta: dto.cta ?? target.cta,
    };

    const saved = await this.repo.save(record);
    return this.sortItems(saved);
  }

  async updateAll(dto: UpdateMegaMenuDto): Promise<MegaMenu> {
    const record = await this.getOrCreate();
    if (dto.activities !== undefined) {
      record.activities = dto.activities;
    }
    if (dto.solutions !== undefined) {
      record.solutions = dto.solutions.map((s) => ({
        ...s,
        sections: s.sections ?? [],
      }));
    }
    if (dto.defaultSolutionId !== undefined) {
      record.defaultSolutionId = dto.defaultSolutionId;
    }
    const saved = await this.repo.save(record);
    return this.sortItems(saved);
  }
}
