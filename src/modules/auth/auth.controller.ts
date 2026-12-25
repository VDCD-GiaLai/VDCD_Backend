import {
  Controller,
  Post,
  Get,
  Patch,
  Body,
  UseGuards,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import * as express from 'express';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import LoginDto from './dto/login.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { MeResponseDto } from './dto/me-response.dto';
import { RefreshResponseDto } from './dto/refresh-response.dto';
import { LogoutResponseDto } from './dto/logout-response.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private configService: ConfigService,
  ) {}

  private getCookieMaxAge(timeStr: string): number {
    const value = parseInt(timeStr, 10);
    const unit = timeStr.slice(-1);
    switch (unit) {
      case 's':
        return value * 1000;
      case 'm':
        return value * 60 * 1000;
      case 'h':
        return value * 60 * 60 * 1000;
      case 'd':
        return value * 24 * 60 * 60 * 1000;
      default:
        return value;
    }
  }

  @Public()
  // Trang admin gọi từ một địa chỉ, nên đếm riêng theo từng email
  @Throttle({
    default: {
      ttl: 60000,
      limit: 5,
      getTracker: (req: Record<string, any>) =>
        `${req.ip}:${String(req.body?.email).toLowerCase()}`,
    },
  })
  @Post('login')
  @ApiOperation({
    summary: 'Login to system',
    description:
      'Authenticate credentials, set accessToken and refreshToken into HttpOnly cookies.',
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 201,
    description: 'Successfully authenticated. Tokens are set in cookies.',
    type: LoginResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid email or password.' })
  @ApiResponse({ status: 403, description: 'Account is currently locked.' })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: express.Response,
  ) {
    const { accessToken, refreshToken, user } = await this.authService.login(
      dto.email,
      dto.password,
    );

    const accessExpires =
      this.configService.get<string>('JWT_EXPIRES_IN') ??
      this.configService.get<string>('jwt.expiresIn') ??
      '15m';
    const refreshExpires =
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ??
      this.configService.get<string>('jwt.refreshExpiresIn') ??
      '7d';

    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: this.getCookieMaxAge(accessExpires),
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: this.getCookieMaxAge(refreshExpires),
    });

    return { accessToken, refreshToken, user };
  }

  @Public()
  @Post('refresh')
  @ApiOperation({
    summary: 'Refresh Access Token',
    description:
      'Extract refreshToken from cookies and automatically set a new accessToken in cookies.',
  })
  @ApiResponse({
    status: 201,
    description: 'Access token refreshed successfully.',
    type: RefreshResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Refresh token is missing, invalid, or expired.',
  })
  async refresh(
    @Req() req: express.Request,
    @Res({ passthrough: true }) res: express.Response,
  ) {
    const refreshToken = req.cookies?.refreshToken;
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token not found in cookies');
    }

    const { accessToken, refreshToken: newRefreshToken } =
      await this.authService.refresh(refreshToken);

    const accessExpires =
      this.configService.get<string>('JWT_EXPIRES_IN') ??
      this.configService.get<string>('jwt.expiresIn') ??
      '15m';

    const refreshExpires =
      this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ??
      this.configService.get<string>('jwt.refreshExpiresIn') ??
      '7d';

    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: this.getCookieMaxAge(accessExpires),
    });

    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: this.getCookieMaxAge(refreshExpires),
    });

    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @ApiOperation({
    summary: 'Logout from system',
    description:
      'Revoke the session in Redis and clear both access and refresh cookies.',
  })
  @ApiResponse({
    status: 201,
    description: 'Successfully logged out.',
    type: LogoutResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized (Access Token missing or expired).',
  })
  async logout(
    @Req() req: express.Request,
    @Res({ passthrough: true }) res: express.Response,
  ) {
    const user = (req as any).user;
    await this.authService.logout(user.id);

    res.clearCookie('accessToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });

    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });

    return { message: 'Logged out successfully' };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiOperation({
    summary: 'Get current user profile',
    description:
      'Read accessToken from cookies to return current user account details.',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved profile information.',
    type: MeResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  me(@Req() req: express.Request) {
    const user = (req as any).user;
    return this.authService.me(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/info')
  @ApiOperation({
    summary: 'Update current user profile info',
    description:
      'Update the authenticated user profile information (e.g. username).',
  })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully updated profile information.',
  })
  @ApiResponse({ status: 400, description: 'Validation error.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  updateProfile(@Req() req: express.Request, @Body() dto: UpdateProfileDto) {
    const user = (req as any).user;
    return this.authService.updateProfile(user.id, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/password')
  @ApiOperation({
    summary: 'Change current user password',
    description:
      'Change the authenticated user password by verifying the old password.',
  })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully changed password.',
  })
  @ApiResponse({
    status: 400,
    description: 'Old password incorrect or validation error.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  changePassword(@Req() req: express.Request, @Body() dto: ChangePasswordDto) {
    const user = (req as any).user;
    return this.authService.changePassword(user.id, dto);
  }
}
