import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { stat, unlink } from 'fs/promises';
import { promisify } from 'util';
import { UploadResult, UploadService } from './upload.service';

const run = promisify(execFile);

export const VIDEO_MAX_SIZE = 200 * 1024 * 1024;
const FFMPEG_TIMEOUT = 30 * 60 * 1000;
const JOB_TTL = 60 * 60 * 1000;
const MAX_PENDING_JOBS = 5;

/** Thư mục gốc được phép, khớp cấu trúc /vdcd/<root>/... của ảnh */
const VIDEO_ROOTS = [
  'videos',
  'images',
  'articles',
  'projects',
  'programs',
  'solutions',
  'slides',
  'about-us',
];

export interface VideoJob {
  id: string;
  status: 'processing' | 'done' | 'error';
  result?: UploadResult;
  error?: string;
}

export interface ProbeInfo {
  format: string;
  videoCodec: string;
  audioCodec?: string;
}

/** Container cho phép. Chặn playlist (hls, concat) vốn có thể đọc file trên server */
const ALLOWED_FORMATS = /^(mov,mp4|matroska,webm|avi)/;

export function isAlreadyWebm(info: ProbeInfo): boolean {
  return (
    info.format.startsWith('matroska,webm') &&
    ['vp8', 'vp9', 'av1'].includes(info.videoCodec) &&
    (!info.audioCodec || ['opus', 'vorbis'].includes(info.audioCodec))
  );
}

/** Trình duyệt phát được sẵn, dùng làm phương án giữ nguyên khi WebM nặng hơn */
export function isWebPlayableMp4(info: ProbeInfo): boolean {
  return (
    info.format.startsWith('mov,mp4') &&
    info.videoCodec === 'h264' &&
    (!info.audioCodec || info.audioCodec === 'aac')
  );
}

export function ffmpegArgs(input: string, output: string): string[] {
  // prettier-ignore
  return [
    '-nostdin', '-y',
    '-protocol_whitelist', 'file',
    '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    // CRF 31 với -b:v 0: chất lượng cố định, mắt thường không phân biệt được với bản gốc
    '-c:v', 'libvpx-vp9', '-crf', '31', '-b:v', '0',
    '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2',
    // Giữ nguyên độ phân giải, chỉ làm tròn về số chẵn theo yêu cầu của yuv420p
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'libopus', '-b:a', '128k',
    output,
  ];
}

/**
 * Nén clip sang WebM ở chế độ nền rồi đẩy lên ImageKit.
 * shortcut: trạng thái job lưu trong RAM và chạy tuần tự, đủ cho 1 container.
 * Khi chạy nhiều instance thì chuyển sang hàng đợi Redis.
 */
@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private readonly jobs = new Map<string, VideoJob>();
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly uploads: UploadService) {}

  async createJob(
    file: Express.Multer.File | undefined,
    folder: string | undefined,
    uploadedBy?: string,
  ): Promise<VideoJob> {
    if (!file) throw new BadRequestException('Không có file nào được gửi lên');

    let info: ProbeInfo;
    let target: string;
    try {
      const pending = [...this.jobs.values()].filter(
        (j) => j.status === 'processing',
      ).length;
      if (pending >= MAX_PENDING_JOBS) {
        throw new BadRequestException(
          'Đang có nhiều clip chờ xử lý, vui lòng thử lại sau ít phút',
        );
      }
      target = this.resolveFolder(folder);
      info = await this.probe(file.path);
    } catch (err) {
      await this.remove(file.path);
      throw err;
    }

    const job: VideoJob = { id: randomUUID(), status: 'processing' };
    this.jobs.set(job.id, job);
    this.queue = this.queue.then(() =>
      this.process(job, file, info, target, uploadedBy),
    );
    return job;
  }

  getJob(id: string): VideoJob {
    const job = this.jobs.get(id);
    if (!job) {
      throw new NotFoundException(
        'Không tìm thấy tiến trình xử lý clip, vui lòng tải lên lại',
      );
    }
    return job;
  }

  resolveFolder(folder?: string): string {
    const clean = this.uploads.sanitizeSubfolder(folder);
    if (!clean) return 'videos';
    return VIDEO_ROOTS.includes(clean.split('/')[0])
      ? clean
      : `videos/${clean}`;
  }

  private async probe(path: string): Promise<ProbeInfo> {
    try {
      const { stdout } = await run(
        'ffprobe',
        // prettier-ignore
        ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries',
          'format=format_name:stream=codec_type,codec_name', '-of', 'json', path],
        { timeout: 60_000 },
      );
      const data = JSON.parse(stdout) as {
        format?: { format_name?: string };
        streams?: { codec_type?: string; codec_name?: string }[];
      };
      const format = data.format?.format_name ?? '';
      const video = data.streams?.find((s) => s.codec_type === 'video');
      const audio = data.streams?.find((s) => s.codec_type === 'audio');
      if (!video?.codec_name || !ALLOWED_FORMATS.test(format)) {
        throw new Error(`unsupported format: ${format}`);
      }
      return {
        format,
        videoCodec: video.codec_name,
        audioCodec: audio?.codec_name,
      };
    } catch (err) {
      this.logger.warn(`ffprobe rejected upload: ${String(err)}`);
      throw new BadRequestException(
        'Chỉ chấp nhận clip MP4, MOV, WebM, MKV hoặc AVI hợp lệ',
      );
    }
  }

  private async process(
    job: VideoJob,
    file: Express.Multer.File,
    info: ProbeInfo,
    folder: string,
    uploadedBy?: string,
  ): Promise<void> {
    const output = `${file.path}.webm`;
    try {
      let path = file.path;
      let ext = '.webm';
      if (!isAlreadyWebm(info)) {
        await run('ffmpeg', ffmpegArgs(file.path, output), {
          timeout: FFMPEG_TIMEOUT,
          maxBuffer: 20 * 1024 * 1024,
        });
        path = output;
        const converted = (await stat(output)).size;
        if (converted >= file.size && isWebPlayableMp4(info)) {
          path = file.path;
          ext = '.mp4';
        }
        this.logger.log(
          `Video ${job.id}: ${file.size} -> ${converted} bytes, keep ${ext}`,
        );
      }
      job.result = await this.uploads.uploadVideoFile(
        path,
        ext,
        folder,
        uploadedBy,
      );
      job.status = 'done';
    } catch (err) {
      this.logger.error(`Video job ${job.id} failed`, err);
      job.status = 'error';
      job.error = 'Xử lý clip thất bại, vui lòng thử lại';
    } finally {
      await this.remove(file.path);
      await this.remove(output);
      setTimeout(() => this.jobs.delete(job.id), JOB_TTL).unref();
    }
  }

  private async remove(path: string): Promise<void> {
    await unlink(path).catch(() => undefined);
  }
}
