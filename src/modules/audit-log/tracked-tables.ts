// Bảng đã có trigger và khoá chính của nó, dùng khi hoàn tác
export const TRACKED: Record<string, string> = {
  article: 'id',
  program: 'id',
  solution: 'id',
  project: 'id',
  project_image: 'id',
  slide: 'id',
  slide_detail_blog: 'id',
  partner: 'id',
  page_banner: 'id',
  province: 'id',
  operation_field: 'id',
  job: 'id',
  lead: 'id',
  contact: 'id',
  organization: 'id',
  mega_menu: 'id',
  seo_widget: 'tag',
  media_trash: 'file_id',
};

// Bảng cha đứng trước, để khôi phục dòng đã xoá không vướng khoá ngoại
export const PARENTS_FIRST = [
  'operation_field',
  'province',
  'program',
  'solution',
  'project',
  'slide',
];
