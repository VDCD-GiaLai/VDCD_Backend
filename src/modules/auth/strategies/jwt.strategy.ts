import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdminUser } from '../../admin-user/entities/admin-user.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(AdminUser)
    private userRepo: Repository<AdminUser>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: Request) => {
          return request?.cookies?.accessToken;
        },
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  // Đọc lại từ DB để khoá, xoá, đổi vai trò có hiệu lực ngay
  async validate(payload: { sub: string }) {
    if (!payload.sub) throw new UnauthorizedException();
    const user = await this.userRepo.findOne({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true, email: true },
    });
    if (!user || !user.isActive) throw new UnauthorizedException();
    return { id: user.id, role: user.role, email: user.email };
  }
}
