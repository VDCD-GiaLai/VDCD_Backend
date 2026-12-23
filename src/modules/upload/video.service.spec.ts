import {
  ffmpegArgs,
  isAlreadyWebm,
  isWebPlayableMp4,
  VideoService,
} from './video.service';
import { UploadService } from './upload.service';

describe('VideoService', () => {
  const service = new VideoService({
    sanitizeSubfolder: (s?: string) =>
      (s ?? '').replace(/\.\./g, '').replace(/^\/+|\/+$/g, ''),
  } as unknown as UploadService);

  it('chỉ cho phép thư mục gốc hợp lệ', () => {
    expect(service.resolveFolder()).toBe('videos');
    expect(service.resolveFolder('articles/abc')).toBe('articles/abc');
    expect(service.resolveFolder('secret')).toBe('videos/secret');
  });

  it('nhận diện clip không cần nén lại', () => {
    const webm = { format: 'matroska,webm', videoCodec: 'vp9' };
    expect(isAlreadyWebm(webm)).toBe(true);
    expect(isAlreadyWebm({ ...webm, videoCodec: 'h264' })).toBe(false);
    expect(
      isWebPlayableMp4({
        format: 'mov,mp4,m4a,3gp,3g2,mj2',
        videoCodec: 'hevc',
      }),
    ).toBe(false);
  });

  it('nén VP9 theo CRF và chỉ cho ffmpeg đọc file cục bộ', () => {
    const args = ffmpegArgs('in', 'out.webm').join(' ');
    expect(args).toContain('-protocol_whitelist file -i in');
    expect(args).toContain('-c:v libvpx-vp9 -crf 31 -b:v 0');
  });
});
