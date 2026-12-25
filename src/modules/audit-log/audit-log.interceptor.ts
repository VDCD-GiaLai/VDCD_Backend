import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from } from 'rxjs';
import { auditContext } from './audit-context';
import { mergeMap } from 'rxjs/operators';
import { AuditEntry, AuditLogService } from './audit-log.service';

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
        this.handle(entry, next).pipe(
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

  // NestJS chốt ngữ cảnh ngay lúc gọi next.handle(), nên phải gọi bên trong run
  private handle(entry: AuditEntry, next: CallHandler) {
    const { id: actionId, userId, userEmail: email, path } = entry;
    return auditContext.run({ actionId, userId, email, path }, () =>
      next.handle(),
    );
  }
}
