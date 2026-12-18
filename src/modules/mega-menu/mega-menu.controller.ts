import {
  Body,
  Controller,
  Get,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { MegaMenuService } from './mega-menu.service';
import {
  UpdateMegaMenuActivitiesDto,
  UpdateMegaMenuDetailsDto,
  UpdateMegaMenuDto,
  UpdateMegaMenuSolutionsDto,
} from './dto/update-mega-menu.dto';

@ApiTags('Mega Menu')
@Controller('mega-menu')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MegaMenuController {
  constructor(private readonly service: MegaMenuService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get active mega menu configuration (public)' })
  @ApiResponse({ status: 200, description: 'Mega menu config retrieved.' })
  getPublic() {
    return this.service.getPublic();
  }

  @Get('admin')
  @Roles('superadmin', 'editor')
  @ApiOperation({ summary: 'Get full mega menu configuration for admin' })
  getAdmin() {
    return this.service.getAdmin();
  }

  @Patch('activities')
  @Roles('superadmin', 'editor')
  @ApiOperation({ summary: 'Update mega menu column 1 (activities)' })
  updateActivities(@Body() dto: UpdateMegaMenuActivitiesDto) {
    return this.service.updateActivities(dto);
  }

  @Patch('solutions')
  @Roles('superadmin', 'editor')
  @ApiOperation({ summary: 'Update mega menu column 2 (solutions)' })
  updateSolutions(@Body() dto: UpdateMegaMenuSolutionsDto) {
    return this.service.updateSolutions(dto);
  }

  @Patch('details')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Update mega menu column 3 (details of a specific solution)',
  })
  updateSolutionDetails(@Body() dto: UpdateMegaMenuDetailsDto) {
    return this.service.updateSolutionDetails(dto);
  }

  @Put()
  @Roles('superadmin', 'editor')
  @ApiOperation({ summary: 'Replace full mega menu configuration' })
  updateAll(@Body() dto: UpdateMegaMenuDto) {
    return this.service.updateAll(dto);
  }
}
