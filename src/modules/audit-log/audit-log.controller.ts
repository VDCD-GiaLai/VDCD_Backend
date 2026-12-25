import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { IsBoolean, IsOptional } from 'class-validator';
import { AuditLogService } from './audit-log.service';

class UndoDto {
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

@ApiTags('Audit Logs')
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('superadmin')
export class AuditLogController {
  constructor(private service: AuditLogService) {}

  @Get()
  findAll(@Query() dto: PaginationDto) {
    return this.service.findAll(dto);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(id);
  }

  @Post(':id/undo')
  undo(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UndoDto) {
    return this.service.undo(id, dto.force);
  }

  @Post(':id/restore')
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.restore(id);
  }
}
