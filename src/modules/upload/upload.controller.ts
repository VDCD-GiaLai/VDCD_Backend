import {
  Controller,
  Post,
  Get,
  Delete,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
  Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { SkipThrottle } from '@nestjs/throttler';
import { VideoService, VIDEO_MAX_SIZE } from './video.service';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBody,
  ApiQuery,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UploadService } from './upload.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { FileUploadDto } from './dto/file-upload.dto';
import {
  UploadResponseDto,
  ImageKitAuthDto,
  TransformedUrlDto,
} from './dto/upload-response.dto';
import {
  GalleryQueryDto,
  GalleryFoldersQueryDto,
  GalleryResponseDto,
  GalleryFoldersResponseDto,
} from './dto/upload-gallery.dto';
import {
  RenameFileDto,
  RenameFileResponseDto,
} from './dto/rename-file.dto';

// Memory storage — Don't save file to disk, just send to ImageKit
const memoryUpload = () =>
  FileInterceptor('file', {
    storage: memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

// Clip lớn nên ghi ra đĩa tạm, ffmpeg đọc trực tiếp từ đó
const videoUpload = () =>
  FileInterceptor('file', {
    storage: diskStorage({
      destination: tmpdir(),
      filename: (_req, _file, cb) => cb(null, `vdcd-video-${randomUUID()}`),
    }),
    limits: { fileSize: VIDEO_MAX_SIZE, files: 1 },
  });

@ApiTags('Upload')
@Controller('upload')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UploadController {
  constructor(
    private readonly service: UploadService,
    private readonly videos: VideoService,
  ) {}

  // ── Video: nhận clip, nén WebM ở chế độ nền ─────────────────────────
  @Post('video')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(videoUpload())
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Upload video, convert to WebM in background' })
  @ApiConsumes('multipart/form-data')
  uploadVideo(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('folder') folder?: string,
  ) {
    return this.videos.createJob(
      file,
      folder,
      req.user?.id as string | undefined,
    );
  }

  @Get('video/jobs/:id')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @SkipThrottle()
  @ApiOperation({ summary: 'Get video conversion status' })
  getVideoJob(@Param('id') id: string) {
    return this.videos.getJob(id);
  }

  // ── General image ───────────────────────────────────────────────────
  @Post('image')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload general image',
    description:
      'Upload a general image file to ImageKit under the "images" folder. Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiResponse({
    status: 201,
    description: 'Image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadImage(@UploadedFile() file: Express.Multer.File, @Request() req) {
    return this.service.uploadImage(
      file,
      'images',
      req.user?.id as string | undefined,
    );
  }

  // ── Image in specific folder ──────────────────────────────────────
  @Post('image/thumbnail')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload thumbnail image',
    description:
      'Upload a thumbnail image file to ImageKit under the "thumbnails" folder. Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiResponse({
    status: 201,
    description: 'Thumbnail image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadThumbnail(@UploadedFile() file: Express.Multer.File, @Request() req) {
    return this.service.uploadThumbnail(
      file,
      req.user?.id as string | undefined,
    );
  }

  @Post('image/project')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for project',
    description:
      'Upload an image for a project to ImageKit under "/vdcd/projects/<slug>". Backend is the sole source of truth: resolves projectId -> slug or validates slug. Client cannot specify arbitrary folder.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'projectId',
    required: false,
    description: 'Project UUID to resolve slug from DB',
    example: 'a0b1c2d3-e4f5-5a6b-7c8d-9e0f1a2b3c4d',
  })
  @ApiQuery({
    name: 'slug',
    required: false,
    description: 'Project slug (e.g. "smart-city-gia-lai")',
    example: 'smart-city-gia-lai',
  })
  @ApiQuery({
    name: 'title',
    required: false,
    description: 'Project title to be slugified if slug is not provided',
    example: 'Dự án đô thị thông minh',
  })
  @ApiQuery({
    name: 'tempFolderKey',
    required: false,
    description: 'Temporary stable folder key before slug exists',
    example: 'project-a8f31c',
  })
  @ApiResponse({
    status: 201,
    description: 'Project image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  @ApiResponse({
    status: 404,
    description: 'Project ID not found in database.',
  })
  uploadProjectImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('projectId') projectIdQuery?: string,
    @Query('slug') slugQuery?: string,
    @Query('title') titleQuery?: string,
    @Query('tempFolderKey') tempFolderKeyQuery?: string,
    @Query('projectSlug') projectSlugQuery?: string,
    @Query('subfolder') subfolderQuery?: string,
    @Body('projectId') projectIdBody?: string,
    @Body('slug') slugBody?: string,
    @Body('title') titleBody?: string,
    @Body('tempFolderKey') tempFolderKeyBody?: string,
    @Body('projectSlug') projectSlugBody?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    // Backend is sole source of truth:
    // 1. If projectId is provided, it takes highest precedence to resolve from DB
    // 2. Otherwise slug / tempFolderKey / title are used
    // 3. Any client-sent "folder" is completely ignored
    const resolvedKey =
      projectIdQuery ||
      projectIdBody ||
      slugQuery ||
      slugBody ||
      projectSlugQuery ||
      projectSlugBody ||
      tempFolderKeyQuery ||
      tempFolderKeyBody ||
      titleQuery ||
      titleBody ||
      subfolderQuery ||
      subfolderBody;

    return this.service.uploadProjectImage(
      file,
      req.user?.id as string | undefined,
      resolvedKey,
    );
  }

  @Post('image/project/:slug')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for project under specific slug',
    description:
      'Upload an image for a project to ImageKit under "/vdcd/projects/<slug>".',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiParam({
    name: 'slug',
    description: 'Project slug (e.g. "smart-city-gia-lai")',
    example: 'smart-city-gia-lai',
  })
  @ApiResponse({
    status: 201,
    description: 'Project image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadProjectImageWithSlug(
    @UploadedFile() file: Express.Multer.File,
    @Param('slug') slug: string,
    @Request() req,
  ) {
    return this.service.uploadProjectImage(
      file,
      req.user?.id as string | undefined,
      slug,
    );
  }

  @Post('image/slide')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload slide image',
    description:
      'Upload a slide image file to ImageKit under "slides" or a subfolder like "slides/<subfolder>". Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'subfolder',
    required: false,
    description:
      'Optional subfolder name under "slides" (e.g. "bai-viet", "so-hoa-du-lieu")',
    example: 'bai-viet',
  })
  @ApiResponse({
    status: 201,
    description: 'Slide image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadSlideImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('subfolder') subfolderQuery?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const subfolder = subfolderQuery || subfolderBody;
    return this.service.uploadSlideImage(
      file,
      req.user?.id as string | undefined,
      subfolder,
    );
  }

  @Post('image/slide/:subfolder')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload slide image into specific subfolder',
    description:
      'Upload a slide image file to ImageKit under "slides/<subfolder>". Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiParam({
    name: 'subfolder',
    description: 'Subfolder name under "slides" (e.g. "bai-viet")',
    example: 'bai-viet',
  })
  @ApiResponse({
    status: 201,
    description: 'Slide image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadSlideImageInSubfolder(
    @UploadedFile() file: Express.Multer.File,
    @Param('subfolder') subfolder: string,
    @Request() req,
  ) {
    return this.service.uploadSlideImage(
      file,
      req.user?.id as string | undefined,
      subfolder,
    );
  }

  @Post('image/slide-detail-blog')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for slide detail blog',
    description:
      'Upload an image for a slide detail blog to ImageKit under "slides/<subfolder>" (e.g. /vdcd/slides/bai-viet). If subfolder is not specified, defaults to "slides/detail-blogs".',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'subfolder',
    required: false,
    description:
      'Subfolder name or blog slug (e.g. "bai-viet", "so-hoa-du-lieu")',
    example: 'bai-viet',
  })
  @ApiResponse({
    status: 201,
    description: 'Slide detail blog image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadSlideDetailBlogImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('subfolder') subfolderQuery?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const subfolder = subfolderQuery || subfolderBody;
    return this.service.uploadSlideDetailBlogImage(
      file,
      req.user?.id as string | undefined,
      subfolder,
    );
  }

  @Post('image/article')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for article',
    description:
      'Upload an image for an article to ImageKit under "vdcd/articles/<slug>". If no slug or title is provided, a random subfolder is generated.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'slug',
    required: false,
    description: 'Article slug (e.g. "chuyen-doi-so-gia-lai")',
    example: 'chuyen-doi-so-gia-lai',
  })
  @ApiQuery({
    name: 'title',
    required: false,
    description: 'Article title to be slugified if slug is not provided',
    example: 'Chuyển đổi số Gia Lai',
  })
  @ApiResponse({
    status: 201,
    description: 'Article image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadArticleImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('slug') slugQuery?: string,
    @Query('title') titleQuery?: string,
    @Query('subfolder') subfolderQuery?: string,
    @Body('slug') slugBody?: string,
    @Body('title') titleBody?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const slugOrTitle =
      slugQuery ||
      titleQuery ||
      subfolderQuery ||
      slugBody ||
      titleBody ||
      subfolderBody;
    return this.service.uploadArticleImage(
      file,
      req.user?.id as string | undefined,
      slugOrTitle,
    );
  }

  @Post('image/article/:slug')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for article under specific slug',
    description:
      'Upload an image for an article to ImageKit under "vdcd/articles/<slug>".',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiParam({
    name: 'slug',
    description: 'Article slug (e.g. "chuyen-doi-so-gia-lai")',
    example: 'chuyen-doi-so-gia-lai',
  })
  @ApiResponse({
    status: 201,
    description: 'Article image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadArticleImageWithSlug(
    @UploadedFile() file: Express.Multer.File,
    @Param('slug') slug: string,
    @Request() req,
  ) {
    return this.service.uploadArticleImage(
      file,
      req.user?.id as string | undefined,
      slug,
    );
  }

  @Post('image/program')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for program',
    description:
      'Upload an image for a program to ImageKit under "vdcd/programs/<slug>". If no slug or title is provided, a random subfolder is generated.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'slug',
    required: false,
    description: 'Program slug (e.g. "uom-tao-khoi-nghiep")',
    example: 'uom-tao-khoi-nghiep',
  })
  @ApiQuery({
    name: 'title',
    required: false,
    description: 'Program title to be slugified if slug is not provided',
    example: 'Chương trình ươm tạo',
  })
  @ApiQuery({
    name: 'subfolder',
    required: false,
    description: 'Subfolder name or slug',
    example: 'uom-tao-khoi-nghiep',
  })
  @ApiResponse({
    status: 201,
    description: 'Program image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadProgramImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('slug') slugQuery?: string,
    @Query('title') titleQuery?: string,
    @Query('subfolder') subfolderQuery?: string,
    @Body('slug') slugBody?: string,
    @Body('title') titleBody?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const slugOrTitle =
      slugQuery ||
      titleQuery ||
      subfolderQuery ||
      slugBody ||
      titleBody ||
      subfolderBody;
    return this.service.uploadProgramImage(
      file,
      req.user?.id as string | undefined,
      slugOrTitle,
    );
  }

  @Post('image/program/:slug')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for program under specific slug',
    description:
      'Upload an image for a program to ImageKit under "vdcd/programs/<slug>".',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiParam({
    name: 'slug',
    description: 'Program slug (e.g. "uom-tao-khoi-nghiep")',
    example: 'uom-tao-khoi-nghiep',
  })
  @ApiResponse({
    status: 201,
    description: 'Program image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadProgramImageWithSlug(
    @UploadedFile() file: Express.Multer.File,
    @Param('slug') slug: string,
    @Request() req,
  ) {
    return this.service.uploadProgramImage(
      file,
      req.user?.id as string | undefined,
      slug,
    );
  }

  @Post('image/solution')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for solution',
    description:
      'Upload an image for a solution to ImageKit under "/vdcd/solutions/<slug-or-key>". If no slug/key is provided, a stable random subfolder is generated.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'slug',
    required: false,
    description: 'Solution slug (e.g. "giai-phap-nong-nghiep")',
    example: 'giai-phap-nong-nghiep',
  })
  @ApiQuery({
    name: 'title',
    required: false,
    description: 'Solution title to be slugified if slug is not provided',
    example: 'Giải pháp nông nghiệp',
  })
  @ApiQuery({
    name: 'tempFolderKey',
    required: false,
    description: 'Temporary stable folder key before slug exists',
    example: 'solution-a8f39c2',
  })
  @ApiResponse({
    status: 201,
    description: 'Solution image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadSolutionImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('slug') slugQuery?: string,
    @Query('title') titleQuery?: string,
    @Query('tempFolderKey') tempFolderKeyQuery?: string,
    @Query('solutionSlug') solutionSlugQuery?: string,
    @Query('subfolder') subfolderQuery?: string,
    @Body('slug') slugBody?: string,
    @Body('title') titleBody?: string,
    @Body('tempFolderKey') tempFolderKeyBody?: string,
    @Body('solutionSlug') solutionSlugBody?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const resolvedKey =
      slugQuery ||
      solutionSlugQuery ||
      tempFolderKeyQuery ||
      titleQuery ||
      subfolderQuery ||
      slugBody ||
      solutionSlugBody ||
      tempFolderKeyBody ||
      titleBody ||
      subfolderBody;
    return this.service.uploadSolutionImage(
      file,
      req.user?.id as string | undefined,
      resolvedKey,
    );
  }

  @Post('image/solution/:slug')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for solution under specific slug',
    description:
      'Upload an image for a solution to ImageKit under "/vdcd/solutions/<slug>".',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiParam({
    name: 'slug',
    description: 'Solution slug (e.g. "giai-phap-nong-nghiep")',
    example: 'giai-phap-nong-nghiep',
  })
  @ApiResponse({
    status: 201,
    description: 'Solution image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadSolutionImageWithSlug(
    @UploadedFile() file: Express.Multer.File,
    @Param('slug') slug: string,
    @Request() req,
  ) {
    return this.service.uploadSolutionImage(
      file,
      req.user?.id as string | undefined,
      slug,
    );
  }

  @Post('image/about-us')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload image for about-us / organization page',
    description:
      'Upload an image file to ImageKit under "/vdcd/about-us" (or "/vdcd/about-us/<subfolder>"). Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiQuery({
    name: 'subfolder',
    required: false,
    description: 'Optional subfolder under "about-us" (e.g. "bento-intro")',
    example: 'bento-intro',
  })
  @ApiResponse({
    status: 201,
    description: 'About-us image uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadAboutUsImage(
    @UploadedFile() file: Express.Multer.File,
    @Request() req,
    @Query('subfolder') subfolderQuery?: string,
    @Body('subfolder') subfolderBody?: string,
  ) {
    const subfolder = subfolderQuery || subfolderBody;
    return this.service.uploadAboutUsImage(
      file,
      req.user?.id as string | undefined,
      subfolder,
    );
  }

  @Post('image/partner')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload partner logo',

    description:
      'Upload a partner logo image file to ImageKit under the "partners" folder. Restricted to superadmin and editor.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiResponse({
    status: 201,
    description: 'Partner logo uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadPartnerLogo(@UploadedFile() file: Express.Multer.File, @Request() req) {
    return this.service.uploadPartnerLogo(
      file,
      req.user?.id as string | undefined,
    );
  }

  // ── Attached file (public — guest send CV) ───────────────────────
  @Public()
  @Post('file')
  @UseInterceptors(memoryUpload())
  @ApiOperation({
    summary: 'Upload attachment file',
    description:
      'Upload an attachment file (PDF, DOC, DOCX) to ImageKit. Public access.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: FileUploadDto })
  @ApiResponse({
    status: 201,
    description: 'Attachment file uploaded successfully.',
    type: UploadResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file format or size.' })
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    return this.service.uploadFile(file);
  }

  // ── Delete file ────────────────────────────────────────────────────
  @Delete(':fileId')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete uploaded file',
    description:
      'Hide a file from the media library. The file is kept so it can be restored.',
  })
  @ApiParam({
    name: 'fileId',
    description: 'The unique ID of the file in ImageKit',
  })
  @ApiResponse({
    status: 200,
    description: 'File deleted successfully.',
  })
  deleteFile(@Param('fileId') fileId: string) {
    return this.service.trashFile(fileId);
  }

  // ── Rename file ────────────────────────────────────────────────────
  @Patch(':fileId/rename')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Rename uploaded file',
    description:
      'Rename a file in ImageKit and optionally synchronize references across database entities. Restricted to superadmin and editor.',
  })
  @ApiParam({
    name: 'fileId',
    description: 'The unique ID of the file in ImageKit',
  })
  @ApiBody({ type: RenameFileDto })
  @ApiResponse({
    status: 200,
    description: 'File renamed successfully.',
    type: RenameFileResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid file name or rename failure.' })
  @ApiResponse({ status: 404, description: 'File not found.' })
  @ApiResponse({ status: 409, description: 'File name already exists in target folder.' })
  renameFile(
    @Param('fileId') fileId: string,
    @Body() dto: RenameFileDto,
  ) {
    return this.service.renameFile(
      fileId,
      dto.newFileName,
      dto.syncDatabaseReferences ?? true,
    );
  }

  // ── URL transform (resize on-the-fly) ───────────────────────────
  @Public()
  @Get('transform')
  @ApiOperation({
    summary: 'Get transformed URL',
    description:
      'Generate a transformed ImageKit URL with options like width, height, quality, and format. Public access.',
  })
  @ApiQuery({
    name: 'path',
    description: 'The ImageKit file path',
    required: true,
  })
  @ApiQuery({
    name: 'w',
    description: 'Width to resize to (pixels)',
    required: false,
  })
  @ApiQuery({
    name: 'h',
    description: 'Height to resize to (pixels)',
    required: false,
  })
  @ApiQuery({
    name: 'q',
    description: 'Quality percentage (1-100)',
    required: false,
  })
  @ApiQuery({
    name: 'f',
    description: 'Format to convert to',
    enum: ['webp', 'jpg', 'png', 'auto'],
    required: false,
  })
  @ApiResponse({
    status: 200,
    description: 'Transformed URL generated successfully.',
    type: TransformedUrlDto,
  })
  getTransformedUrl(
    @Query('path') path: string,
    @Query('w') width: string,
    @Query('h') height: string,
    @Query('q') quality: string,
    @Query('f') format: 'webp' | 'jpg' | 'png' | 'auto',
  ) {
    return {
      url: this.service.getTransformedUrl(path, {
        width: width ? parseInt(width) : undefined,
        height: height ? parseInt(height) : undefined,
        quality: quality ? parseInt(quality) : 80,
        format: format ?? 'auto',
      }),
    };
  }

  // ── Gallery: browse uploaded images ─────────────────────────────
  @Get('gallery')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Browse uploaded images',
    description:
      'List uploaded images from ImageKit by folder path, with pagination and optional search. Restricted to superadmin and editor.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of images returned.',
    type: GalleryResponseDto,
  })
  async listGalleryFiles(@Query() query: GalleryQueryDto) {
    const files = await this.service.listGalleryFiles({
      path: query.path,
      searchQuery: query.searchQuery,
      limit: query.limit,
      skip: query.skip,
      sort: query.sort,
      fileType: query.fileType,
    });
    return { files };
  }

  // ── Gallery: list folders ──────────────────────────────────────
  @Get('gallery/folders')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List image folders',
    description:
      'List subfolders under a given ImageKit path. Restricted to superadmin and editor.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of folders returned.',
    type: GalleryFoldersResponseDto,
  })
  async listGalleryFolders(@Query() query: GalleryFoldersQueryDto) {
    const folders = await this.service.listGalleryFolders(query.path);
    return { folders };
  }

  // ── Auth params for client-side upload ──────────────────────────
  @Get('auth')
  @Roles('superadmin', 'editor')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get client-side upload auth parameters',
    description:
      'Get temporary token, signature, and expiration time for uploading files directly from client side. Restricted to superadmin and editor.',
  })
  @ApiResponse({
    status: 200,
    description: 'Authentication parameters retrieved successfully.',
    type: ImageKitAuthDto,
  })
  getAuthParams() {
    return this.service.getAuthParams();
  }
}
