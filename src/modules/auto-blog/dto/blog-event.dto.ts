import { IsIn, IsUUID } from 'class-validator';
import { BLOG_EVENT_TYPES, type BlogEventType } from '../blog-event.entity';

export class BlogEventDto {
  @IsUUID()
  articleId: string;

  @IsIn(BLOG_EVENT_TYPES)
  type: BlogEventType;
}
