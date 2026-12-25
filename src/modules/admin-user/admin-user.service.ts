import { sameEmail } from '../../common/utils/same-email';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { AdminUser } from './entities/admin-user.entity';
import { RedisService } from '../redis/redis.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateAdminUserDto } from './dto/create-admin-user.dto';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';

@Injectable()
export class AdminUserService {
  constructor(
    @InjectRepository(AdminUser)
    private repo: Repository<AdminUser>,
    private redisService: RedisService,
  ) {}

  async findAll(dto: PaginationDto & { role?: string }) {
    const { page = 1, limit = 10, role } = dto;
    const qb = this.repo
      .createQueryBuilder('u')
      .select([
        'u.id',
        'u.username',
        'u.email',
        'u.role',
        'u.isActive',
        'u.createdAt',
      ]);
    if (role) qb.where('u.role = :role', { role });
    qb.skip((page - 1) * limit).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit };
  }

  async create(dto: CreateAdminUserDto) {
    await this.assertUnique(dto);
    const { password, ...data } = dto;
    const passwordHash = await bcrypt.hash(password, 12);
    const saved = await this.repo.save(
      this.repo.create({ ...data, passwordHash }),
    );
    return this.toPublic(saved);
  }

  async update(id: string, dto: UpdateAdminUserDto, actorId: string) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');

    const roleChanged = !!dto.role && dto.role !== user.role;
    const locked = dto.isActive === false;
    if (id === actorId && (roleChanged || locked)) {
      throw new BadRequestException(
        'Không thể tự khoá hoặc đổi vai trò của chính mình',
      );
    }
    await this.assertUnique(dto, id);

    const { password, ...data } = dto;
    // DTO sau ValidationPipe có sẵn mọi field, bỏ field không gửi lên
    Object.assign(
      user,
      Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined),
      ),
    );
    if (password) user.passwordHash = await bcrypt.hash(password, 12);
    const saved = await this.repo.save(user);

    // Đổi mật khẩu, vai trò hoặc khoá tài khoản thì buộc đăng nhập lại
    if (password || roleChanged || locked) await this.revokeSession(id);
    return this.toPublic(saved);
  }

  async remove(id: string, actorId: string) {
    if (id === actorId) {
      throw new BadRequestException('Không thể tự xoá tài khoản của mình');
    }
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException();
    await this.repo.remove(user);
    await this.revokeSession(id);
    return { message: 'Deleted successfully' };
  }

  private async assertUnique(
    { email, username }: { email?: string; username?: string },
    selfId?: string,
  ) {
    if (email) {
      const found = await this.repo.findOne({
        where: { email: sameEmail(email) },
      });
      if (found && found.id !== selfId) {
        throw new ConflictException('Email đã tồn tại');
      }
    }
    if (username) {
      const found = await this.repo.findOne({ where: { username } });
      if (found && found.id !== selfId) {
        throw new ConflictException('Tên đăng nhập đã tồn tại');
      }
    }
  }

  private revokeSession(userId: string) {
    return this.redisService.del(`refresh_token:${userId}`);
  }

  private toPublic(user: AdminUser) {
    const rest: Partial<AdminUser> = { ...user };
    delete rest.passwordHash;
    return rest;
  }
}
