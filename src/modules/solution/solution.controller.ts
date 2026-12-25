// src/modules/solution/solution.controller.ts
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { SolutionService } from './solution.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { Solution } from './entities/solution.entity';
import { CreateSolutionDto } from './dto/create-solution.dto';
import { UpdateSolutionDto } from './dto/update-solution.dto';
import { SolutionFilterDto } from './dto/solution-filter.dto';
import { TogglePublishDto } from './dto/toggle-publish.dto';
import { ReorderSolutionsDto } from './dto/reorder-solutions.dto';

@ApiTags('Solutions')
@Controller('solutions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SolutionController {
  constructor(private service: SolutionService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Get all published solutions',
    description:
      'Retrieve a list of public/published solutions with pagination. Public access.',
  })
  @ApiResponse({
    status: 200,
    description: 'Published solutions retrieved successfully.',
  })
  findAll(@Query() dto: SolutionFilterDto) {
    return this.service.findAll(dto);
  }

  @Get('all')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Get all solutions (Admin)',
    description:
      'Retrieve a list of all solutions (published and unpublished) with filtering. Restricted to superadmin and editor.',
  })
  @ApiResponse({
    status: 200,
    description: 'All solutions retrieved successfully.',
  })
  findAllAdmin(@Query() dto: SolutionFilterDto) {
    return this.service.findAllAdmin(dto);
  }

  @Get('admin/:id')
  @Roles('superadmin', 'editor', 'viewer')
  @ApiOperation({
    summary: 'Get solution details by ID (Admin)',
    description:
      'Retrieve solution details by ID regardless of publish status. Accessible by superadmin, editor, and viewer.',
  })
  @ApiParam({ name: 'id', description: 'The UUID of the solution' })
  @ApiResponse({
    status: 200,
    description: 'Solution details retrieved successfully.',
    type: Solution,
  })
  @ApiResponse({ status: 404, description: 'Solution not found.' })
  findOneAdmin(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Public()
  @Get(':slug')
  @ApiOperation({
    summary: 'Get a solution by slug',
    description:
      'Retrieve solution details and its related articles by slug. Public access.',
  })
  @ApiParam({ name: 'slug', description: 'The slug of the solution' })
  @ApiResponse({
    status: 200,
    description: 'Solution details retrieved successfully.',
  })
  @ApiResponse({ status: 404, description: 'Solution not found.' })
  findOne(@Param('slug') slug: string) {
    return this.service.findOneBySlug(slug);
  }

  @Post()
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Create a new solution',
    description:
      'Create a new solution record. Restricted to superadmin and editor.',
  })
  @ApiBody({ type: CreateSolutionDto })
  @ApiResponse({
    status: 201,
    description: 'Solution created successfully.',
    type: Solution,
  })
  create(@Body() dto: CreateSolutionDto) {
    return this.service.create(dto);
  }

  @Patch('reorder')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Reorder solutions',
    description:
      'Reorder display positions of solutions. Restricted to superadmin and editor.',
  })
  @ApiBody({ type: ReorderSolutionsDto })
  @ApiResponse({
    status: 200,
    description: 'Solutions reordered successfully.',
  })
  reorder(@Body() body: any) {
    const rawItems = Array.isArray(body) ? body : body?.items;
    if (!Array.isArray(rawItems)) {
      throw new BadRequestException('Danh sách sắp xếp (items) không hợp lệ');
    }
    const items = rawItems.map((item: any, index: number) => ({
      id: String(item.id),
      order: typeof item.order === 'number' ? item.order : index + 1,
    }));
    return this.service.reorder(items);
  }

  @Patch(':id')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Update a solution',
    description:
      'Update solution details by ID. Restricted to superadmin and editor.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the solution to update' })
  @ApiBody({ type: UpdateSolutionDto })
  @ApiResponse({
    status: 200,
    description: 'Solution updated successfully.',
    type: Solution,
  })
  @ApiResponse({ status: 404, description: 'Solution not found.' })
  update(@Param('id') id: string, @Body() dto: UpdateSolutionDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/publish')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Toggle solution publish status',
    description:
      'Publish or unpublish a solution by ID. Restricted to superadmin and editor.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the solution' })
  @ApiBody({ type: TogglePublishDto })
  @ApiResponse({
    status: 200,
    description: 'Solution publish status toggled successfully.',
  })
  @ApiResponse({ status: 404, description: 'Solution not found.' })
  togglePublish(@Param('id') id: string, @Body() dto: TogglePublishDto) {
    return this.service.togglePublish(id, dto.isPublished, dto.publishedAt);
  }

  @Delete(':id')
  @Roles('superadmin', 'editor')
  @ApiOperation({
    summary: 'Delete a solution',
    description:
      'Permanently delete a solution by ID. Restricted to superadmin.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the solution to delete' })
  @ApiResponse({
    status: 200,
    description: 'Solution deleted successfully.',
  })
  @ApiResponse({ status: 404, description: 'Solution not found.' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
