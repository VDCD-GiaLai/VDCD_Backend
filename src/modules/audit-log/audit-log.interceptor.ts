import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { AuditLogService } from './audit-log.service';

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private logger = new Logger('AuditLog');

  constructor(private service: AuditLogService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const entry = this.service.describe(req);
    if (!entry) return next.handle();

    // Guard đã chạy trước interceptor nên chỉ request đủ quyền mới tới đây
    return from(this.service.snapshot(entry)).pipe(
      mergeMap((snapshot) =>
        next.handle().pipe(
          mergeMap(async (response) => {
            // Ghi lịch sử lỗi thì không làm hỏng thao tác đã thành công
            await this.service
              .record(entry, snapshot, response)
              .catch((err) => this.logger.error(err));
            return response;
          }),
        ),
      ),
    );
  }
}
