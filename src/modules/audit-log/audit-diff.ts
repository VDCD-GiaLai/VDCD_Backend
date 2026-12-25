type Row = Record<string, unknown>;

export interface FieldChange {
  field: string;
  label: string;
  before: string[];
  after: string[];
}

const LABELS: Record<string, string> = {
  title: 'Tiêu đề',
  subtitle: 'Phụ đề',
  slug: 'Đường dẫn',
  excerpt: 'Mô tả ngắn',
  thumbnail: 'Ảnh đại diện',
  category: 'Chuyên mục',
  tags: 'Thẻ',
  meta_title: 'Tiêu đề SEO',
  meta_description: 'Mô tả SEO',
  content: 'Nội dung',
  is_published: 'Đang hiển thị',
  published_at: 'Ngày đăng',
  order: 'Thứ tự',
  project_id: 'Dự án liên quan',
  program_id: 'Hoạt động liên quan',
  solution_id: 'Giải pháp liên quan',
  name: 'Tên',
  description: 'Mô tả',
  short_description: 'Mô tả ngắn',
  overview: 'Tổng quan',
  challenge: 'Thách thức',
  services: 'Dịch vụ',
  year: 'Năm',
  caption: 'Chú thích',
  url: 'Ảnh',
  image_url: 'Ảnh',
  hero_image_url: 'Ảnh bìa',
  logo: 'Logo',
  website_url: 'Địa chỉ website',
  cta_text: 'Chữ trên nút',
  cta_url: 'Đường dẫn nút',
  cta_buttons: 'Nút kêu gọi',
  is_active: 'Đang bật',
  is_read: 'Đã đọc',
  field_id: 'Lĩnh vực',
  province_id: 'Tỉnh thành',
  location: 'Địa điểm',
  salary_range: 'Mức lương',
  deadline: 'Hạn nộp',
  requirements: 'Yêu cầu',
  benefits: 'Quyền lợi',
  activities: 'Hoạt động',
  solutions: 'Giải pháp',
  config: 'Cấu hình',
  address: 'Địa chỉ',
  email: 'Email',
  hotline: 'Hotline',
  phone: 'Điện thoại',
  mission: 'Sứ mệnh',
  vision: 'Tầm nhìn',
  announcement: 'Thông báo nổi',
  leader: 'Lãnh đạo',
  stats_list: 'Số liệu',
};

const HIDDEN = ['id', 'created_at', 'updated_at', 'content_html_backup'];

const BLOCKS: Record<string, string> = {
  heading: 'Tiêu đề mục',
  paragraph: 'Đoạn văn',
  image: 'Ảnh',
  list: 'Danh sách',
  table: 'Bảng',
  cta: 'Nút kêu gọi',
  widget: 'Widget',
};

const plain = (value: unknown) =>
  typeof value === 'string' ? value.replace(/<[^>]+>/g, '').trim() : '';

function blockLine(block: Row): string {
  const type = String(block.type);
  const items = Array.isArray(block.items)
    ? (block.items as Row[]).map((i) => plain(i.text ?? i.content)).join('; ')
    : '';
  const text =
    plain(block.text) || plain(block.url) || plain(block.alt) || items;
  return `${BLOCKS[type] ?? type}: ${text}`;
}

const isBlocks = (content: unknown) =>
  !content || Array.isArray((content as { blocks?: unknown }).blocks);

const blockLines = (content: unknown): string[] =>
  ((content as { blocks?: Row[] } | null)?.blocks ?? []).map(blockLine);

// Phần tử chỉ có ở bên này (tính cả số lần lặp)
function only(from: string[], other: string[]) {
  const rest = [...other];
  return from.filter((line) => {
    const i = rest.indexOf(line);
    if (i < 0) return true;
    rest.splice(i, 1);
    return false;
  });
}

function show(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (typeof value === 'boolean') return [value ? 'Có' : 'Không'];
  return [typeof value === 'string' ? value : JSON.stringify(value)];
}

export function diffRows(before: Row | null, after: Row | null): FieldChange[] {
  const keys = Object.keys({ ...before, ...after }).filter(
    (k) => !HIDDEN.includes(k) && !k.endsWith('file_id'),
  );
  return keys.flatMap((field) => {
    const a = before?.[field];
    const b = after?.[field];
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) return [];
    const change = { field, label: LABELS[field] ?? field };
    // Chỉ nội dung dạng khối mới so từng khối, content dạng khác hiện nguyên
    if (field !== 'content' || !isBlocks(a) || !isBlocks(b)) {
      return [{ ...change, before: show(a), after: show(b) }];
    }
    const removed = only(blockLines(a), blockLines(b));
    const added = only(blockLines(b), blockLines(a));
    if (removed.length || added.length) {
      return [{ ...change, before: removed, after: added }];
    }
    return [
      {
        ...change,
        before: [],
        after: ['Đổi thứ tự khối, định dạng hoặc bố cục'],
      },
    ];
  });
}
