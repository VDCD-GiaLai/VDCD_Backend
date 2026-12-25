// src/modules/article/article.controller.ts
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { ArticleService } from './article.service';
import { SeoService } from './seo.service';
import { ImportSeoDto, SeoWidgetConfigDto } from './dto/seo.dto';
import { CreateArticleDto } from './dto/create-article.dto';
import { UpdateArticleDto } from './dto/update-article.dto';
import { ArticleFilterDto } from './dto/article-filter.dto';
import { TogglePublishDto } from './dto/toggle-publish.dto';
import { ReorderArticlesDto } from './dto/reorder-articles.dto';
import { Article } from './entities/article.entity';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Articles')
@Controller('articles')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ArticleController {
  constructor(
    private service: ArticleService,
    private seo: SeoService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Get published articles',
    description:
      'Retrieve a paginated list of published articles with optional filters by category or tags.',
  })
  @ApiResponse({
    status: 200,
    description: 'Published articles retrieved successfully.',
  })
  findAll(@Query() dto: ArticleFilterDto) {
    return this.service.findAll(dto);
  }

  @Get('all')
  @Roles('superadmin', 'editor', 'viewer')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get all articles (Admin)',
    description:
      'Retrieve a paginated list of all articles (including drafts). Restricted to superadmin, editor, and viewer.',
  })
  @ApiResponse({
    status: 200,
    description: 'All articles retrieved successfully.',
  })
  findAllAdmin(@Query() dto: ArticleFilterDto) {
    return this.service.findAllAdmin(dto);
  }

  @Get('admin/:id')
  @Roles('superadmin', 'editor', 'viewer')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get article by ID (Admin)',
    description:
      'Retrieve full article details by ID, including drafts and content blocks. Restricted to superadmin, editor, and viewer.',
  })
  @ApiParam({ name: 'id', description: 'The UUID of the article' })
  @ApiResponse({
    status: 200,
    description: 'Article retrieved successfully.',
    type: Article,
  })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  findById(@Param('id') id: string) {
    return this.service.findById(id);
  }

  @Public()
  @Get('seo-links')
  @ApiOperation({ summary: 'Get links of all published SEO articles' })
  findSeoLinks() {
    return this.service.findSeoLinks();
  }

  @Get('seo-widgets')
  @Roles('superadmin', 'editor', 'viewer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get shared widget config of each SEO group' })
  listSeoWidgets() {
    return this.seo.listWidgets();
  }

  @Post('seo-widgets/preview')
  @Roles('superadmin', 'editor', 'viewer')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Preview the items of an SEO group widget' })
  previewSeoWidget(@Body() config: SeoWidgetConfigDto) {
    return this.seo.resolveItems(config);
  }

  @Put('seo-widgets/:tag')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Save the widget config of an SEO group' })
  saveSeoWidget(@Param('tag') tag: string, @Body() config: SeoWidgetConfigDto) {
    return this.seo.saveWidget(tag, config);
  }

  @Post('seo-import')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Import SEO articles from HTML files' })
  importSeo(@Body() dto: ImportSeoDto) {
    return this.seo.importArticles(dto);
  }

  @Public()
  @Get(':slug')
  @ApiOperation({
    summary: 'Get article by slug or ID',
    description:
      'Retrieve details of a single article by its slug or UUID. Public access for published articles, authenticated access for drafts.',
  })
  @ApiParam({
    name: 'slug',
    description: 'The unique slug or UUID of the article',
  })
  @ApiResponse({
    status: 200,
    description: 'Article retrieved successfully.',
    type: Article,
  })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  findOne(@Param('slug') slug: string, @Request() req: any) {
    const isAdmin = Boolean(req?.user);
    return this.service.findOneBySlug(slug, isAdmin);
  }

  @Post()
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a new article',
    description: 'Create a new article. Restricted to superadmin and editor.',
  })
  @ApiBody({ type: CreateArticleDto })
  @ApiResponse({
    status: 201,
    description: 'Article created successfully.',
    type: Article,
  })
  @ApiResponse({ status: 409, description: 'Slug already exists.' })
  create(@Body() dto: CreateArticleDto) {
    return this.service.create(dto);
  }

  @Patch('reorder')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Reorder articles',
    description:
      'Reorder display positions of articles. Restricted to superadmin and editor.',
  })
  @ApiBody({ type: ReorderArticlesDto })
  @ApiResponse({
    status: 200,
    description: 'Articles reordered successfully.',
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

  @Put(':id')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update an article (PUT)',
    description:
      'Update article details by ID. Restricted to superadmin and editor.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the article to update' })
  @ApiBody({ type: UpdateArticleDto })
  @ApiResponse({
    status: 200,
    description: 'Article updated successfully.',
    type: Article,
  })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  @ApiResponse({ status: 409, description: 'Slug already exists.' })
  updatePut(@Param('id') id: string, @Body() dto: UpdateArticleDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update an article',
    description:
      'Update article details by ID. Restricted to superadmin and editor.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the article to update' })
  @ApiBody({ type: UpdateArticleDto })
  @ApiResponse({
    status: 200,
    description: 'Article updated successfully.',
    type: Article,
  })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  @ApiResponse({ status: 409, description: 'Slug already exists.' })
  update(@Param('id') id: string, @Body() dto: UpdateArticleDto) {
    return this.service.update(id, dto);
  }

  @Patch(':id/publish')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Toggle article publish status',
    description:
      'Publish or unpublish an article by ID. Validates title & content. Restricted to superadmin and editor.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the article' })
  @ApiBody({ type: TogglePublishDto })
  @ApiResponse({
    status: 200,
    description: 'Article publication status toggled successfully.',
    type: Article,
  })
  @ApiResponse({
    status: 400,
    description: 'Cannot publish without title or content.',
  })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  togglePublish(@Param('id') id: string, @Body() dto: TogglePublishDto) {
    return this.service.togglePublish(id, dto.isPublished);
  }

  @Delete(':id')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete an article',
    description:
      'Permanently delete an article by ID and clean up images. Restricted to superadmin.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the article to delete' })
  @ApiResponse({ status: 200, description: 'Article deleted successfully.' })
  @ApiResponse({ status: 404, description: 'Article not found.' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
